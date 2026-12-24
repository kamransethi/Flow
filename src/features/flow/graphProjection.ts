import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { getActiveDocumentUri } from "../../core/activeWebview";
import type {
  GraphContractEdge,
  GraphContractNode,
  GraphContractPayload,
  GraphMissingOccurrence,
} from "../../shared/messageTypes";
import { NOTE_EXTENSIONS } from "../../shared/noteExtensions";
import { isPlaceholderTarget } from "../../shared/placeholderLinks";
import {
  computeBrokenMarkdownLinks,
  type BrokenMarkdownLink,
  type MarkdownLinkRecord,
} from "../../core/graph/brokenLinkQuery";
import { isLinkIgnored } from "./linkGuardian/linkIgnore";

/**
 * One outgoing link as `GraphDatabase.getOutgoingLinks` returns it. The
 * optional fields are always present in production; test doubles may omit
 * them (a link without `linkType` is treated as a wikilink).
 */
export interface GraphOutgoingLink {
  targetTitle: string;
  targetPath: string | null;
  rawTarget?: string;
  linkType?: "wikilink" | "markdown";
  lineNumber?: number;
  context?: string;
}

export interface GraphProjectionDb {
  getAllDocuments(): Array<{ path: string; title: string }>;
  getOutgoingLinks(docPath: string): GraphOutgoingLink[];
  getTagsForDocument(docPath: string): string[];
  getPropertiesForDocument?(
    docPath: string,
  ): Array<{ key: string; value: string }>;
  /**
   * All markdown-type outgoing links across every document, in the shape
   * consumed by `computeBrokenMarkdownLinks` (Task 2) — the one fs-truth
   * source for link brokenness. `GraphDatabase.getAllMarkdownLinks()`
   * already returns this exact shape, so no adapter is needed in production.
   */
  getAllMarkdownLinks(): MarkdownLinkRecord[];
}

export interface GraphProjectionContext {
  workspacePath: string;
  db: GraphProjectionDb;
}

