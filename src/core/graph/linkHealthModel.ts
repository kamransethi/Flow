/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * linkHealthModel — the pure model behind the Link health view, its
 * Problems-panel diagnostics and its quick fixes (spec 125, WP-A2). It turns
 * the shared link-health report (linkHealth.ts) into one flat list of
 * issues, scopes and groups it, and works out the repair candidates and the
 * one-line rewrite for a chosen candidate. No VS Code API, no disk: the
 * vscode-facing layer (linkHealthView.ts, linkHealthDiagnostics.ts) supplies
 * file lists and contents.
 */

import * as path from "path";
import { pathStyleFor } from "./pathStyle";
import { rewriteOutsideCode } from "../../shared/markdownCode";
import { rewriteMarkdownLinksInContent } from "./markdownLinkRename";
import { normalizeWikiLinkTarget } from "./graphFileTypes";
import {
  headingsOf,
  resolveLocalHrefPath,
  type HeadingSource,
} from "./brokenLinkQuery";
import type { BrokenLinkReason, LinkHealth } from "./linkHealth";

export type LinkIssueReason = BrokenLinkReason | "ambiguous-wikilink";

/** One broken or ambiguous link, located in a workspace file. */
export interface LinkIssue {
  workspacePath: string;
  /** Workspace-relative source file, `/`-separated. */
  file: string;
  /** 1-based line of the link in `file`. */
  line: number;
  /** The link target as indexed (markdown href or normalised wikilink name). */
  target: string;
  /** The line excerpt around the link. */
  text: string;
  linkType: "wikilink" | "markdown";
  kind: "broken" | "ambiguous";
  reason: LinkIssueReason;
  /** legacy-slug only: the GitHub slug the fragment should use. */
  suggestedSlug?: string;
  /** Ambiguous only: every note the name matches. */
  candidates: string[];
  /** Ambiguous only: the note the link resolves to today. */
  chosen?: string;
}

/** A target the user can repoint the link at. */
export type LinkFixCandidate =
  | { kind: "path"; relPath: string; current?: boolean }
  | { kind: "heading"; slug: string; text: string };

export interface LinkIssueFileGroup {
  workspacePath: string;
  file: string;
  issues: LinkIssue[];
}

/** Flattens one workspace folder's link-health report into issues. */
export function issuesFromHealth(
  workspacePath: string,
  health: LinkHealth,
): LinkIssue[] {
  const broken: LinkIssue[] = health.broken.map((b) => ({
    workspacePath,
    file: b.from,
    line: b.line,
    target: b.target,
    text: b.text,
    linkType: b.linkType,
    kind: "broken",
    reason: b.reason,
    ...(b.suggestedSlug ? { suggestedSlug: b.suggestedSlug } : {}),
    candidates: [],
  }));
  const ambiguous: LinkIssue[] = health.ambiguous.map((a) => ({
    workspacePath,
    file: a.from,
    line: a.line,
    target: a.target,
    text: a.text,
    linkType: "wikilink",
    kind: "ambiguous",
    reason: "ambiguous-wikilink",
    candidates: a.candidates,
    chosen: a.chosen,
  }));
  return [...broken, ...ambiguous];
}

/** Absolute path of the issue's source file. */
export function issueSourcePath(issue: LinkIssue): string {
  return pathStyleFor(issue.workspacePath, issue.file).join(
    issue.workspacePath,
    issue.file,
  );
}

function isSameOrUnder(absPath: string, root: string): boolean {
  const p = pathStyleFor(absPath, root);
  const rel = p.relative(root, absPath);
  return rel === "" || (!rel.startsWith("..") && !p.isAbsolute(rel));
}

/**
 * Keeps the issues whose source file is the scope folder (or file) or lies
 * under it — the Explorer "Show all broken links" folder entry. No scope
 * returns every issue.
 */
export function filterIssuesToScope(
  issues: LinkIssue[],
  scopeFsPath: string | undefined,
): LinkIssue[] {
  if (!scopeFsPath) return issues;
  return issues.filter((i) => isSameOrUnder(issueSourcePath(i), scopeFsPath));
}

/** Groups issues by source file: files alphabetical, links by line. */
export function groupIssuesByFile(issues: LinkIssue[]): LinkIssueFileGroup[] {
  const groups = new Map<string, LinkIssueFileGroup>();
  for (const issue of issues) {
    const key = issueSourcePath(issue);
    let group = groups.get(key);
    if (!group) {
      group = {
        workspacePath: issue.workspacePath,
        file: issue.file,
        issues: [],
      };
      groups.set(key, group);
    }
    group.issues.push(issue);
  }
  const sorted = [...groups.values()].sort((a, b) =>
    a.file.localeCompare(b.file),
  );
  for (const g of sorted) g.issues.sort((a, b) => a.line - b.line);
  return sorted;
}

