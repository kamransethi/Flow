/**
 * Review comments query shared by flow_review_comments (LM tool) and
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
  doc?: string;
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

/** Comments for one doc path (ids restart at R1 per file). */
function commentsForDoc(
  workspace: string,
  rel: string,
): { file: string; total: number; comments: ReviewCommentOutput[] } | null {
  let content: string;
  try {
    content = fs.readFileSync(path.join(workspace, rel), "utf8");
  } catch {
    return null;
  }
  const review = listReviewComments(content);
  if (review.length === 0) return null;
  const lineContexts = buildContexts(content);
  const comments: ReviewCommentOutput[] = review.map((comment, index) => {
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
  return { file: rel, total: comments.length, comments };
}

/** Same query for the LM tool, CLI and MCP (one doc or vault-wide). */
export function queryReviewComments(
  graph: GraphSnapshot,
  input: ReviewCommentsQueryInput,
): unknown {
  const { workspace = "", doc = "", limit = 50, offset = 0 } = input;
  const safeLimit = Math.max(0, Math.floor(limit));
  const safeOffset = Math.max(0, Math.floor(offset));
  if (!String(doc).trim()) {
    const files: Array<{
      file: string;
      total: number;
      comments: ReviewCommentOutput[];
    }> = [];
    let totalComments = 0;
    for (const rel of Object.keys(graph.documents).sort()) {
      if (!/\.(md|markdown)$/i.test(rel)) continue;
      const found = commentsForDoc(workspace, rel);
      if (!found) continue;
      files.push(found);
      totalComments += found.total;
    }
    return {
      totalFiles: files.length,
      totalComments,
      files: files.slice(safeOffset, safeOffset + safeLimit),
    };
  }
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
  return {
    file: resolved.path,
    total: all.length,
    comments: all.slice(safeOffset, safeOffset + safeLimit),
  };
}
