/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * Shared helpers for building the NAVIGATION_CONTEXT_RESULT payload.
 *
 * Extracted from three copy-pasted implementations in:
 *   - MarkdownEditorProvider.refreshLinksForDocument
 *   - fileHandlers.handleNavigationContextRequest
 *   - fileHandlers.handleRefreshDocumentLinks
 *
 * See spec 061: Indexer Query Unification.
 */

import * as path from "path";
import * as fs from "fs";
import type { GraphDatabase } from "../../core/graph/database";
import { resolveWikilinkPath } from "../../features/flow/index";
import {
  isGraphAttachmentPath,
  isGraphImagePath,
} from "../../core/graph/graphFileTypes";
import { normalizeLinkTargetPath } from "./pathUtils";
import { isExternalSchemeHref } from "../../core/graph/brokenLinkQuery";
import { linkFragment } from "../../shared/linkFragment";
import { extractHeadings, matchHeading } from "../../shared/headingUtils";
import { findBlock } from "../../shared/blockRefs";

export interface NavigationEntry {
  key: string;
  notePath: string;
  title: string;
  /** The section the link points at (`#anchor` or wikilink heading). */
  fragment: string | null;
  occurrenceCount: number;
  broken: boolean;
  rawHref: string;
  linkType: "wikilink" | "markdown";
  /** Mention snippet for an unlinked-mention row. */
  context?: string;
}

export interface NavigationResponse {
  outgoing: NavigationEntry[];
  backlinks: NavigationEntry[];
  unlinkedMentions?: NavigationEntry[];
}

/**
 * Resolve a markdown link's raw href against the source document's directory
 * and return the workspace-relative path if a real file exists there.
 * Markdown hrefs are resolved relative to the source file, per standard
 * markdown convention (mirrors markdownLinkRename.ts).
 */
function resolveMarkdownLinkOnDisk(
  rawTarget: string,
  sourceRelPath: string,
  workspacePath: string,
): string | null {
  if (isExternalSchemeHref(rawTarget)) return null;

  const cleanTarget = normalizeLinkTargetPath(rawTarget);
  if (!cleanTarget) return null;

  const sourceDir = path.dirname(path.join(workspacePath, sourceRelPath));
  const absCandidate = path.resolve(sourceDir, cleanTarget);
  if (!fs.existsSync(absCandidate)) return null;

  return path.relative(workspacePath, absCandidate).split(path.sep).join("/");
}

/**
 * Resolve a wikilink target that points at an attachment/image (a relative
 * path, per normalizeWikiLinkTarget) against the workspace root, per Foam's
 * vault-relative wikilink convention. Returns null for note-identifier
 * wikilinks (not path-shaped) or when no file exists at that path.
 */
function resolveWikilinkAttachmentOnDisk(
  targetTitle: string,
  workspacePath: string,
): string | null {
  if (!isGraphAttachmentPath(targetTitle) && !isGraphImagePath(targetTitle)) {
    return null;
  }
  const absCandidate = path.resolve(workspacePath, targetTitle);
  return fs.existsSync(absCandidate) ? targetTitle : null;
}

/**
 * Build the outgoing + backlinks payload for a document.
 *
 * This is the single source of truth for the NAVIGATION_CONTEXT_RESULT message.
 * All code paths that serve the Properties panel call this function.
 */
function wikilinkFragmentMissing(
  db: GraphDatabase,
  workspacePath: string,
  targetPath: string,
  fragment: string,
): boolean {
  let content =
    typeof db.getDocumentBody === "function"
      ? db.getDocumentBody(targetPath)
      : undefined;
  if (content === undefined) {
    try {
      content = fs.readFileSync(
        path.resolve(workspacePath, targetPath),
        "utf8",
      );
    } catch {
      return false;
    }
  }
  if (fragment.startsWith("^")) return !findBlock(content, fragment.slice(1));
  const stored =
    typeof db.getStoredHeadings === "function"
      ? db.getStoredHeadings(targetPath)
      : undefined;
  const headings = stored ?? extractHeadings(content);
  return !matchHeading(headings, fragment);
}

