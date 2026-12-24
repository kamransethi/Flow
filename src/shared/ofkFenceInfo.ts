/**
 * The info string of an OpenFlowKit fence (spec 168, R9): `ofk` then an
 * optional `view="<title>"`, with `"` and `\` escaped by `\`. Other words are
 * kept and re-emitted, so a newer file survives an older editor. Pure; used
 * by the host, the MCP server and the webview.
 */

export interface OfkFenceInfo {
  /** The chosen view's title, or null for the first. */
  view: string | null;
  /** Unknown words after `ofk`, verbatim and in order. */
  extras: string[];
  /** The language word as written, only when it is not exactly `ofk` (e.g. `OFK`). */
  lang?: string;
}

const VIEW_PREFIX = 'view="';

/** Parses an info string; null when its first word is not `ofk`. */
export function parseOfkFenceInfo(info: string): OfkFenceInfo | null {
  const text = info.trim();
  const first = /^\S*/.exec(text)?.[0] ?? "";
  if (first.toLowerCase() !== "ofk") return null;
  let view: string | null = null;
  const extras: string[] = [];
  let i = first.length;
  while (i < text.length) {
    if (/\s/.test(text[i])) {
      i++;
      continue;
    }
    if (view === null && text.startsWith(VIEW_PREFIX, i)) {
      let value = "";
      i += VIEW_PREFIX.length;
      while (i < text.length && text[i] !== '"') {
        if (text[i] === "\\" && i + 1 < text.length) i++;
        value += text[i];
        i++;
      }
      i++; // closing quote (absent when unterminated)
      view = value;
      continue;
    }
    const end = /\s/.exec(text.slice(i));
    const stop = end ? i + end.index : text.length;
    extras.push(text.slice(i, stop));
    i = stop;
  }
  return first === "ofk" ? { view, extras } : { view, extras, lang: first };
}

/** The info string for `info`: the language word, the view when set (`view=""` stays), then the extras. */
export function emitOfkFenceInfo(info: OfkFenceInfo): string {
  const parts = [info.lang ?? "ofk"];
  if (info.view !== null) {
    parts.push(`${VIEW_PREFIX}${info.view.replace(/[\\"]/g, "\\$&")}"`);
  }
  parts.push(...info.extras);
  return parts.join(" ");
}

/** An opening `ofk` fence; the info string may carry `view="…"` and extras. */
export const OFK_FENCE_OPEN = /^\s*(`{3,}|~{3,})\s*ofk(?:\s+.*)?$/i;

export interface OfkFenceRange {
  /** Zero-based line of the opening fence. */
  line: number;
  /** First body line (zero-based) and the line of the closing fence (or end). */
  bodyStart: number;
  bodyEnd: number;
  body: string;
}

/** The first `ofk` fence in `text` whose trimmed body is `code`. */
export function findOfkFenceRange(
  text: string,
  code: string,
): OfkFenceRange | null {
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const open = OFK_FENCE_OPEN.exec(lines[i]);
    if (!open) continue;
    const body: string[] = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const t = lines[j].trim();
      if (t.length >= open[1].length && t === open[1][0].repeat(t.length)) {
        break;
      }
      body.push(lines[j]);
    }
    const joined = body.join("\n");
    if (joined.trim() === code.trim()) {
      return { line: i, bodyStart: i + 1, bodyEnd: j, body: joined };
    }
  }
  return null;
}
