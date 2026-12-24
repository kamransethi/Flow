import { compileSafeUserRegex } from "./safeRegex";

export interface EditorFindOptions {
  caseSensitive: boolean;
  regex: boolean;
}

export interface EditorFindMatch {
  from: number;
  to: number;
}

export interface EditorFindResult {
  matches: EditorFindMatch[];
  error: string | null;
}

export function findEditorMatches(
  doc: string,
  query: string,
  options: EditorFindOptions,
): EditorFindResult {
  if (!query) return { matches: [], error: null };

  let pattern: RegExp;
  const flags = options.caseSensitive ? "g" : "gi";

  if (options.regex) {
    const result = compileSafeUserRegex(query, flags);
    if (!result.ok) return { matches: [], error: result.error };
    pattern = result.regex;
  } else {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    pattern = new RegExp(escaped, flags);
  }

  const matches: EditorFindMatch[] = [];
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(doc)) !== null) {
    matches.push({ from: m.index, to: m.index + m[0].length });
    // Guard against zero-length matches causing an infinite loop
    if (m[0].length === 0) {
      pattern.lastIndex++;
    }
  }

  return { matches, error: null };
}

export function nextEditorFindIndex(current: number, total: number): number {
  if (total === 0) return -1;
  return (current + 1) % total;
}

export function clampEditorFindIndex(index: number, total: number): number {
  if (total === 0) return -1;
  return Math.max(0, Math.min(index, total - 1));
}

export function buildEditorFindReplacementChange(
  match: EditorFindMatch,
  replacement: string,
): { from: number; to: number; insert: string } {
  return { from: match.from, to: match.to, insert: replacement };
}

export function buildEditorFindReplacementChanges(
  matches: EditorFindMatch[],
  replacement: string,
): Array<{ from: number; to: number; insert: string }> {
  return matches.map((m) => buildEditorFindReplacementChange(m, replacement));
}