/** Short label for the kind of problem ("Missing file", ...). */
export function describeIssue(issue: LinkIssue): string {
  switch (issue.reason) {
    case "missing-file":
      return "Missing file";
    case "missing-heading":
      return "Missing heading";
    case "legacy-slug":
      return "Old heading anchor";
    case "unresolved-wikilink":
      return "No matching note";
    case "ambiguous-wikilink":
      return `Matches ${issue.candidates.length} notes`;
  }
}

/** The link as written by the user, for labels: `[[name]]` or the href. */
export function displayTarget(issue: LinkIssue): string {
  return issue.linkType === "wikilink" ? `[[${issue.target}]]` : issue.target;
}

/** The Problems-panel message for an issue. */
export function diagnosticMessage(issue: LinkIssue): string {
  const target = displayTarget(issue);
  switch (issue.reason) {
    case "missing-file":
      return `Broken link: ${target} points to a file that does not exist.`;
    case "missing-heading":
      return `Broken link: ${target} points to a heading that does not exist.`;
    case "legacy-slug":
      return `Anchor uses an old Flow slug: ${target}; update to #${issue.suggestedSlug ?? ""}.`;
    case "unresolved-wikilink":
      return `Broken link: ${target} matches no note.`;
    case "ambiguous-wikilink":
      return `Ambiguous link: ${target} matches ${issue.candidates.length} notes${
        issue.chosen ? ` and resolves to ${issue.chosen}` : ""
      }.`;
  }
}

/** Stable identity of an issue (source file + line + target + reason). */
export function issueKey(issue: LinkIssue): string {
  return [issueSourcePath(issue), issue.line, issue.reason, issue.target].join(
    "\u0000",
  );
}

/**
 * The file name a repair looks for: the missing markdown target's basename,
 * or a broken wikilink's last path segment. Null when there is nothing to
 * look up (anchors, ambiguous links).
 */
export function missingTargetBasename(issue: LinkIssue): string | null {
  if (issue.reason === "missing-file") {
    const abs = resolveLocalHrefPath(
      issue.target,
      issue.file,
      issue.workspacePath,
    );
    return abs ? pathStyleFor(issue.workspacePath, abs).basename(abs) : null;
  }
  if (issue.reason === "unresolved-wikilink") {
    const last = issue.target.split("/").pop() ?? "";
    return last || null;
  }
  return null;
}

const NOTE_EXTENSION = /\.(md|markdown)$/i;

function stemKey(p: string): string {
  return path.posix
    .basename(p.replace(/\\/g, "/"))
    .replace(NOTE_EXTENSION, "")
    .toLowerCase();
}

/** Nearest first: same folder as the source, then shallowest, then A–Z. */
function byNearness(sourceFile: string) {
  const sourceDir = path.posix.dirname(sourceFile);
  return (a: string, b: string): number => {
    const sameA = path.posix.dirname(a) === sourceDir ? 0 : 1;
    const sameB = path.posix.dirname(b) === sourceDir ? 0 : 1;
    if (sameA !== sameB) return sameA - sameB;
    const depth = a.split("/").length - b.split("/").length;
    return depth !== 0 ? depth : a.localeCompare(b);
  };
}

/**
 * Files the link could be repointed at, nearest first.
 *
 * - ambiguous wikilink: each note the name matches (the current one marked);
 * - missing markdown file: files with the same name (`knownPaths`: indexed
 *   documents plus a filesystem search, workspace-relative);
 * - unresolved wikilink: notes with the same name (a folder-qualified
 *   `[[old/dir/note]]` whose folder moved), or a file with that name.
 *
 * Heading repairs use `headingCandidates` instead.
 */
export function pathCandidates(
  issue: LinkIssue,
  knownPaths: string[],
): LinkFixCandidate[] {
  if (issue.reason === "ambiguous-wikilink") {
    return [...issue.candidates]
      .sort(byNearness(issue.file))
      .map((relPath) => ({
        kind: "path",
        relPath,
        current: relPath === issue.chosen,
      }));
  }
  const basename = missingTargetBasename(issue);
  if (!basename) return [];
  const unique = [...new Set(knownPaths.map((p) => p.replace(/\\/g, "/")))];
  let matches: string[];
  if (issue.reason === "missing-file") {
    const wanted = basename.toLowerCase();
    matches = unique.filter(
      (p) => path.posix.basename(p).toLowerCase() === wanted,
    );
  } else {
    const hasExtension = path.posix.extname(basename) !== "";
    const wanted =
      hasExtension && !NOTE_EXTENSION.test(basename)
        ? basename.toLowerCase()
        : null;
    matches = unique.filter((p) =>
      wanted
        ? path.posix.basename(p).toLowerCase() === wanted
        : NOTE_EXTENSION.test(p) && stemKey(p) === stemKey(basename),
    );
  }
  return matches
    .filter((p) => p !== issue.file)
    .sort(byNearness(issue.file))
    .map((relPath) => ({ kind: "path", relPath }));
}