export function buildNavigationResponse(
  db: GraphDatabase,
  relPath: string,
  workspacePath: string,
): NavigationResponse {
  const rawOutgoing = db.getOutgoingLinks(relPath);
  const outgoingMap = new Map<string, NavigationEntry>();

  for (const link of rawOutgoing) {
    let targetPath = link.targetPath;
    let broken = false;

    if (!targetPath) {
      const resolved = resolveWikilinkPath(
        link.targetTitle,
        workspacePath,
        path.join(workspacePath, relPath),
      );
      if (resolved) {
        targetPath = path
          .relative(workspacePath, resolved)
          .split(path.sep)
          .join("/");
      } else {
        // Index miss — the target isn't in the documents table, either because
        // its file type isn't configured for indexing (e.g. images) or its
        // folder is excluded (e.g. hidden dot-folders). That doesn't mean the
        // link is broken: check the filesystem directly before giving up.
        const fsTargetPath =
          link.linkType === "markdown"
            ? resolveMarkdownLinkOnDisk(link.rawTarget, relPath, workspacePath)
            : resolveWikilinkAttachmentOnDisk(link.targetTitle, workspacePath);

        if (fsTargetPath) {
          targetPath = fsTargetPath;
        } else {
          broken = true;
          targetPath = link.targetTitle;
        }
      }
    }

    if (
      targetPath &&
      !broken &&
      !fs.existsSync(path.resolve(workspacePath, targetPath))
    ) {
      broken = true;
    }
    if (
      targetPath &&
      !broken &&
      link.linkType === "wikilink" &&
      link.fragment &&
      wikilinkFragmentMissing(db, workspacePath, targetPath, link.fragment)
    ) {
      broken = true;
    }

    const key = targetPath || link.targetTitle;
    if (outgoingMap.has(key)) {
      outgoingMap.get(key)!.occurrenceCount++;
    } else {
      const resolvedTitle =
        !broken && targetPath
          ? db.getDocumentByPath(targetPath)?.title
          : undefined;
      outgoingMap.set(key, {
        key,
        notePath: targetPath || link.targetTitle,
        title: resolvedTitle || link.targetTitle,
        fragment:
          link.fragment ||
          linkFragment({
            rawTarget: link.rawTarget,
            target: link.targetTitle,
            linkType: link.linkType,
            text: link.context,
          }),
        occurrenceCount: 1,
        broken,
        rawHref: link.rawTarget,
        linkType: link.linkType,
      });
    }
  }

  const rawBacklinks = db.getBacklinks(relPath);
  const backlinksMap = new Map<string, NavigationEntry>();

  for (const entry of rawBacklinks) {
    const key = entry.sourcePath;
    if (backlinksMap.has(key)) {
      backlinksMap.get(key)!.occurrenceCount++;
    } else {
      backlinksMap.set(key, {
        key,
        notePath: entry.sourcePath,
        title: entry.sourceTitle || path.basename(entry.sourcePath, ".md"),
        fragment: linkFragment({
          rawTarget: entry.rawTarget,
          target: entry.rawTarget,
          linkType: entry.linkType,
          text: entry.context,
        }),
        occurrenceCount: 1,
        broken: false,
        rawHref: entry.rawTarget,
        linkType: entry.linkType,
      });
    }
  }

  const unlinkedMentions =
    typeof db.getUnlinkedReferences === "function"
      ? db
          .getUnlinkedReferences(relPath)
          .slice(0, 20)
          .map((entry) => ({
            key: `mention:${entry.sourcePath}`,
            notePath: entry.sourcePath,
            title: entry.sourceTitle || path.basename(entry.sourcePath, ".md"),
            fragment: null,
            occurrenceCount: 1,
            broken: false,
            rawHref: "",
            linkType: "wikilink" as const,
            context: entry.context,
          }))
      : [];
  return {
    outgoing: Array.from(outgoingMap.values()),
    backlinks: Array.from(backlinksMap.values()),
    ...(unlinkedMentions.length ? { unlinkedMentions } : {}),
  };
}

/**
 * Re-parse a document's links into the database and resolve them.
 *
 * Clears existing links for the document, inserts the new set, then calls
 * resolveLinks() so every inserted link gets a resolvedPath immediately —
 * eliminating the window where freshly saved links appear as unresolved.
 */
export function reindexDocumentLinks(
  db: GraphDatabase,
  docId: number,
  links: Array<{
    target: string;
    rawTarget: string;
    linkType: "wikilink" | "markdown";
    fragment?: string;
    alias?: string;
    embedded?: boolean;
    lineNumber: number;
    context: string;
  }>,
): void {
  db.clearLinksForDocument(docId);
  for (const link of links) {
    db.insertLink(
      docId,
      link.target,
      link.lineNumber,
      link.context,
      link.rawTarget,
      link.linkType,
      link.fragment ?? "",
      link.alias ?? "",
      link.embedded === true,
    );
  }
  db.resolveLinks();
}
