import * as fs from "fs";
import { pathStyleFor } from "./pathStyle";
import {
  extractHeadings as extractSharedHeadings,
  type HeadingInfo,
} from "../../shared/headingUtils";

export interface MarkdownLinkRecord {
  sourcePath: string;
  rawTarget: string;
  lineNumber: number;
  context: string;
}

export interface BrokenMarkdownLink extends MarkdownLinkRecord {
  resolvedAbsolutePath: string;
  /** "missing-file" when the target doesn't exist; "missing-heading" when
   * the target exists but has no heading matching the link's `#fragment` —
   * parity with VS Code's `link_noSuchHeaderInOwnFile`/`link_noSuchHeaderInFile`;
   * "legacy-slug" when the fragment names a heading only by the slug Flow
   * wrote before GitHub parity (it still resolves, but should be updated). */
  reason: "missing-file" | "missing-heading" | "legacy-slug";
  /** legacy-slug only: the GitHub slug the fragment should use. */
  suggestedSlug?: string;
}

/** A heading as Link Guardian sees it — the shared heading model. */
export type ExtractedHeading = HeadingInfo;

/**
 * Every ATX heading in document order with GitHub slugs — the shared,
 * fence-aware parser, so the reactive anchor check, the heading-rename guard
 * and the webview can never disagree about what a file's headings are.
 */
export function extractHeadings(content: string): ExtractedHeading[] {
  return extractSharedHeadings(content);
}

/** A file's text, or its headings as the graph stored them (spec 172). */
export type HeadingSource = string | readonly ExtractedHeading[];

/** The headings of a `HeadingSource`, parsing text when needed. */
export function headingsOf(source: HeadingSource): readonly ExtractedHeading[] {
  return typeof source === "string" ? extractHeadings(source) : source;
}

/** Every heading's GitHub anchor slug — see `extractHeadings`. */
export function extractHeadingSlugs(content: string): Set<string> {
  return new Set(extractHeadings(content).map((h) => h.slug));
}

/** Every heading's legacy (pre-GitHub-parity) Flow slug. */
export function extractLegacySlugs(content: string): Set<string> {
  return new Set(extractHeadings(content).map((h) => h.legacySlug));
}

/** The anchor problem of `fragment` in `content`, if any: none for a GitHub
 * slug, "legacy-slug" (with the GitHub slug) for a link Flow wrote before slug
 * parity, "missing-heading" when no heading matches. */
function anchorProblem(
  content: HeadingSource,
  fragment: string,
): Pick<BrokenMarkdownLink, "reason" | "suggestedSlug"> | null {
  const headings = headingsOf(content);
  if (headings.some((h) => h.slug === fragment)) return null;
  const legacy = headings.find((h) => h.legacySlug === fragment);
  if (legacy) return { reason: "legacy-slug", suggestedSlug: legacy.slug };
  return { reason: "missing-heading" };
}
// Any `scheme:` prefix (RFC 3986) is treated as a non-local link — not just
// the handful of protocols (http/https/mailto/data) this used to hardcode.
// That narrow allowlist let anything else (webexteams://, slack://, tel:,
// obsidian://, vscode://, ...) fall through and get resolved as if it were a
// relative file path, which is never a real file, so it was always flagged
// broken even though the link is perfectly valid. Windows drive letters
// (`C:\...`, `C:/...`) look like a one-letter scheme but are real local
// paths, so they're excluded.
const URI_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const WINDOWS_DRIVE_RE = /^[a-zA-Z]:[\\/]/;

/**
 * True for any `scheme:` link (RFC 3986) — http, https, mailto, webexteams,
 * slack, tel, obsidian, vscode, anything — which is never a local file path.
 * Excludes Windows drive letters (`C:\...`, `C:/...`), which look like a
 * one-letter scheme but are real local paths. Shared by every "is this a
 * local file reference" check in the codebase (see `navigationContext.ts`'s
 * `resolveMarkdownLinkOnDisk`) so they can't drift back out of sync.
 */
export function isExternalSchemeHref(rawTarget: string): boolean {
  return URI_SCHEME_RE.test(rawTarget) && !WINDOWS_DRIVE_RE.test(rawTarget);
}

