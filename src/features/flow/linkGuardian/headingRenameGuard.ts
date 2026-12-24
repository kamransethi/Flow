/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * headingRenameGuard — pure decision logic for heading-rename repair (spec 089
 * User Story 2, FR-006–FR-010) and heading-removal warnings (FR-013). No
 * vscode API: `headingRenameGuardListener.ts` wires it to save events.
 *
 * Confidence heuristic (the spec fixes only the boundaries — confident match
 * → check backlinks and prompt, anything else → no action):
 *   - Heading lists before/after the save have the same length, and exactly
 *     ONE position's slug changed. More than one → ambiguous.
 *   - That position keeps the same heading level.
 *   - EITHER the heading texts are similar (`headingTextSimilarity` ≥ 0.5:
 *     one contains the other, or normalized Levenshtein ratio), OR the
 *     section body under the heading is unchanged and non-empty.
 * The body signal is what lets the spec's own example (`## Setup` →
 * `## Configuration`, textually unrelated) count as a rename, while "a
 * heading removed and an unrelated one added in its place" (new text AND new
 * body) stays ambiguous. False positives cost one dismissible prompt; false
 * negatives fall through to the reactive `missing-heading` scanner.
 *
 * A pure removal (remaining headings are an in-order subset of the old ones)
 * is reported separately so the caller can warn (FR-013). Every other shape
 * is ambiguous and produces no action (FR-009).
 */

import { pathStyleFor } from "../../../core/graph/pathStyle";
import { rewriteOutsideCode } from "../../../shared/markdownCode";
import {
  extractFragment,
  extractHeadings,
  resolveLocalHrefPath,
  type ExtractedHeading,
  type MarkdownLinkRecord,
} from "../../../core/graph/brokenLinkQuery";
import { findBacklinksToPath, type BacklinkHit } from "./linkImpactQuery";
import { githubSlug } from "../../../shared/headingUtils";
import {
  formatWikilink,
  parseWikilinkInner,
} from "../../../shared/wikilinkSyntax";
import { normalizeWikiLinkTarget } from "../../../core/graph/graphFileTypes";

export interface WikilinkHeadingBacklink {
  sourcePath: string;
  lineNumber: number;
  target: string;
  fragment?: string;
}

function decodeFragmentSafe(fragment: string): string {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

/** True when a wikilink fragment names `heading` by slug, legacy slug or text. */
export function fragmentMatchesHeading(
  fragment: string,
  heading: { text: string; slug: string; legacySlug?: string },
): boolean {
  const decoded = decodeFragmentSafe(fragment.trim()).toLowerCase();
  if (!decoded) return false;
  return (
    decoded === heading.slug.toLowerCase() ||
    (!!heading.legacySlug && decoded === heading.legacySlug.toLowerCase()) ||
    decoded === heading.text.trim().toLowerCase() ||
    githubSlug(decoded) === heading.slug.toLowerCase()
  );
}

function replacementFragment(
  oldFragment: string,
  oldHeading: ExtractedHeading,
  newHeading: ExtractedHeading,
): string {
  const decoded = decodeFragmentSafe(oldFragment.trim());
  if (decoded === oldHeading.text.trim()) return newHeading.text;
  return newHeading.slug;
}

export const HEADING_SIMILARITY_THRESHOLD = 0.5;

export type HeadingDiff =
  | { kind: "none" }
  | {
      kind: "rename";
      oldHeading: ExtractedHeading;
      newHeading: ExtractedHeading;
    }
  | { kind: "removal"; removed: ExtractedHeading[] }
  | { kind: "ambiguous" };

export type HeadingSaveAction =
  | { kind: "none" }
  | {
      kind: "repair";
      oldHeading: ExtractedHeading;
      newHeading: ExtractedHeading;
      /** Backlinks whose `#fragment` is exactly the old heading's slug. */
      backlinks: BacklinkHit[];
      wikilinkBacklinks?: WikilinkHeadingBacklink[];
    }
  | {
      kind: "warn-removed";
      removed: Array<{
        heading: ExtractedHeading;
        backlinks: BacklinkHit[];
        wikilinkBacklinks?: WikilinkHeadingBacklink[];
      }>;
    };

export interface AnchorRewriteEdit {
  fsPath: string;
  relPath: string;
  newContent: string;
  replacements: number;
}

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function levenshtein(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = curr;
  }
  return prev[b.length];
}

