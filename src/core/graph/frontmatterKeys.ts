/**
 * Maps frontmatter lines to their top-level YAML key and extracts each key's
 * raw source text. Used by the indexer for typed raw values and wikilink
 * provenance (`links.property_key`).
 */

const KEY_LINE_RE = /^(?:"([^"]+)"|'([^']+)'|([^\s#][^:]*?))[ \t]*:(?:[ \t]|$)/;

export interface FrontmatterKeyInfo {
  /** 1-based file line -> lower-case key inside the frontmatter block. */
  keyByLine: Map<number, string>;
  /** Lower-case key -> raw YAML value source (without the key/colon). */
  rawByKey: Map<string, string>;
}

export function buildFrontmatterKeyInfo(content: string): FrontmatterKeyInfo {
  const lines = content.split("\n");
  const keyByLine = new Map<number, string>();
  const rawByKey = new Map<string, string>();
  if (lines[0]?.trim() !== "---") return { keyByLine, rawByKey };

  let close = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      close = i;
      break;
    }
  }
  if (close === -1) return { keyByLine, rawByKey };

  interface Range {
    key: string;
    start: number;
    end: number;
    valueEmpty: boolean;
    firstTail: string;
  }
  const ranges: Range[] = [];
  let current: Range | null = null;

  for (let i = 1; i < close; i++) {
    const line = lines[i];
    const bare = line.replace(/\r$/, "");
    const keyMatch = /^[^\s#-]/.test(bare) ? KEY_LINE_RE.exec(bare) : null;
    if (keyMatch) {
      const key = (
        keyMatch[1] ??
        keyMatch[2] ??
        keyMatch[3] ??
        ""
      ).toLowerCase();
      const colon = bare.indexOf(":");
      const firstTail = bare.slice(colon + 1).trim();
      current = {
        key,
        start: i,
        end: i,
        valueEmpty: firstTail === "" || firstTail.startsWith("#"),
        firstTail,
      };
      ranges.push(current);
      continue;
    }
    if (!current) continue;
    const indented = /^[ \t]/.test(bare);
    const blockList = current.valueEmpty && /^-(?:[ \t]|$)/.test(bare);
    if (
      indented ||
      blockList ||
      bare.trim() === "" ||
      bare.trim().startsWith("#")
    ) {
      current.end = i;
    } else {
      // A top-level scalar continuation line that is not a new key: keep it
      // with the current key so multi-line values stay attributable.
      current.end = i;
    }
  }

  for (const range of ranges) {
    for (let i = range.start; i <= range.end; i++) {
      const lineNo = i + 1;
      if (!keyByLine.has(lineNo)) keyByLine.set(lineNo, range.key);
    }
    const parts = [
      range.firstTail,
      ...lines.slice(range.start + 1, range.end + 1),
    ]
      .map((part) => part.trim())
      .filter((part, index) => index === 0 || part !== "");
    if (!rawByKey.has(range.key))
      rawByKey.set(range.key, parts.join("\n").trim());
  }

  return { keyByLine, rawByKey };
}

/** Lower-case frontmatter key owning 1-based `lineNumber`, or "" in the body. */
export function frontmatterKeyAtLine(
  info: FrontmatterKeyInfo,
  lineNumber: number,
): string {
  return info.keyByLine.get(lineNumber) ?? "";
}
