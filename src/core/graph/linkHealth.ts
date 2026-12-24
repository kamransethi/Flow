/**
 * Link health — the ONE definition of a broken link, used by the status
 * bar, graph.json (so the MCP / Language Model tools) and Link Guardian
 * (ADR 0003). A link is:
 *
 *  - broken `missing-file`: a markdown link whose target does not exist on
 *    disk (resolved against its source file; images, PDFs and other files
 *    that exist are fine);
 *  - broken `missing-heading`: the target exists but its `#heading` does not;
 *  - `legacy-slug`: the `#heading` matches only the slug Flow wrote before
 *    GitHub parity — it resolves, so graph.json and the counts leave it out,
 *    but Link Guardian offers to update it;
 *  - broken `unresolved-wikilink`: a wikilink that resolves to no note and
 *    names no existing file;
 *  - ambiguous (not broken): a wikilink whose name matches several notes —
 *    it resolves to the nearest one, and is reported so it can be made
 *    explicit.
 *
 * File access is injected so the rule is testable without a disk.
 */

import * as fs from "fs";
import * as path from "path";
import { pathStyleFor } from "./pathStyle";
import {
  computeBrokenMarkdownLinks,
  resolveLocalHrefPath,
  type MarkdownLinkRecord,
} from "./brokenLinkQuery";
import { buildNoteIndex, resolveNote } from "../../shared/noteResolution";
import {
  extractHeadings,
  matchHeading,
  type HeadingInfo,
} from "../../shared/headingUtils";
import { findBlock } from "../../shared/blockRefs";

export type BrokenLinkReason =
  "unresolved-wikilink" | "missing-file" | "missing-heading" | "legacy-slug";

export interface BrokenLinkEntry {
  from: string;
  target: string;
  line: number;
  text: string;
  linkType: "wikilink" | "markdown";
  reason: BrokenLinkReason;
  /** legacy-slug only: the GitHub slug the fragment should use. */
  suggestedSlug?: string;
}

export interface AmbiguousLinkEntry {
  from: string;
  target: string;
  line: number;
  text: string;
  /** Every note the name matches, sorted. */
  candidates: string[];
  /** The note the link resolves to (nearest to `from`). */
  chosen?: string;
}

export interface LinkHealth {
  broken: BrokenLinkEntry[];
  ambiguous: AmbiguousLinkEntry[];
}

export interface WikilinkRecord {
  sourcePath: string;
  /** Normalised target (graphFileTypes normalizeWikiLinkTarget). */
  target: string;
  /** `#heading` / `#^block` fragment without the `#`, when present. */
  fragment?: string;
  alias?: string;
  embedded?: boolean;
  lineNumber: number;
  context: string;
  resolvedPath: string | null;
}

export interface LinkHealthSource {
  getAllDocuments(): Array<{ path: string; title: string }>;
  getAllMarkdownLinks(): MarkdownLinkRecord[];
  getAllWikilinks(): WikilinkRecord[];
  /** Indexed body of a document (used for heading checks), if any. */
  getDocumentBody(relPath: string): string | undefined;
  /** Headings stored in the graph (spec 172); undefined when unknown. */
  getStoredHeadings?(relPath: string): HeadingInfo[] | undefined;
}

export interface LinkHealthIO {
  fileExists(absolutePath: string): boolean;
  readFileContent(absolutePath: string): string | null;
}

export interface ComputeLinkHealthOptions {
  /** True for a workspace-relative source note Link Guardian leaves alone. */
  isIgnored?: (relPath: string) => boolean;
}

const NOTE_EXTENSION = /\.(md|markdown)$/i;