/**
 * 0..1 similarity of two heading texts. Containment scores 1 so extending or
 * trimming a heading (`Install` → `Installation`, `API Reference` → `API`)
 * always counts; otherwise a normalized Levenshtein ratio catches typo fixes
 * and small rewordings.
 */
export function headingTextSimilarity(a: string, b: string): number {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return 0;
  if (na.includes(nb) || nb.includes(na)) return 1;
  return 1 - levenshtein(na, nb) / Math.max(na.length, nb.length);
}

/** Whitespace-normalized text between each heading and the next one. */
function sectionBodies(
  content: string,
  headings: ExtractedHeading[],
): string[] {
  const lines = content.split(/\r?\n/);
  return headings.map((h, i) => {
    const end = i + 1 < headings.length ? headings[i + 1].line : lines.length;
    return lines
      .slice(h.line + 1, end)
      .join("\n")
      .replace(/\s+/g, " ")
      .trim();
  });
}

function isInOrderSubset(
  subset: ExtractedHeading[],
  full: ExtractedHeading[],
): boolean {
  let j = 0;
  for (const h of full) {
    if (
      j < subset.length &&
      subset[j].level === h.level &&
      subset[j].text === h.text
    ) {
      j++;
    }
  }
  return j === subset.length;
}

function diffHeadingLists(
  before: ExtractedHeading[],
  after: ExtractedHeading[],
  isBodyUnchanged: (index: number) => boolean,
): HeadingDiff {
  const afterSlugs = new Set(after.map((h) => h.slug));
  const lost = before.filter((h) => !afterSlugs.has(h.slug));
  // Only a slug that no longer exists can break an anchor — additions,
  // reorders and slug-preserving edits are irrelevant.
  if (lost.length === 0) return { kind: "none" };

  if (before.length === after.length) {
    const changed: number[] = [];
    for (let i = 0; i < before.length; i++) {
      if (before[i].slug !== after[i].slug) changed.push(i);
    }
    if (changed.length !== 1) return { kind: "ambiguous" };
    const i = changed[0];
    const oldHeading = before[i];
    const newHeading = after[i];
    if (oldHeading.level !== newHeading.level) return { kind: "ambiguous" };
    const similar =
      headingTextSimilarity(oldHeading.text, newHeading.text) >=
      HEADING_SIMILARITY_THRESHOLD;
    return similar || isBodyUnchanged(i)
      ? { kind: "rename", oldHeading, newHeading }
      : { kind: "ambiguous" };
  }

  if (after.length < before.length && isInOrderSubset(after, before)) {
    return { kind: "removal", removed: lost };
  }
  return { kind: "ambiguous" };
}

/** Classifies how a file's headings changed between two versions of its content. */
export function diffHeadings(
  beforeContent: string,
  afterContent: string,
): HeadingDiff {
  const before = extractHeadings(beforeContent);
  const after = extractHeadings(afterContent);
  return diffHeadingLists(before, after, (i) => {
    const oldBody = sectionBodies(beforeContent, before)[i];
    const newBody = sectionBodies(afterContent, after)[i];
    return oldBody.length > 0 && oldBody === newBody;
  });
}

/**
 * Same heuristic for an external content change, where only the DB's stored
 * headings exist for the before side: no section bodies, so a rename is
 * confident only when the heading texts are similar. Position, level and
 * in-order-removal rules are identical to `diffHeadings`.
 */
export function diffStoredHeadings(
  beforeHeadings: readonly ExtractedHeading[],
  afterContent: string,
): HeadingDiff {
  return diffHeadingLists(
    [...beforeHeadings],
    extractHeadings(afterContent),
    () => false,
  );
}

interface HeadingActionParams {
  changedRelPath: string;
  workspacePath: string;
  /** The index's markdown links (`GraphDatabase.getAllMarkdownLinks()`). */
  allLinks: MarkdownLinkRecord[];
  /** The index's wikilinks (`GraphDatabase.getAllWikilinks()`). */
  allWikilinks?: Array<{
    sourcePath: string;
    target: string;
    fragment?: string;
    lineNumber: number;
    resolvedPath: string | null;
  }>;
}

