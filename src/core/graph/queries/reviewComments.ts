/**
 * Review comments query shared by flow_list_review_comments (LM tool) and
 * `flow comments <note>` (CLI) — spec 203 FR-008/FR-009.
 * The graph resolves the doc; the file's current bytes are the truth.
 */

import * as fs from "fs";
import * as path from "path";
import type { GraphSnapshot } from "../types";
import {
  AMBIGUOUS_DOC_MESSAGE,
  normalizeDocParam,
  resolveDoc,
} from "../resolveDoc";
import {
  listReviewComments,
  stripObsidianComments,
} from "../../../shared/reviewComments";

export interface ReviewCommentOutput {
  id: string;
  kind: "inline" | "block";
  line: number;
  author: string;
  text: string;
  raw: string;
  context: string;
}

export interface ReviewCommentsQueryInput {
  doc: string;
  workspace?: string;
  limit?: number;
  offset?: number;
}

const CONTEXT_LIMIT = 160;

function excerpt(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, CONTEXT_LIMIT);
}

function buildContexts(content: string): string[] {
  const stripped = stripObsidianComments(content).split("\n");
  const lineContexts: string[] = new Array(stripped.length).fill("");
  let start = 0;
  while (start < stripped.length) {
    while (start < stripped.length && stripped[start].trim() === "") start++;
    if (start >= stripped.length) break;
    let end = start;
    while (end + 1 < stripped.length && stripped[end + 1].trim() !== "") end++;
    const text = stripped.slice(start, end + 1).join(" ");
    for (let i = start; i <= end; i++) lineContexts[i] = text;
    start = end + 1;
  }
  return lineContexts;
}

/** Same query for the LM tool and the CLI. */
export function queryReviewComments(
  graph: GraphSnapshot,
  input: ReviewCommentsQueryInput,
): unknown {
  const { workspace = "", doc = "", limit = 50, offset = 0 } = input;
  const docParam = normalizeDocParam(String(doc).trim(), workspace);
  const resolved = resolveDoc(graph, docParam);
  if (resolved.status === "not_found") {
    return {
      file: docParam,
      found: false,
      ...(resolved.message ? { message: resolved.message } : {}),
    };
  }
  if (resolved.status === "ambiguous") {
    return {
      file: docParam,
      found: false,
      ambiguous: true,
      matches: resolved.matches,
      message: AMBIGUOUS_DOC_MESSAGE,
    };
  }

  let content: string;
  try {
    content = fs.readFileSync(path.join(workspace, resolved.path), "utf8");
  } catch {
    return {
      file: docParam,
      found: false,
      message: "The note could not be read.",
    };
  }

  const review = listReviewComments(content);
  const lineContexts = buildContexts(content);
  const all: ReviewCommentOutput[] = review.map((comment, index) => {
    const lineIndex = comment.line - 1;
    let context: string;
    if (comment.kind === "inline") {
      context = lineContexts[lineIndex] ?? "";
    } else {
      let previous = lineIndex - 1;
      while (previous >= 0 && lineContexts[previous].trim() === "") previous--;
      context = previous >= 0 ? lineContexts[previous] : "";
    }
    return {
      id: `R${index + 1}`,
      kind: comment.kind,
      line: comment.line,
      author: comment.author,
      text: comment.text,
      raw: comment.raw,
      context: excerpt(context),
    };
  });
  const safeLimit = Math.max(0, Math.floor(limit));
  const safeOffset = Math.max(0, Math.floor(offset));
  return {
    file: resolved.path,
    total: all.length,
    comments: all.slice(safeOffset, safeOffset + safeLimit),
  };
}
