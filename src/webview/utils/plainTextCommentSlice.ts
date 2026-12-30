import type { JSONContent } from "@tiptap/core";
import { Fragment, Node as PMNode, Slice, type Schema } from "@tiptap/pm/model";
import { parseObsidianComments } from "../../shared/reviewComments";

/**
 * Plain text as an open paste slice with complete `%% ... %%` comments turned
 * into comment nodes; every other character stays literal text (no Markdown
 * parsing, marks or block conversion), matching `plainTextToSlice` (spec 257).
 */
export function plainTextWithCommentsToSlice(
  schema: Schema,
  text: string,
): Slice | null {
  const commentInline = schema.nodes.obsidianCommentInline;
  const commentBlock = schema.nodes.obsidianCommentBlock;
  if (!commentInline || !commentBlock) return null;
  const normalized = (text || "").replace(/\r\n?/g, "\n");
  const comments = parseObsidianComments(normalized);
  if (comments.length === 0) return null;

  const lines = normalized.split("\n");
  const lineStarts: number[] = [];
  let offset = 0;
  for (const line of lines) {
    lineStarts.push(offset);
    offset += line.length + 1;
  }
  const lineAt = (pos: number): number => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (lineStarts[mid] <= pos) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };

  const blocks: PMNode[] = [];
  let paragraph: JSONContent[] = [];
  const flush = (): void => {
    if (paragraph.length === 0) return;
    blocks.push(
      PMNode.fromJSON(schema, { type: "paragraph", content: paragraph }),
    );
    paragraph = [];
  };
  const pushText = (value: string): void => {
    if (value) paragraph.push({ type: "text", text: value });
  };

  let ci = 0;
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const lineStart = lineStarts[li];
    const lineEnd = lineStart + line.length;
    const comment = comments[ci];
    if (
      comment &&
      comment.kind === "block" &&
      comment.start >= lineStart &&
      comment.start <= lineEnd
    ) {
      const endLine = lineAt(Math.max(comment.start, comment.end - 1));
      const prefix = normalized.slice(lineStart, comment.start);
      const endLineEnd = lineStarts[endLine] + lines[endLine].length;
      const suffix = normalized.slice(comment.end, endLineEnd);
      if (prefix.trim() === "" && suffix.trim() === "") {
        flush();
        const raw = lines.slice(li, endLine + 1).join("\n");
        blocks.push(commentBlock.create(null, schema.text(raw)));
        if (comment.end <= endLineEnd) ci++;
        li = endLine;
        continue;
      }
    }

    const inline: typeof comments = [];
    while (
      ci < comments.length &&
      comments[ci].start >= lineStart &&
      comments[ci].start <= lineEnd &&
      comments[ci].end <= lineEnd
    ) {
      inline.push(comments[ci]);
      ci++;
    }
    if (line.trim() === "" && inline.length === 0) {
      flush();
      continue;
    }
    if (paragraph.length > 0) paragraph.push({ type: "hardBreak" });
    let cursor = lineStart;
    for (const entry of inline) {
      if (entry.start > cursor) {
        pushText(normalized.slice(cursor, entry.start));
      }
      paragraph.push({
        type: "obsidianCommentInline",
        content: [{ type: "text", text: entry.raw }],
      });
      cursor = entry.end;
    }
    if (cursor < lineEnd) pushText(normalized.slice(cursor, lineEnd));
  }
  flush();
  if (blocks.length === 0) return null;
  const inlineOnly = blocks.every((node) => node.type.name === "paragraph");
  return new Slice(
    Fragment.fromArray(blocks),
    inlineOnly ? 1 : 0,
    inlineOnly ? 1 : 0,
  );
}
