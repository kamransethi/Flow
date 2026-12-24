/**
 * Spec 158 / ADR 0014: local resources for the outline preview.
 *
 * The preview is an opaque-origin `srcdoc` iframe, which VS Code's resource
 * service worker doesn't serve, so `vscode-resource` URLs don't load in it.
 * The host therefore inlines the page's local images, stylesheets, scripts,
 * fonts and media into the preview copy as `data:` URIs. Only relative or
 * file paths are read, only inside the allowed roots (the page's folder and
 * the workspace folders), only known media/CSS/JS types, and within size
 * caps. Remote URLs are left alone and stay blocked by the CSP (ADR 0014).
 */
import { load } from "cheerio/slim";

/** Resolved absolute POSIX path → bytes, or undefined if unreadable. */
export type ResourceReader = (path: string) => Promise<Uint8Array | undefined>;

export interface InlineOptions {
  /** POSIX path of the page's folder (no trailing slash). */
  baseDir: string;
  /** POSIX paths a resource must sit under. */
  roots: readonly string[];
  read: ResourceReader;
  maxFileBytes?: number;
  maxTotalBytes?: number;
}

export interface InlineResult {
  html: string;
  inlined: number;
  /** References that were local but not inlined (missing, outside roots, too big, unknown type). */
  skipped: string[];
}

const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  bmp: "image/bmp",
  css: "text/css",
  js: "text/javascript",
  mjs: "text/javascript",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  mp4: "video/mp4",
  webm: "video/webm",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
};

