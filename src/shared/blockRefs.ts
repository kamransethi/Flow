/**
 * Block references (`[[note#^block-id]]`): the block id is written at the end
 * of a line as ` ^id` (letters, digits, hyphens), outside fenced/inline code.
 * Shared by previews, Link Health and the editor scroll helper.
 */

import { maskMarkdownCode } from "./markdownCode";

const BLOCK_ID_RE = /(?:^|\s)\^([A-Za-z0-9-]+)\s*$/;

export interface FoundBlock {
  id: string;
  /** Line text without the trailing `^id`, trimmed. */
  text: string;
  /** 0-based line index. */
  line: number;
}

/** Every block id defined in `content`, in document order. */
export function extractBlockIds(content: string): string[] {
  const masked = maskMarkdownCode(content.replace(/\r\n?/g, "\n"), {
    obsidianComments: true,
  }).split("\n");
  const ids: string[] = [];
  for (let i = 0; i < masked.length; i++) {
    const match = BLOCK_ID_RE.exec(masked[i]);
    if (match) ids.push(match[1]);
  }
  return ids;
}

/** Block ids with their 0-based line numbers, for indexing. */
export function extractBlockDefs(
  content: string,
): Array<{ id: string; line: number }> {
  const masked = maskMarkdownCode(content.replace(/\r\n?/g, "\n"), {
    obsidianComments: true,
  }).split("\n");
  const out: Array<{ id: string; line: number }> = [];
  for (let i = 0; i < masked.length; i++) {
    const match = BLOCK_ID_RE.exec(masked[i]);
    if (match) out.push({ id: match[1], line: i });
  }
  return out;
}

/** Find the block a `#^id` fragment points at, or null. */
export function findBlock(content: string, id: string): FoundBlock | null {
  const wanted = id.trim().replace(/^\^/, "");
  if (!wanted) return null;
  const normalized = content.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  const masked = maskMarkdownCode(normalized, {
    obsidianComments: true,
  }).split("\n");
  for (let i = 0; i < masked.length; i++) {
    const match = BLOCK_ID_RE.exec(masked[i]);
    if (!match || match[1] !== wanted) continue;
    let text = lines[i].replace(/\s*\^[A-Za-z0-9-]+\s*$/, "").trim();
    if (!text) {
      // An id on its own line annotates the previous non-empty block line.
      for (let j = i - 1; j >= 0; j--) {
        if (lines[j].trim()) {
          text = lines[j].trim();
          break;
        }
      }
    }
    return { id: wanted, text, line: i };
  }
  return null;
}
