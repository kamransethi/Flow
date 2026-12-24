/**
 * Folders view (spec 171): the workspace's folder tree as graph data, built
 * from the same payload as the Links view, plus the force that rings it by
 * depth around the centre. Pure; no DOM.
 */
import type { GraphContractNode } from "../../../../shared/messageTypes";
import type { GraphData, NodeInfo } from "../protocol";

/** Node type of folder and workspace-root nodes (palette category "Folders"). */
export const FOLDER_NODE_TYPE = "folder";

const lastSegment = (p: string): string =>
  p.split(/[\\/]/).filter(Boolean).pop() ?? p;

/** `ws::docs/adr/x.md` -> `docs/adr/x.md` (node ids: graphProjection.ts). */
function relativePath(node: GraphContractNode): string {
  const ws = node.workspacePath;
  const prefix = ws ? `${ws}::` : "";
  const rel =
    prefix && node.nodeId.startsWith(prefix)
      ? node.nodeId.slice(prefix.length)
      : node.nodeId.slice(node.nodeId.lastIndexOf("::") + 2);
  return rel.replace(/\\/g, "/");
}

/**
 * Root per workspace folder, one node per folder on a note's path, each note
 * under the folder holding it; edges are "contains" only. `noteInfo` is the
 * Links view's node info: only its notes (not missing, not assets) are kept,
 * with their tags and flags, so groups and colours still apply.
 */
export function buildFolderGraph(
  nodes: readonly GraphContractNode[],
  noteInfo: GraphData["nodeInfo"],
): GraphData {
  const nodeInfo: GraphData["nodeInfo"] = {};
  const links: GraphData["links"] = [];
  const folder = (id: string, title: string, depth: number): void => {
    if (nodeInfo[id]) return;
    nodeInfo[id] = {
      id,
      type: FOLDER_NODE_TYPE,
      title,
      properties: { depth },
      tags: [],
    };
  };

  for (const node of nodes) {
    const info = noteInfo[node.nodeId];
    if (!info || info.type !== "note" || info.properties.isMissing === true) {
      continue;
    }
    const ws = node.workspacePath ?? "";
    const rootId = `folder:${ws}`;
    folder(rootId, lastSegment(ws) || "Workspace", 0);
    const segments = relativePath(node).split("/").filter(Boolean);
    let parent = rootId;
    for (let i = 0; i < segments.length - 1; i++) {
      const id = `${rootId}::${segments.slice(0, i + 1).join("/")}`;
      if (!nodeInfo[id]) {
        folder(id, segments[i], i + 1);
        links.push({ source: parent, target: id });
      }
      parent = id;
    }
    const placed: NodeInfo = {
      ...info,
      properties: { ...info.properties, depth: segments.length },
    };
    nodeInfo[node.nodeId] = placed;
    links.push({ source: parent, target: node.nodeId });
  }
  return { nodeInfo, links };
}

interface ForceNode {
  id?: string | number;
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
}

export interface DepthForce {
  (alpha: number): void;
  initialize(nodes: ForceNode[]): void;
}

/** Default ring spacing in graph units. */
export const FOLDER_RING_SPACING = 60;

/**
 * A d3-force-style force for 2D and 3D: pulls each node whose `depthOf` is a
 * number towards the sphere of radius `depth * spacing` around the origin.
 * Nodes without a depth (every node in the Links view) are left alone.
 */
export function createDepthForce(
  depthOf: (id: string) => number | undefined,
  spacing = FOLDER_RING_SPACING,
  strength = 0.3,
): DepthForce {
  let nodes: ForceNode[] = [];
  const force = ((alpha: number) => {
    for (const node of nodes) {
      const depth =
        node.id === undefined ? undefined : depthOf(String(node.id));
      if (typeof depth !== "number") continue;
      const x = node.x ?? 0;
      const y = node.y ?? 0;
      const z = node.z ?? 0;
      const r = Math.hypot(x, y, z) || 1e-6;
      const k = ((depth * spacing - r) / r) * alpha * strength;
      node.vx = (node.vx ?? 0) + x * k;
      node.vy = (node.vy ?? 0) + y * k;
      if (node.z !== undefined) node.vz = (node.vz ?? 0) + z * k;
    }
  }) as DepthForce;
  force.initialize = (next) => {
    nodes = next;
  };
  return force;
}

/** The depth force reading `properties.depth` from a canvas's live node info. */
export function folderDepthForce(
  nodeInfo: () => Readonly<Record<string, Pick<NodeInfo, "properties">>>,
): DepthForce {
  return createDepthForce((id) => {
    const depth = nodeInfo()[id]?.properties.depth;
    return typeof depth === "number" ? depth : undefined;
  });
}
