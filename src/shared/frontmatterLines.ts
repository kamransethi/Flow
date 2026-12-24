/**
 * Number of lines a leading YAML frontmatter block takes in `text`, fences and
 * the blank lines after them included. 0 when the note has none. Pure.
 *
 * The webview counts lines in the body only (the editor holds frontmatter
 * apart); the host adds this to report file line numbers (spec 140).
 */
export function frontmatterLineCount(text: string): number {
  const m =
    /^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n(?:[ \t]*\r?\n)*|$)/.exec(
      text,
    );
  if (!m) return 0;
  const lines = m[0].split(/\r?\n/);
  // A trailing newline leaves one empty element that is not a line.
  return m[0].endsWith("\n") ? lines.length - 1 : lines.length;
}