function normalizeUnresolvedTitle(raw: string): string {
  return raw
    .trim()
    .replace(/\\([\\|#[\]])/g, "$1")
    .replace(/\\+$/g, "")
    .trim();
}

/** A missing target's merge key and display name (spec 130). */
export interface MissingTarget {
  key: string;
  name: string;
}

function stripNoteExtension(name: string): string | null {
  const ext = path.posix.extname(name).toLowerCase();
  if (!ext) return name;
  return NOTE_EXTENSIONS.has(ext) ? name.slice(0, -ext.length) : null;
}

/**
 * Normalises a missing target so every link to the same note meets on one
 * node. Notes merge by name, the way wikilinks resolve: `[[q3-plan]]`,
 * `[[folder/Q3-Plan]]` and `./q3-plan.md` are all `note:q3-plan`. Any other
 * file (an image, a PDF) merges by its workspace-relative path:
 * `file:docs/img/old.png`. `target` is a wikilink title or a workspace-
 * relative path; returns null for an empty target.
 */
export function missingTargetFor(target: string): MissingTarget | null {
  const clean = target.replace(/\\/g, "/").split("#")[0].trim();
  const base = clean.split("/").filter(Boolean).pop() ?? "";
  if (!base) return null;
  const note = stripNoteExtension(base);
  if (note) return { key: `note:${note.toLowerCase()}`, name: note };
  return {
    key: `file:${clean.replace(/^\.\//, "").toLowerCase()}`,
    name: base,
  };
}

/** True for a link target with an image or attachment extension. */
function isAssetTarget(target: string): boolean {
  return stripNoteExtension(target.split("#")[0].trim()) === null;
}

function occurrenceKey(sourcePath: string, line: number, raw: string): string {
  return `${sourcePath}\u0000${line}\u0000${raw}`;
}

function byLocation(
  a: GraphMissingOccurrence,
  b: GraphMissingOccurrence,
): number {
  return (
    a.sourcePath.localeCompare(b.sourcePath) || a.lineNumber - b.lineNumber
  );
}

function toUri(workspacePath: string, relPath: string): string {
  return vscode.Uri.file(path.join(workspacePath, relPath)).toString();
}

/** A broken link's resolved target, workspace-relative with `/` separators. */
function relativeTarget(
  workspacePath: string,
  link: BrokenMarkdownLink,
): string {
  return path
    .relative(workspacePath, link.resolvedAbsolutePath)
    .split(path.sep)
    .join("/");
}

function isInOpenScope(
  context: GraphProjectionContext,
  openWorkspacePaths: string[],
): boolean {
  if (openWorkspacePaths.length === 0) {
    return true;
  }
  return openWorkspacePaths.includes(context.workspacePath);
}

export function buildScopedGraphPayload(
  contexts: GraphProjectionContext[],
  openWorkspacePaths: string[],
  reason: GraphContractPayload["reason"],
): GraphContractPayload {
  const activeUri = getActiveDocumentUri()?.toString() ?? null;
  const nodes = new Map<string, GraphContractNode>();
  const edges: GraphContractEdge[] = [];
  const edgeIds = new Set<string>();
  const pushEdge = (edge: GraphContractEdge): void => {
    if (edgeIds.has(edge.edgeId)) return;
    edgeIds.add(edge.edgeId);
    edges.push(edge);
  };

  for (const context of contexts) {
    if (!isInOpenScope(context, openWorkspacePaths)) {
      continue;
    }

    const ws = context.workspacePath;
    const docs = context.db.getAllDocuments();
    const brokenLinks = computeBrokenMarkdownLinks(
      context.db.getAllMarkdownLinks(),
      ws,
      fs.existsSync,
    );
    for (const doc of docs) {
      const nodeId = `${ws}::${doc.path}`;
      const uri = toUri(ws, doc.path);
      const properties = context.db.getPropertiesForDocument?.(doc.path) ?? [];
      nodes.set(nodeId, {
        nodeId,
        title: doc.title || path.basename(doc.path, path.extname(doc.path)),
        kind: "resolved",
        isActive: uri === activeUri,
        uri,
        workspacePath: ws,
        relativePath: doc.path,
        ...(properties.length
          ? {
              properties: Object.fromEntries(
                properties.map((p) => [p.key, p.value]),
              ),
            }
          : {}),
        tags: context.db
          .getTagsForDocument(doc.path)
          .map((label) => ({ label })),
      });
    }

    // Missing notes (spec 130): unresolved wikilinks and broken markdown
    // links meet on ONE node per normalised target, which keeps every
    // occurrence so a click can list or jump to them.
    const addMissing = (
      sourcePath: string,
      target: MissingTarget,
      occurrence: GraphMissingOccurrence,
    ): void => {
      const sourceNodeId = `${ws}::${sourcePath}`;
      if (!nodes.has(sourceNodeId)) return;
      const nodeId = `${ws}::missing:${target.key}`;
      let node = nodes.get(nodeId);
      if (!node) {
        node = {
          nodeId,
          title: target.name,
          kind: "unresolved",
          isActive: false,
          workspacePath: ws,
          isMissing: true,
          ...(isPlaceholderTarget(target.name) ? { isPlaceholder: true } : {}),
          occurrences: [],
        };
        nodes.set(nodeId, node);
      }
      node.occurrences?.push(occurrence);
      pushEdge({
        edgeId: `${sourceNodeId}->${nodeId}`,
        sourceNodeId,
        targetNodeId: nodeId,
        isResolved: false,
        ...(occurrence.linkType ? { linkType: occurrence.linkType } : {}),
        ...(occurrence.lineNumber !== undefined
          ? { lineNumber: occurrence.lineNumber }
          : {}),
        ...(occurrence.context ? { context: occurrence.context } : {}),
        ...(occurrence.rawTarget ? { rawTarget: occurrence.rawTarget } : {}),
      });
    };

    const brokenKeys = new Set<string>();
    for (const link of brokenLinks) {
      brokenKeys.add(
        occurrenceKey(link.sourcePath, link.lineNumber, link.rawTarget),
      );
      if (isLinkIgnored(link.sourcePath)) continue;
      const target = missingTargetFor(relativeTarget(ws, link));
      if (!target) continue;
      const occurrence: GraphMissingOccurrence = {
        sourcePath: link.sourcePath,
        lineNumber: link.lineNumber,
        rawTarget: link.rawTarget,
        ...(link.context ? { context: link.context } : {}),
        linkType: "markdown",
        reason: link.reason,
      };
      addMissing(link.sourcePath, target, occurrence);
    }

    for (const doc of docs) {
      const sourceNodeId = `${ws}::${doc.path}`;
      for (const link of context.db.getOutgoingLinks(doc.path)) {
        const meta = {
          ...(link.linkType ? { linkType: link.linkType } : {}),
          ...(link.lineNumber !== undefined
            ? { lineNumber: link.lineNumber }
            : {}),
          ...(link.context ? { context: link.context } : {}),
          ...(link.rawTarget ? { rawTarget: link.rawTarget } : {}),
        };
        if (link.targetPath) {
          pushEdge({
            edgeId: `${sourceNodeId}->${ws}::${link.targetPath}`,
            sourceNodeId,
            targetNodeId: `${ws}::${link.targetPath}`,
            isResolved: true,
            ...meta,
          });
          continue;
        }

        const title = normalizeUnresolvedTitle(link.targetTitle);
        if (!title || title.endsWith("\\")) continue;
        const rawTarget = link.rawTarget ?? link.targetTitle;
        const lineNumber = link.lineNumber ?? 0;
        const isMarkdown = link.linkType === "markdown";

        // Broken markdown links were added above from the fs-truth check.
        if (
          isMarkdown &&
          brokenKeys.has(occurrenceKey(doc.path, lineNumber, rawTarget))
        ) {
          continue;
        }

        // An image or attachment that isn't indexed as a note: an asset
        // node, not a missing note (wikilinks can't be checked on disk).
        if (isAssetTarget(title)) {
          const assetId = `${ws}::placeholder:${title}`;
          if (!nodes.has(assetId)) {
            nodes.set(assetId, {
              nodeId: assetId,
              title,
              kind: "unresolved",
              isActive: false,
              workspacePath: ws,
            });
          }
          pushEdge({
            edgeId: `${sourceNodeId}->${assetId}`,
            sourceNodeId,
            targetNodeId: assetId,
            isResolved: false,
            ...meta,
          });
          continue;
        }

        // A markdown link to a note that exists on disk but isn't indexed
        // is not missing; the fs check above is the truth for markdown.
        if (isMarkdown) continue;

        const target = missingTargetFor(title);
        if (target) {
          addMissing(doc.path, target, {
            sourcePath: doc.path,
            lineNumber,
            rawTarget,
            ...(link.context ? { context: link.context } : {}),
            linkType: link.linkType ?? "wikilink",
            reason: "unresolved-wikilink",
          });
        }
      }
    }
  }

  for (const node of nodes.values()) node.occurrences?.sort(byLocation);

  const resolvedNodes = Array.from(nodes.values()).filter((node) => {
    if (node.kind === "unresolved") {
      return node.title.length > 0 && !node.title.endsWith("\\");
    }
    return Boolean(node.uri);
  });

  // Only set activeUri if the active node is actually in the scoped graph
  const activeNodeInGraph =
    activeUri && resolvedNodes.some((n) => n.uri === activeUri);
  const finalActiveUri = activeNodeInGraph ? activeUri : null;

  const resolvedNodeIds = new Set(resolvedNodes.map((n) => n.nodeId));

  return {
    reason,
    graph: {
      nodes: resolvedNodes,
      edges: edges.filter(
        (edge) =>
          resolvedNodeIds.has(edge.sourceNodeId) &&
          resolvedNodeIds.has(edge.targetNodeId),
      ),
    },
    activeUri: finalActiveUri,
    emptyState:
      resolvedNodes.filter((node) => node.kind === "resolved").length === 0
        ? {
            title: "No notes in scope",
            description:
              "Open a folder with markdown notes or rebuild the graph index.",
          }
        : null,
  };
}