/** Attributes holding one URL, per element. */
const URL_ATTRS: Record<string, readonly string[]> = {
  img: ["src"],
  source: ["src"],
  video: ["src", "poster"],
  audio: ["src"],
  track: ["src"],
  input: ["src"],
  script: ["src"],
  image: ["href", "xlink:href"],
  link: ["href"],
};
const SRCSET_TAGS = new Set(["img", "source"]);
const CSS_URL = /url\(\s*(["']?)([^"')]+?)\1\s*\)/g;
const CSS_IMPORT = /@import\s+(["'])([^"']+)\1/g;
const MAX_CSS_DEPTH = 3;

interface HNode {
  type: string;
  name?: string;
  attribs?: Record<string, string>;
  children?: HNode[];
  startIndex: number | null;
  endIndex: number | null;
}

/** POSIX path for a local reference, or undefined for remote/data/fragment refs. */
export function resolveLocalRef(
  ref: string,
  baseDir: string,
): string | undefined {
  const r = ref.trim();
  if (r === "" || r.startsWith("#") || r.startsWith("//")) return undefined;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(r)?.[1]?.toLowerCase();
  if (scheme && scheme !== "file") return undefined;
  try {
    // Encode each segment, so folder names with "#", "?" or "%" stay paths.
    const base = baseDir.split("/").map(encodeURIComponent).join("/");
    const url = new URL(r, `file://${base}/`);
    return decodeURIComponent(url.pathname);
  } catch {
    return undefined;
  }
}

function within(path: string, roots: readonly string[]): boolean {
  return roots.some(
    (root) => path === root || path.startsWith(`${root.replace(/\/$/, "")}/`),
  );
}

function mimeOf(path: string): string | undefined {
  return MIME[path.split(".").pop()?.toLowerCase() ?? ""];
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString(
    "base64",
  );
}

/** Attribute value ranges inside one start tag `source.slice(start, ...)`. */
export function scanAttributes(
  source: string,
  start: number,
): Array<{
  name: string;
  valueStart: number;
  valueEnd: number;
  quoted: boolean;
}> {
  const out: Array<{
    name: string;
    valueStart: number;
    valueEnd: number;
    quoted: boolean;
  }> = [];
  let i = start + 1;
  while (i < source.length && !/[\s/>]/.test(source[i])) i++; // tag name
  for (;;) {
    while (i < source.length && /[\s/]/.test(source[i])) i++;
    if (i >= source.length || source[i] === ">") break;
    const nameStart = i;
    while (i < source.length && !/[\s/>=]/.test(source[i])) i++;
    const name = source.slice(nameStart, i).toLowerCase();
    while (i < source.length && /\s/.test(source[i])) i++;
    if (source[i] !== "=") continue;
    i++;
    while (i < source.length && /\s/.test(source[i])) i++;
    const q = source[i];
    if (q === '"' || q === "'") {
      const end = source.indexOf(q, i + 1);
      if (end < 0) break;
      out.push({ name, valueStart: i + 1, valueEnd: end, quoted: true });
      i = end + 1;
    } else {
      const s = i;
      while (i < source.length && !/[\s>]/.test(source[i])) i++;
      out.push({ name, valueStart: s, valueEnd: i, quoted: false });
    }
  }
  return out;
}

class Inliner {
  private cache = new Map<string, Promise<string | undefined>>();
  private total = 0;
  inlined = 0;
  skipped: string[] = [];

  constructor(private readonly opts: Required<InlineOptions>) {}

  /** `data:` URI for a reference, or undefined to leave it as written. */
  dataUri(
    ref: string,
    baseDir: string,
    depth = 0,
  ): Promise<string | undefined> {
    const path = resolveLocalRef(ref, baseDir);
    if (!path) return Promise.resolve(undefined);
    const hash = /#.*$/.exec(ref.trim())?.[0] ?? "";
    let pending = this.cache.get(path);
    if (!pending) {
      pending = this.load(ref, path, depth);
      this.cache.set(path, pending);
    }
    return pending.then((uri) => (uri ? uri + hash : undefined));
  }

  private async load(
    ref: string,
    path: string,
    depth: number,
  ): Promise<string | undefined> {
    const mime = mimeOf(path);
    if (!mime || !within(path, this.opts.roots)) {
      this.skipped.push(ref);
      return undefined;
    }
    const bytes = await this.opts.read(path);
    if (
      !bytes ||
      bytes.byteLength > this.opts.maxFileBytes ||
      this.total + bytes.byteLength > this.opts.maxTotalBytes
    ) {
      this.skipped.push(ref);
      return undefined;
    }
    this.total += bytes.byteLength;
    this.inlined++;
    if (mime === "text/css" && depth < MAX_CSS_DEPTH) {
      const dir = path.slice(0, path.lastIndexOf("/"));
      const css = await this.css(
        new TextDecoder().decode(bytes),
        dir,
        depth + 1,
      );
      return `data:text/css;base64,${Buffer.from(css, "utf8").toString("base64")}`;
    }
    return `data:${mime};base64,${toBase64(bytes)}`;
  }

  /** CSS with its `url()` and `@import` references inlined (relative to `dir`). */
  async css(text: string, dir: string, depth = 0): Promise<string> {
    const refs: Array<{ start: number; end: number; ref: string }> = [];
    for (const re of [CSS_URL, CSS_IMPORT]) {
      re.lastIndex = 0;
      for (let m = re.exec(text); m; m = re.exec(text)) {
        const ref = m[2];
        // The reference is the last thing in the match before its closing quote or paren.
        const start = m.index + m[0].lastIndexOf(ref);
        refs.push({ start, end: start + ref.length, ref });
      }
    }
    const values = await Promise.all(
      refs.map((r) => this.dataUri(r.ref, dir, depth)),
    );
    let out = text;
    refs
      .map((r, k) => ({ ...r, value: values[k] }))
      .sort((a, b) => b.start - a.start)
      .forEach((r) => {
        if (r.value) out = out.slice(0, r.start) + r.value + out.slice(r.end);
      });
    return out;
  }
}

function srcsetRefs(
  value: string,
): Array<{ start: number; end: number; ref: string }> {
  const out: Array<{ start: number; end: number; ref: string }> = [];
  const re = /(^|,)\s*([^\s,]+)/g;
  for (let m = re.exec(value); m; m = re.exec(value)) {
    const start = m.index + m[0].length - m[2].length;
    out.push({ start, end: start + m[2].length, ref: m[2] });
  }
  return out;
}

/** Inlines local resources of an HTML string (the preview copy). */
export async function inlineLocalResources(
  html: string,
  options: InlineOptions,
): Promise<InlineResult> {
  const opts: Required<InlineOptions> = {
    maxFileBytes: 10 * 1024 * 1024,
    maxTotalBytes: 50 * 1024 * 1024,
    ...options,
  };
  const inliner = new Inliner(opts);
  const $ = load(
    html,
    { xml: { xmlMode: false, withStartIndices: true, withEndIndices: true } },
    true,
  );
  const jobs: Array<
    Promise<{ start: number; end: number; text: string } | null>
  > = [];

  const visit = (node: HNode): void => {
    if (
      (node.type === "tag" ||
        node.type === "script" ||
        node.type === "style") &&
      node.startIndex !== null
    ) {
      const name = (node.name ?? "").toLowerCase();
      const wanted = URL_ATTRS[name] ?? [];
      const rel = (node.attribs?.rel ?? "").toLowerCase().split(/\s+/);
      for (const a of scanAttributes(html, node.startIndex)) {
        // The parser's decoded value; written back escaped for its own quotes.
        const value =
          node.attribs?.[a.name] ?? html.slice(a.valueStart, a.valueEnd);
        const delim = a.quoted ? html[a.valueStart - 1] : '"';
        const escaped = (text: string) =>
          delim === "'"
            ? text.replace(/'/g, "&#39;")
            : text.replace(/"/g, "&quot;");
        const wrap = (text: string) =>
          a.quoted ? escaped(text) : `"${escaped(text)}"`;
        if (
          wanted.includes(a.name) &&
          (name !== "link" || rel.includes("stylesheet"))
        ) {
          jobs.push(
            inliner
              .dataUri(value, opts.baseDir)
              .then((uri) =>
                uri
                  ? { start: a.valueStart, end: a.valueEnd, text: wrap(uri) }
                  : null,
              ),
          );
        } else if (a.name === "srcset" && SRCSET_TAGS.has(name)) {
          jobs.push(
            (async () => {
              const parts = srcsetRefs(value);
              const uris = await Promise.all(
                parts.map((p) => inliner.dataUri(p.ref, opts.baseDir)),
              );
              if (!uris.some(Boolean)) return null;
              let out = value;
              parts
                .map((p, k) => ({ ...p, uri: uris[k] }))
                .sort((x, y) => y.start - x.start)
                .forEach((p) => {
                  if (p.uri)
                    out = out.slice(0, p.start) + p.uri + out.slice(p.end);
                });
              return { start: a.valueStart, end: a.valueEnd, text: wrap(out) };
            })(),
          );
        } else if (a.name === "style" && /url\(|@import/.test(value)) {
          jobs.push(
            inliner
              .css(value, opts.baseDir)
              .then((css) =>
                css !== value
                  ? { start: a.valueStart, end: a.valueEnd, text: wrap(css) }
                  : null,
              ),
          );
        }
      }
      if (name === "style") {
        const text = node.children?.find((c) => c.type === "text");
        if (text && text.startIndex !== null && text.endIndex !== null) {
          const start = text.startIndex;
          const end = text.endIndex + 1;
          const css = html.slice(start, end);
          jobs.push(
            inliner
              .css(css, opts.baseDir)
              .then((out) => (out !== css ? { start, end, text: out } : null)),
          );
        }
      }
    }
    for (const child of node.children ?? []) visit(child);
  };
  visit($.root()[0] as unknown as HNode);

  const edits = (await Promise.all(jobs)).filter(
    (e): e is { start: number; end: number; text: string } => e !== null,
  );
  edits.sort((a, b) => b.start - a.start);
  let out = html;
  for (const e of edits)
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return { html: out, inlined: inliner.inlined, skipped: inliner.skipped };
}