/** Returns null for links that aren't local-file hrefs (any scheme:// link, anchor-only). */
export function resolveLocalHrefPath(
  rawTarget: string,
  sourceRelPath: string,
  workspacePath: string,
): string | null {
  // `<./a b.md>` is the portable way to write a href containing spaces. The
  // brackets are syntax, not part of the path, so strip them before resolving.
  let target = rawTarget.trim();
  if (target.startsWith("<") && target.endsWith(">")) {
    target = target.slice(1, -1).trim();
  }

  if (target.startsWith("#")) {
    return null;
  }
  if (isExternalSchemeHref(target)) {
    return null;
  }
  const hrefPath = target.split("#")[0];
  if (!hrefPath) return null;

  let decoded = hrefPath;
  try {
    decoded = decodeURIComponent(hrefPath);
  } catch {
    /* keep raw */
  }

  // A root-absolute href (`/docs/spec.md`) is workspace-relative in every
  // markdown renderer, and the indexer normalises it that way too. Resolving
  // it against the source directory would hand back a filesystem-root path
  // that matches no workspace file, so such links were reported broken and
  // never followed on rename.
  const p = pathStyleFor(workspacePath, sourceRelPath, decoded);
  if (decoded.startsWith("/")) {
    return p.resolve(workspacePath, decoded.slice(1));
  }

  const sourceDir = p.dirname(p.join(workspacePath, sourceRelPath));
  return p.resolve(sourceDir, decoded);
}

/** Strips the portable `<...>` href wrapper and returns the `#fragment`
 * (decoded, without the leading `#`), or null when the href has none. Uses
 * the same trimming/bracket rules as `resolveLocalHrefPath` so the two stay
 * in sync on what counts as "the href text". */
export function extractFragment(rawTarget: string): string | null {
  let target = rawTarget.trim();
  if (target.startsWith("<") && target.endsWith(">")) {
    target = target.slice(1, -1).trim();
  }
  const hashIndex = target.indexOf("#");
  if (hashIndex === -1) return null;
  const fragment = target.slice(hashIndex + 1);
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

/**
 * Pure fs-truth broken-link check — resolves each markdown link's raw href
 * against its source file's directory and asks `fileExists`. No extension
 * allowlist, no fuzzy title/stem resolution: this is the one correctness
 * source for markdown-link brokenness (see spec §Architecture).
 *
 * When `readFileContent` is supplied, also validates `#fragment` hrefs
 * (own-file anchors like `#heading` and cross-file ones like `doc.md#heading`)
 * against the target's actual headings — parity with VS Code's
 * `link_noSuchHeaderInOwnFile`/`link_noSuchHeaderInFile` diagnostics. Omit it
 * to skip anchor validation (e.g. for fast counts that don't need it).
 */
export function computeBrokenMarkdownLinks(
  links: MarkdownLinkRecord[],
  workspacePath: string,
  fileExists: (absolutePath: string) => boolean,
  readFileContent?: (absolutePath: string) => HeadingSource | null,
): BrokenMarkdownLink[] {
  const broken: BrokenMarkdownLink[] = [];
  for (const link of links) {
    const trimmedTarget = link.rawTarget.trim();

    if (trimmedTarget.startsWith("#")) {
      // Own-file anchor — never a "missing file", only possibly a missing heading.
      if (!readFileContent) continue;
      const fragment = extractFragment(trimmedTarget);
      if (!fragment) continue;
      const sourceAbs = pathStyleFor(workspacePath, link.sourcePath).resolve(
        workspacePath,
        link.sourcePath,
      );
      const content = readFileContent(sourceAbs);
      const problem =
        content === null ? null : anchorProblem(content, fragment);
      if (problem) {
        broken.push({ ...link, resolvedAbsolutePath: sourceAbs, ...problem });
      }
      continue;
    }

    const resolved = resolveLocalHrefPath(
      link.rawTarget,
      link.sourcePath,
      workspacePath,
    );
    if (resolved === null) continue;
    if (!fileExists(resolved)) {
      broken.push({
        ...link,
        resolvedAbsolutePath: resolved,
        reason: "missing-file",
      });
      continue;
    }

    if (readFileContent) {
      const fragment = extractFragment(trimmedTarget);
      if (fragment) {
        const content = readFileContent(resolved);
        const problem =
          content === null ? null : anchorProblem(content, fragment);
        if (problem) {
          broken.push({ ...link, resolvedAbsolutePath: resolved, ...problem });
        }
      }
    }
  }
  return broken;
}

/** Reads a file for anchor validation, returning null (never throwing) when
 * it can't be read — callers treat that as "skip the anchor check". */
function readFileContentOnDisk(absolutePath: string): string | null {
  try {
    return fs.readFileSync(absolutePath, "utf8");
  } catch {
    return null;
  }
}

/** vscode/fs-facing entry point — the only place that touches the real filesystem. */
export function computeBrokenMarkdownLinksOnDisk(
  links: MarkdownLinkRecord[],
  workspacePath: string,
): BrokenMarkdownLink[] {
  return computeBrokenMarkdownLinks(
    links,
    workspacePath,
    fs.existsSync,
    readFileContentOnDisk,
  );
}
