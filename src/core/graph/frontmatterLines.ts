import * as yaml from "js-yaml";

/**
 * Line-based frontmatter splitting/joining shared by the write tools. Keeping
 * the UTF-8 BOM out of the fence regex lets edits keep the BOM and the existing
 * frontmatter in place.
 */

export interface SplitFrontmatter {
  /** Frontmatter lines without the fences; null when the note has none. */
  fm: string[] | null;
  eol: string;
  body: string;
  /** UTF-8 BOM was present and stays at the start on write. */
  bom: boolean;
}

export function splitFrontmatter(source: string): SplitFrontmatter {
  const bom = source.startsWith("\uFEFF");
  const textSource = bom ? source.slice(1) : source;
  const eol = textSource.includes("\r\n") ? "\r\n" : "\n";
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(textSource);
  if (!m) return { fm: null, eol, body: textSource, bom };
  return {
    fm: m[1].length ? m[1].split(/\r?\n/) : [],
    eol,
    body: textSource.slice(m[0].length),
    bom,
  };
}

export function joinFrontmatter(
  fm: string[],
  eol: string,
  body: string,
  bom = false,
): string {
  return `${bom ? "\uFEFF" : ""}---${eol}${fm.join(eol)}${eol}---${eol}${body}`;
}

export function yamlScalar(value: string): string {
  const dumped = yaml.dump(value, { lineWidth: -1 }).replace(/\r?\n$/, "");
  if (/\r?\n/.test(dumped)) return JSON.stringify(value);
  // js-yaml decides scalar ambiguity; plain scalars are not safe verbatim in
  // flow lists/tags when they contain flow indicators or start oddly.
  if (/^["']/.test(dumped)) return dumped;
  if (/^[A-Za-z_][\w .\-/]*$/.test(dumped)) return dumped;
  return JSON.stringify(value);
}
