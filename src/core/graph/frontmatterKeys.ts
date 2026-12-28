/**
 * Maps frontmatter lines to their top-level YAML key and extracts each key's
 * raw source text. Used by the indexer for typed raw values and wikilink
 * provenance (`links.property_key`).
 */

export interface FrontmatterKeyLine {
  /** Lower-case key used by the index. */
  key: string;
  /** Original key spelling (without quotes). */
  rawKey: string;
  /** Index of the mapping colon in the line. */
  colon: number;
}

/** Parse one top-level `key: value` line; null for continuations/comments. */
export function parseFrontmatterKeyLine(
  line: string,
): FrontmatterKeyLine | null {
  const bare = line.replace(/\r$/, "");
  if (
    !bare ||
    /^\s/.test(bare) ||
    bare.startsWith("#") ||
    bare.startsWith("-")
  ) {
    return null;
  }
  if (bare.startsWith('"') || bare.startsWith("'")) {
    const quote = bare[0];
    const end = bare.indexOf(quote, 1);
    if (end < 1) return null;
    let i = end + 1;
    while (i < bare.length && (bare[i] === " " || bare[i] === "\t")) i++;
    if (bare[i] !== ":") return null;
    const rawKey = bare.slice(1, end);
    return { key: rawKey.toLowerCase(), rawKey, colon: i };
  }
  const colon = bare.indexOf(":");
  if (colon <= 0) return null;
  const rawKey = bare.slice(0, colon).trim();
  if (!rawKey || rawKey.startsWith("#")) return null;
  return { key: rawKey.toLowerCase(), rawKey, colon };
}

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
    const parsed = parseFrontmatterKeyLine(bare);
    if (parsed) {
      const firstTail = bare.slice(parsed.colon + 1).trim();
      current = {
        key: parsed.key,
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
      current.end = i;
    }
  }

  for (const range of ranges) {
    for (let i = range.start; i <= range.end; i++) {
      const bare = lines[i].replace(/\r$/, "");
      if (!bare.trim() || bare.trim().startsWith("#")) continue;
      const lineNo = i + 1;
      if (!keyByLine.has(lineNo)) keyByLine.set(lineNo, range.key);
    }
    const parts = [
      range.firstTail,
      ...lines.slice(range.start + 1, range.end + 1),
    ]
      .map((part) => part.trim())
      .filter((part, index) => index === 0 || part !== "");
    if (!rawByKey.has(range.key)) {
      rawByKey.set(range.key, parts.join("\n").trim());
    }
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