function planHeadingDiffAction(
  diff: HeadingDiff,
  params: HeadingActionParams,
): HeadingSaveAction {
  if (diff.kind !== "rename" && diff.kind !== "removal") {
    return { kind: "none" };
  }
  const { changedRelPath, workspacePath, allLinks, allWikilinks = [] } = params;

  // The changed file's own links are excluded: their index rows may already
  // reflect the change or not, depending on whether the indexer has run yet,
  // and rewriting the document that was just written would leave it dirty.
  // Own-file anchors are left to the reactive scanner.
  const changedLower = changedRelPath.toLowerCase();
  const backlinks = findBacklinksToPath(
    allLinks,
    changedRelPath,
    workspacePath,
  ).filter((hit) => hit.sourcePath.toLowerCase() !== changedLower);
  const onSlug = (slug: string) =>
    backlinks.filter((hit) => extractFragment(hit.rawTarget) === slug);
  const wikiHits = (heading: ExtractedHeading): WikilinkHeadingBacklink[] =>
    allWikilinks.filter(
      (w) =>
        w.sourcePath.toLowerCase() !== changedLower &&
        w.resolvedPath?.toLowerCase() === changedRelPath.toLowerCase() &&
        !!w.fragment &&
        fragmentMatchesHeading(w.fragment, heading),
    );

  if (diff.kind === "rename") {
    const affected = onSlug(diff.oldHeading.slug);
    const affectedWiki = wikiHits(diff.oldHeading);
    if (affected.length === 0 && affectedWiki.length === 0) {
      return { kind: "none" };
    }
    return {
      kind: "repair",
      oldHeading: diff.oldHeading,
      newHeading: diff.newHeading,
      backlinks: affected,
      ...(affectedWiki.length ? { wikilinkBacklinks: affectedWiki } : {}),
    };
  }

  const removed = diff.removed
    .map((heading) => {
      const wikilinkBacklinks = wikiHits(heading);
      return {
        heading,
        backlinks: onSlug(heading.slug),
        ...(wikilinkBacklinks.length ? { wikilinkBacklinks } : {}),
      };
    })
    .filter(
      (r) => r.backlinks.length > 0 || (r.wikilinkBacklinks?.length ?? 0) > 0,
    );
  return removed.length > 0
    ? { kind: "warn-removed", removed }
    : { kind: "none" };
}

/**
 * Decides what to do after a save of `savedRelPath`. Only that file's
 * already-indexed backlinks are consulted (FR-007) — no workspace scan.
 */
export function planHeadingSaveAction(params: {
  beforeContent: string;
  afterContent: string;
  savedRelPath: string;
  workspacePath: string;
  /** The index's markdown links (`GraphDatabase.getAllMarkdownLinks()`). */
  allLinks: MarkdownLinkRecord[];
  /** The index's wikilinks (`GraphDatabase.getAllWikilinks()`). */
  allWikilinks?: HeadingActionParams["allWikilinks"];
}): HeadingSaveAction {
  return planHeadingDiffAction(
    diffHeadings(params.beforeContent, params.afterContent),
    {
      changedRelPath: params.savedRelPath,
      workspacePath: params.workspacePath,
      allLinks: params.allLinks,
      allWikilinks: params.allWikilinks,
    },
  );
}

/**
 * Same decision for an external content change (watcher flush), diffing the
 * DB's stored headings against the changed file's new content before it is
 * indexed.
 */
export function planStoredHeadingAction(params: {
  beforeHeadings: readonly ExtractedHeading[];
  afterContent: string;
  changedRelPath: string;
  workspacePath: string;
  /** The index's markdown links (`GraphDatabase.getAllMarkdownLinks()`). */
  allLinks: MarkdownLinkRecord[];
  /** The index's wikilinks (`GraphDatabase.getAllWikilinks()`). */
  allWikilinks?: HeadingActionParams["allWikilinks"];
}): HeadingSaveAction {
  return planHeadingDiffAction(
    diffStoredHeadings(params.beforeHeadings, params.afterContent),
    {
      changedRelPath: params.changedRelPath,
      workspacePath: params.workspacePath,
      allLinks: params.allLinks,
      allWikilinks: params.allWikilinks,
    },
  );
}

