/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * fixCurrentFile — pure plan-builder for "Repair broken references in
 * current file". Unlike renameGuard/deleteGuard (which react to a specific
 * rename/delete event with a definite old→new mapping), this command finds
 * a NEW home for a target that's already broken when invoked — e.g. a file
 * moved outside VS Code, or one that drifted out of sync for any reason —
 * by basename-matching it against the knowledge graph's already-indexed
 * document list (`GraphDatabase.getAllDocuments()`). Exactly one basename
 * match is required; zero or multiple candidates are left broken rather
 * than guessed at, mirroring the mdlinks/fix-refs extension this feature
 * family is modeled on, which never silently picks among ambiguous targets.
 */

import { pathStyleFor } from "../../../core/graph/pathStyle";
import { rewriteMarkdownLinksInContent } from "../../../core/graph/markdownLinkRename";
import {
  computeBrokenMarkdownLinks,
  type MarkdownLinkRecord,
} from "../../../core/graph/brokenLinkQuery";

export interface CurrentFileLinkFix {
  rawTarget: string;
  newHref: string;
  lineNumber: number;
  /** How many lines in the file referenced this same broken target (all fixed in one pass). */
  occurrences: number;
}

export interface CurrentFileLinkSkip {
  rawTarget: string;
  lineNumber: number;
  occurrences: number;
  reason: "no-candidate" | "ambiguous";
}

export interface CurrentFileFixPlan {
  newContent: string;
  fixes: CurrentFileLinkFix[];
  skipped: CurrentFileLinkSkip[];
  /** True when the file is on the Link Guardian ignore list: nothing is planned (spec 155). */
  ignored?: true;
}

/**
 * Pure — repairs every broken local link in `content` (the current file)
 * by basename-matching its target against `documents` (the knowledge
 * graph's indexed document list). Never touches disk or the KG itself —
 * the caller applies `newContent` and re-indexes afterward.
 */
export function buildCurrentFileFixPlan(params: {
  content: string;
  sourceFsPath: string;
  sourceRelPath: string;
  workspacePath: string;
  /** This file's own outgoing markdown links, already filtered to sourcePath === sourceRelPath. */
  thisFileLinks: MarkdownLinkRecord[];
  /** The knowledge graph's indexed documents (`GraphDatabase.getAllDocuments()`). */
  documents: Array<{ path: string }>;
  fileExists: (absolutePath: string) => boolean;
  /** Ignore-list predicate on a workspace-relative path (spec 155). */
  isIgnored?: (relPath: string) => boolean;
}): CurrentFileFixPlan {
  const {
    content,
    sourceFsPath,
    sourceRelPath,
    workspacePath,
    thisFileLinks,
    documents,
    fileExists,
  } = params;

  if (params.isIgnored?.(sourceRelPath)) {
    return { newContent: content, fixes: [], skipped: [], ignored: true };
  }

  const broken = computeBrokenMarkdownLinks(
    thisFileLinks.filter((l) => l.sourcePath === sourceRelPath),
    workspacePath,
    fileExists,
  );

  // Group by resolved target so a target referenced from several lines is
  // only looked up and rewritten once.
  const groups = new Map<string, typeof broken>();
  for (const link of broken) {
    const key = link.resolvedAbsolutePath.toLowerCase();
    const group = groups.get(key);
    if (group) group.push(link);
    else groups.set(key, [link]);
  }

  const p = pathStyleFor(workspacePath, sourceFsPath, sourceRelPath);
  const fixes: CurrentFileLinkFix[] = [];
  const skipped: CurrentFileLinkSkip[] = [];
  let newContent = content;

  for (const group of groups.values()) {
    const first = group[0];
    const basename = p.basename(first.resolvedAbsolutePath).toLowerCase();
    const candidates = documents.filter(
      (d) => p.basename(d.path).toLowerCase() === basename,
    );

    if (candidates.length !== 1) {
      skipped.push({
        rawTarget: first.rawTarget,
        lineNumber: first.lineNumber,
        occurrences: group.length,
        reason: candidates.length === 0 ? "no-candidate" : "ambiguous",
      });
      continue;
    }

    const candidateAbsPath = p.resolve(workspacePath, candidates[0].path);
    if (!fileExists(candidateAbsPath)) {
      skipped.push({
        rawTarget: first.rawTarget,
        lineNumber: first.lineNumber,
        occurrences: group.length,
        reason: "no-candidate",
      });
      continue;
    }

    const rewritten = rewriteMarkdownLinksInContent(
      newContent,
      sourceFsPath,
      first.resolvedAbsolutePath,
      candidateAbsPath,
    );
    if (rewritten === newContent) {
      skipped.push({
        rawTarget: first.rawTarget,
        lineNumber: first.lineNumber,
        occurrences: group.length,
        reason: "no-candidate",
      });
      continue;
    }
    newContent = rewritten;

    const newRel = p
      .relative(p.dirname(sourceFsPath), candidateAbsPath)
      .replace(/\\/g, "/");
    fixes.push({
      rawTarget: first.rawTarget,
      newHref: newRel.startsWith("..") ? newRel : `./${newRel}`,
      lineNumber: first.lineNumber,
      occurrences: group.length,
    });
  }

  return { newContent, fixes, skipped };
}
