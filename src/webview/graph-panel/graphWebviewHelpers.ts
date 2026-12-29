import type { GraphContractNode } from "../../shared/messageTypes";
import { NOTE_EXTENSIONS } from "../../shared/noteExtensions";
import type { NodeType } from "./foam/protocol";

const IMAGE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".svg",
  ".bmp",
  ".tiff",
  ".ico",
]);

export function extensionFromNode(node: GraphContractNode): string {
  const pathLike = node.uri?.split("/").pop() ?? node.title;
  const dot = pathLike.lastIndexOf(".");
  return dot === -1 ? "" : pathLike.slice(dot).toLowerCase();
}

/** Workspace-relative path of a node (`docs/a.md`), falling back to its id. */
export function nodeRelativePath(
  node: Pick<GraphContractNode, "nodeId" | "relativePath">,
): string {
  if (node.relativePath) return node.relativePath.replace(/\\/g, "/");
  const sep = node.nodeId.lastIndexOf("::");
  const raw = sep === -1 ? node.nodeId : node.nodeId.slice(sep + 2);
  return raw.replace(/\\/g, "/");
}

/** Folder shown for a note; empty means the workspace root. */
export function nodeFolder(
  node: Pick<GraphContractNode, "nodeId" | "relativePath">,
): string {
  const rel = nodeRelativePath(node);
  const slash = rel.lastIndexOf("/");
  return slash <= 0 ? "" : rel.slice(0, slash);
}

/**
 * Labels for nodes whose titles collide: append the folder (or the file name
 * at the workspace root) so two notes called "Project Agreement" are
 * distinguishable on the canvas. Nodes with unique titles are omitted.
 */
export function duplicateTitleLabels(
  nodes: readonly Pick<
    GraphContractNode,
    "nodeId" | "title" | "relativePath" | "kind" | "isMissing"
  >[],
): Map<string, string> {
  const counts = new Map<string, number>();
  for (const node of nodes) {
    const key = node.title.trim().toLowerCase();
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const labels = new Map<string, string>();
  for (const node of nodes) {
    if ((counts.get(node.title.trim().toLowerCase()) ?? 0) < 2) continue;
    if (node.kind !== "resolved") continue;
    const rel = nodeRelativePath(node);
    const folder = nodeFolder(node);
    const suffix = folder || rel.split("/").pop() || rel;
    labels.set(node.nodeId, `${node.title} \u2014 ${suffix}`);
  }
  return labels;
}

export function resolveNodeType(node: GraphContractNode): NodeType {
  // A missing note's title can be a file name ("old.png", "report.pdf")
  // that looks exactly like a real image or attachment, so check this before
  // extension-sniffing: every missing target is one "Missing note" category.
  if (node.isMissing) {
    return "placeholder";
  }

  // Check extension first — image/attachment files get their proper type
  // even when unresolved (not yet indexed as documents in the DB).
  const ext = extensionFromNode(node);
  if (IMAGE_EXTENSIONS.has(ext)) {
    return "image";
  }
  if (ext && !NOTE_EXTENSIONS.has(ext)) {
    return "attachment";
  }

  if (node.kind === "unresolved") {
    return "placeholder";
  }

  const title = node.title.toLowerCase();
  if (title.startsWith("#")) {
    return "tag";
  }

  return "note";
}

/** Where `GRAPH_JUMP_TO_LOCATION` opens: a source note and a 1-based line. */
export interface GraphJumpTarget {
  workspacePath: string;
  path: string;
  lineNumber: number;
}

/** The URI a node click opens directly, or null for tags, missing notes and folder hubs. */
export function openableNoteUri(
  node: Pick<GraphContractNode, "kind" | "isMissing" | "uri"> | undefined,
): string | null {
  if (!node || node.kind !== "resolved" || node.isMissing || !node.uri) {
    return null;
  }
  return node.uri;
}

/**
 * The note name "Create note" would make for a missing node (spec 143), or
 * null when the missing target is not a note (a missing PDF or image).
 */
export function creatableNoteTarget(title: string): string | null {
  const target = title.trim();
  if (!target) return null;
  const ext = /\.([a-z0-9]+)$/i.exec(target)?.[1]?.toLowerCase();
  if (ext && ext !== "md" && ext !== "markdown") return null;
  return target;
}