// `[text](href "title")` / `![alt](href)` — also covers `(<href>)`, which
// `resolveLocalHrefPath`/`extractFragment` unwrap themselves.
const MARKDOWN_LINK_REGEX = /(!?\[[^\]]*\])\(((?:[^()]|\([^()]*\))+)\)/g;
const A_HREF_REGEX = /(<a\b[^>]*?(?<![\w-])href\s*=\s*["'])([^"']+)(["'])/gi;
const REF_DEF_REGEX = /^( {0,3}\[[^\]]+\]:[ \t]*)(<[^>]*>|\S+)(.*)$/gm;

function replaceFragment(href: string, newSlug: string): string {
  const wrapped = href.startsWith("<") && href.endsWith(">");
  const inner = wrapped ? href.slice(1, -1) : href;
  const rewritten = `${inner.slice(0, inner.indexOf("#") + 1)}${newSlug}`;
  return wrapped ? `<${rewritten}>` : rewritten;
}

/**
 * Rewrites `#oldSlug` → `#newSlug` in every backlink source file, touching
 * only hrefs that resolve to `targetRelPath` and carry exactly the old slug
 * (the same resolution and fragment rules the reactive scanner uses).
 */
export function buildAnchorRewriteEdits(params: {
  backlinks: BacklinkHit[];
  oldSlug: string;
  newSlug: string;
  targetRelPath: string;
  workspacePath: string;
  readFile: (absolutePath: string) => string | null;
  /** Ignore-list predicate (spec 155); ignored sources are never edited. */
  isIgnored?: (relPath: string) => boolean;
  /** Wikilinks whose heading fragment should follow the renamed heading. */
  wikilinkRewrite?: {
    oldHeading: ExtractedHeading;
    newHeading: ExtractedHeading;
    backlinks: WikilinkHeadingBacklink[];
  };
}): AnchorRewriteEdit[] {
  const {
    backlinks,
    oldSlug,
    newSlug,
    targetRelPath,
    workspacePath,
    readFile,
    wikilinkRewrite,
  } = params;
  const p = pathStyleFor(workspacePath, targetRelPath);
  const targetAbs = p.resolve(workspacePath, targetRelPath).toLowerCase();
  const wikiBySource = new Map<string, WikilinkHeadingBacklink[]>();
  for (const hit of wikilinkRewrite?.backlinks ?? []) {
    const list = wikiBySource.get(hit.sourcePath) ?? [];
    list.push(hit);
    wikiBySource.set(hit.sourcePath, list);
  }
  const sources = [
    ...new Set([...backlinks.map((b) => b.sourcePath), ...wikiBySource.keys()]),
  ];
  const edits: AnchorRewriteEdit[] = [];

  for (const relPath of sources) {
    if (params.isIgnored?.(relPath)) continue;
    const fsPath = p.resolve(workspacePath, relPath);
    const content = readFile(fsPath);
    if (content === null) continue;
    let replacements = 0;
    const wikiHits = wikiBySource.get(relPath) ?? [];
    const targetId = targetRelPath
      .toLowerCase()
      .replace(/\.(md|markdown)$/i, "");
    const wikiTargets = new Set<string>([
      ...wikiHits.map((h) => h.target.toLowerCase()),
      targetId,
      targetId.split("/").pop() ?? targetId,
    ]);

    const rewrite = (href: string): string | null => {
      const resolved = resolveLocalHrefPath(href, relPath, workspacePath);
      if (!resolved || resolved.toLowerCase() !== targetAbs) return null;
      if (extractFragment(href) !== oldSlug) return null;
      replacements++;
      return replaceFragment(href, newSlug);
    };

    const updated = rewriteOutsideCode(content, (text) => {
      let out = text.replace(
        MARKDOWN_LINK_REGEX,
        (match, linkPart: string, hrefContent: string) => {
          const titleIdx = hrefContent.search(/\s+"/);
          const href =
            titleIdx >= 0 ? hrefContent.slice(0, titleIdx) : hrefContent;
          const title = titleIdx >= 0 ? hrefContent.slice(titleIdx) : "";
          const next = rewrite(href);
          return next === null ? match : `${linkPart}(${next}${title})`;
        },
      );
      out = out.replace(
        A_HREF_REGEX,
        (match, prefix: string, href: string, suffix: string) => {
          const next = rewrite(href);
          return next === null ? match : `${prefix}${next}${suffix}`;
        },
      );
      out = out.replace(
        REF_DEF_REGEX,
        (match, prefix: string, href: string, rest: string) => {
          const next = rewrite(href);
          return next === null ? match : `${prefix}${next}${rest}`;
        },
      );
      if (wikilinkRewrite && wikiTargets.size > 0) {
        out = out.replace(
          /(!?)\[\[([^\]\n]+)\]\]/g,
          (match, bang: string, inner: string) => {
            const parts = parseWikilinkInner(inner);
            if (!parts.fragment) return match;
            const normalized = normalizeWikiLinkTarget(parts.target);
            if (!normalized || !wikiTargets.has(normalized.toLowerCase())) {
              return match;
            }
            if (
              !fragmentMatchesHeading(
                parts.fragment,
                wikilinkRewrite.oldHeading,
              )
            ) {
              return match;
            }
            replacements++;
            return formatWikilink({
              identifier: `${parts.target}#${replacementFragment(
                parts.fragment,
                wikilinkRewrite.oldHeading,
                wikilinkRewrite.newHeading,
              )}`,
              alias: parts.alias,
              embedded: bang === "!",
            });
          },
        );
      }
      return out;
    });

    if (replacements > 0) {
      edits.push({ fsPath, relPath, newContent: updated, replacements });
    }
  }
  return edits;
}