/** True for the issues a heading candidate repairs. */
export function isAnchorIssue(issue: LinkIssue): boolean {
  return issue.reason === "missing-heading" || issue.reason === "legacy-slug";
}

/** Absolute path of the file whose headings an anchor issue names. */
export function headingTargetPath(issue: LinkIssue): string | null {
  if (!isAnchorIssue(issue)) return null;
  if (issue.target.trim().startsWith("#")) return issueSourcePath(issue);
  return resolveLocalHrefPath(issue.target, issue.file, issue.workspacePath);
}

/** The headings of the link's target file, as repair candidates. A legacy
 * slug has one: the same heading under its GitHub slug. */
export function headingCandidates(
  issue: LinkIssue,
  targetContent: HeadingSource | null,
): LinkFixCandidate[] {
  if (issue.reason === "legacy-slug" && issue.suggestedSlug) {
    const slug = issue.suggestedSlug;
    const heading =
      targetContent === null
        ? undefined
        : headingsOf(targetContent).find((h) => h.slug === slug);
    return [{ kind: "heading", slug, text: heading?.text ?? slug }];
  }
  if (issue.reason !== "missing-heading" || targetContent === null) return [];
  return headingsOf(targetContent).map((h) => ({
    kind: "heading",
    slug: h.slug,
    text: h.text,
  }));
}

/** The label shown for a candidate in the QuickPick and quick-fix menu. */
export function candidateLabel(candidate: LinkFixCandidate): string {
  return candidate.kind === "path" ? candidate.relPath : `#${candidate.slug}`;
}

const WIKILINK_REGEX = /\[\[([^\]]+)\]\]/g;

function rewriteWikilinks(
  lineText: string,
  issue: LinkIssue,
  relPath: string,
): string {
  const newName = relPath.replace(NOTE_EXTENSION, "");
  // A `[[x]]` shown as code on the same line is an example; leave it alone.
  return rewriteOutsideCode(lineText, (text) =>
    text.replace(WIKILINK_REGEX, (match, inner: string) => {
      if (normalizeWikiLinkTarget(inner) !== issue.target) return match;
      const cut = inner.search(/[#|]/);
      const name = (cut === -1 ? inner : inner.slice(0, cut)).trim();
      const rest = cut === -1 ? "" : inner.slice(cut);
      // Keep what the reader sees: `[[note]]` becomes `[[dir/note|note]]`.
      const alias = rest.includes("|") ? "" : `|${name}`;
      return `[[${newName}${rest}${alias}]]`;
    }),
  );
}

function replaceHref(
  lineText: string,
  oldHref: string,
  newHref: string,
): string {
  return rewriteOutsideCode(lineText, (text) =>
    replaceFirstHref(text, oldHref, newHref),
  );
}

function replaceFirstHref(
  lineText: string,
  oldHref: string,
  newHref: string,
): string {
  for (const [before, after] of [
    ["(", ")"],
    ["(<", ">"],
    ['"', '"'],
    ["'", "'"],
    [": ", ""],
  ]) {
    const needle = `${before}${oldHref}${after}`;
    const at = lineText.indexOf(needle);
    if (at !== -1) {
      return (
        lineText.slice(0, at) +
        `${before}${newHref}${after}` +
        lineText.slice(at + needle.length)
      );
    }
  }
  return lineText;
}

/**
 * Rewrites the issue's link in `lineText` (the text of its source line) to
 * point at `candidate`. Returns null when the link is no longer on that line
 * (the file changed since the scan) or the candidate does not apply.
 */
export function applyLinkFixToLine(
  lineText: string,
  issue: LinkIssue,
  candidate: LinkFixCandidate,
): string | null {
  let updated: string;
  if (candidate.kind === "heading") {
    if (!isAnchorIssue(issue)) return null;
    const hash = issue.target.indexOf("#");
    const base = hash === -1 ? issue.target : issue.target.slice(0, hash);
    updated = replaceHref(lineText, issue.target, `${base}#${candidate.slug}`);
  } else if (issue.linkType === "wikilink") {
    updated = rewriteWikilinks(lineText, issue, candidate.relPath);
  } else {
    const oldAbs = resolveLocalHrefPath(
      issue.target,
      issue.file,
      issue.workspacePath,
    );
    if (!oldAbs) return null;
    updated = rewriteMarkdownLinksInContent(
      lineText,
      issueSourcePath(issue),
      oldAbs,
      pathStyleFor(issue.workspacePath, candidate.relPath).join(
        issue.workspacePath,
        candidate.relPath,
      ),
      issue.workspacePath,
    );
  }
  return updated === lineText ? null : updated;
}