export function computeLinkHealth(
  source: LinkHealthSource,
  workspacePath: string,
  io: LinkHealthIO,
  options: ComputeLinkHealthOptions = {},
): LinkHealth {
  // Ignored notes (spec 155) are filtered by SOURCE, asked once per path.
  const ignoredBySource = new Map<string, boolean>();
  const isIgnoredSource = (from: string): boolean => {
    if (!options.isIgnored) return false;
    let hit = ignoredBySource.get(from);
    if (hit === undefined) {
      hit = options.isIgnored(from);
      ignoredBySource.set(from, hit);
    }
    return hit;
  };
  const p = pathStyleFor(workspacePath);
  const toRel = (abs: string) =>
    p.relative(workspacePath, abs).split(/[\\/]/).join("/");

  // Markdown links: the existing fs-truth check. The heading check reads the
  // graph's stored headings, then the indexed body, then the disk.
  const broken: BrokenLinkEntry[] = computeBrokenMarkdownLinks(
    source.getAllMarkdownLinks().filter((l) => !isIgnoredSource(l.sourcePath)),
    workspacePath,
    io.fileExists,
    (abs) =>
      source.getStoredHeadings?.(toRel(abs)) ??
      source.getDocumentBody(toRel(abs)) ??
      io.readFileContent(abs),
  ).map((b) => ({
    from: b.sourcePath,
    target: b.rawTarget,
    line: b.lineNumber,
    text: b.context,
    linkType: "markdown",
    reason: b.reason,
    ...(b.suggestedSlug ? { suggestedSlug: b.suggestedSlug } : {}),
  }));

  const ambiguous: AmbiguousLinkEntry[] = [];
  const wikilinks = source
    .getAllWikilinks()
    .filter((w) => !isIgnoredSource(w.sourcePath));
  if (wikilinks.length > 0) {
    const index = buildNoteIndex(source.getAllDocuments());
    const contentCache = new Map<string, string | null>();
    const headingCache = new Map<string, HeadingInfo[] | null>();
    const targetContent = (relPath: string): string | null => {
      if (contentCache.has(relPath)) return contentCache.get(relPath)!;
      const content =
        source.getDocumentBody?.(relPath) ??
        io.readFileContent(
          pathStyleFor(workspacePath).join(workspacePath, relPath),
        );
      contentCache.set(relPath, content);
      return content;
    };
    const targetHeadings = (relPath: string): HeadingInfo[] | null => {
      if (headingCache.has(relPath)) return headingCache.get(relPath)!;
      const stored = source.getStoredHeadings?.(relPath);
      const headings =
        stored ??
        (() => {
          const content = targetContent(relPath);
          return content === null ? null : extractHeadings(content);
        })();
      headingCache.set(relPath, headings);
      return headings;
    };
    for (const w of wikilinks) {
      if (w.resolvedPath === null) {
        if (!namesExistingFile(w, workspacePath, io)) {
          broken.push({
            from: w.sourcePath,
            target: w.target,
            line: w.lineNumber,
            text: w.context,
            linkType: "wikilink",
            reason: "unresolved-wikilink",
          });
        }
        continue;
      }
      const r = resolveNote(index, w.target, w.sourcePath);
      if (r.status === "ambiguous") {
        ambiguous.push({
          from: w.sourcePath,
          target: w.target,
          line: w.lineNumber,
          text: w.context,
          candidates: r.candidates,
          chosen: w.resolvedPath,
        });
      }
      if (w.fragment) {
        const missing = w.fragment.startsWith("^")
          ? (() => {
              const content = targetContent(w.resolvedPath);
              return (
                content === null || !findBlock(content, w.fragment!.slice(1))
              );
            })()
          : (() => {
              const headings = targetHeadings(w.resolvedPath);
              return headings === null || !matchHeading(headings, w.fragment!);
            })();
        if (missing) {
          broken.push({
            from: w.sourcePath,
            target: `${w.target}#${w.fragment}`,
            line: w.lineNumber,
            text: w.context,
            linkType: "wikilink",
            reason: "missing-heading",
          });
        }
      }
    }
  }

  const byPosition = (a: { from: string; line: number }, b: typeof a) =>
    a.from.localeCompare(b.from) || a.line - b.line;
  return {
    broken: broken.sort(byPosition),
    ambiguous: ambiguous.sort(byPosition),
  };
}

/**
 * Every workspace-relative file path a link points at — markdown link
 * targets and wikilinks naming a file. The linked-file watcher uses it to
 * react only when one of these is created or deleted.
 */
export function linkedLocalPaths(
  source: Pick<LinkHealthSource, "getAllMarkdownLinks" | "getAllWikilinks">,
  workspacePath: string,
): Set<string> {
  const p = pathStyleFor(workspacePath);
  const toRel = (abs: string) =>
    p.relative(workspacePath, abs).split(/[\\/]/).join("/");
  const paths = new Set<string>();
  for (const l of source.getAllMarkdownLinks()) {
    const abs = resolveLocalHrefPath(l.rawTarget, l.sourcePath, workspacePath);
    if (abs) paths.add(toRel(abs));
  }
  for (const w of source.getAllWikilinks()) {
    if (!path.extname(w.target) || NOTE_EXTENSION.test(w.target)) continue;
    paths.add(w.target);
    paths.add(toRel(p.join(workspacePath, p.dirname(w.sourcePath), w.target)));
  }
  return paths;
}

/** A wikilink naming a non-note file (`[[img/logo.png]]`) that exists. */
function namesExistingFile(
  w: WikilinkRecord,
  workspacePath: string,
  io: LinkHealthIO,
): boolean {
  if (!path.extname(w.target) || NOTE_EXTENSION.test(w.target)) return false;
  const p = pathStyleFor(workspacePath, w.target);
  const fromWorkspace = p.join(workspacePath, w.target);
  const fromSource = p.join(workspacePath, p.dirname(w.sourcePath), w.target);
  return io.fileExists(fromWorkspace) || io.fileExists(fromSource);
}

/** Real-disk IO for `computeLinkHealth` (the host's database). */
export const DISK_LINK_HEALTH_IO: LinkHealthIO = {
  fileExists: fs.existsSync,
  readFileContent: (abs) => {
    try {
      return fs.readFileSync(abs, "utf8");
    } catch {
      return null;
    }
  },
};