export interface SaveBurstTracker {
  /**
   * Call from `onWillSaveTextDocument`. Captures the baseline (pre-save
   * content) the first time a burst of saves starts for `key`; later saves
   * in the same burst keep the original baseline.
   */
  willSave(
    key: string,
    readBaseline: () => string | null,
    manual?: boolean,
  ): void;
  /** Call from `onDidSaveTextDocument` with the content that was just saved.
   * Returns true when this call scheduled a new evaluation for the captured
   * baseline (later saves in the same debounce burst return false). */
  didSave(key: string, content: string): boolean;
  dispose(): void;
}

/**
 * Pairs each save with the content the file had on disk BEFORE it, then
 * evaluates once the saves settle. Why a will-save baseline rather than
 * `GraphDatabase.getDocumentHeadings()`: the indexer re-indexes from its own
 * `onDidSaveTextDocument` listener and the file watcher, and VS Code gives no
 * ordering guarantee between listeners, so by the time our did-save runs the
 * index may already hold the NEW headings — the diff would silently see no
 * change. At will-save the file on disk is still the previous save by
 * definition, so the baseline can't race anything. Parsing both sides with
 * the same `extractHeadings` also avoids spurious diffs from
 * `getDocumentHeadings`' slightly different parser (closing `#`s, `~~~`).
 *
 * Non-manual (auto/focus-out) saves are debounced by `settleMs` so typing a
 * heading under auto-save (`Setup` → `Setu` → `Configuration`) is evaluated
 * once, from the first baseline to the final text, instead of prompting for
 * an intermediate half-typed slug.
 */
export function createSaveBurstTracker(opts: {
  settleMs: number;
  onSettled: (key: string, baseline: string, latest: string) => void;
}): SaveBurstTracker {
  const entries = new Map<
    string,
    { baseline: string; manual: boolean; timer?: ReturnType<typeof setTimeout> }
  >();
  return {
    willSave(key, readBaseline, manual = false) {
      const existing = entries.get(key);
      if (existing) {
        existing.manual = manual;
        return;
      }
      const baseline = readBaseline();
      if (baseline === null) return;
      entries.set(key, { baseline, manual });
    },
    didSave(key, content) {
      const entry = entries.get(key);
      if (!entry) return false;
      const scheduledNew = entry.timer === undefined;
      if (entry.timer) clearTimeout(entry.timer);
      entry.timer = setTimeout(
        () => {
          entries.delete(key);
          opts.onSettled(key, entry.baseline, content);
        },
        entry.manual ? 0 : opts.settleMs,
      );
      return scheduledNew;
    },
    dispose() {
      for (const entry of entries.values()) {
        if (entry.timer) clearTimeout(entry.timer);
      }
      entries.clear();
    },
  };
}
