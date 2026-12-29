/**
 * Pure data model for the GPU 2D graph renderer (spec 184): converts a
 * VisibleGraph into mutable d3-force nodes/links with the existing degree
 * sizing and folder-key seeding metadata.
 */
import type { SimulationNodeDatum } from "d3-force";
import type { GraphModelLink, GraphModelNode } from "./types";
import { GraphModelLink as LinkUtil } from "./types";
import type { VisibleGraph } from "./graph-view-model";
import { nodeRadiusForDegree } from "./graph-canvas-3d-utils";
// nodeRadiusForDegree stays shared with the 3D renderer sizing helper.
import { directoryKeyOf, isMissingNode } from "./palette";
import { isMissingLink } from "./colors";
import { nodeTypeSizeScale } from "./graph-node-size";

/** 2D orbs read a little smaller than 3D spheres; scale the legacy radius. */
export const NODE_RADIUS_2D_SCALE = 1.35;
export const TAG_FOLDER_KEY = "tag";
export const ROOT_FOLDER_KEY = "root";

/**
 * Renderer node radius for a degree, Node size setting multiplier and the
 * shared type-size hierarchy (notes larger; tags/other nodes smaller).
 */
export function graph2DNodeRadius(
  degree: number,
  multiplier: number,
  typeScale = 1,
): number {
  return (
    nodeRadiusForDegree(degree) * multiplier * NODE_RADIUS_2D_SCALE * typeScale
  );
}

/** Rendered 2D radius in CSS pixels: stays constant on screen at any zoom. */
export const NODE_SCREEN_RADIUS_SCALE = 2;
export const NODE_SCREEN_RADIUS_MIN = 4.6;

export function graph2DScreenRadius(node: Pick<Graph2DNode, "radius">): number {
  return Math.max(
    NODE_SCREEN_RADIUS_MIN,
    node.radius * NODE_SCREEN_RADIUS_SCALE,
  );
}

/** Folders structure mode carries a numeric depth; Links mode does not. */
export function hasDepthNodes(data: Graph2DData): boolean {
  return data.nodes.some(
    (node) => typeof node.info.properties.depth === "number",
  );
}

export interface Graph2DNode extends SimulationNodeDatum {
  id: string;
  info: GraphModelNode;
  degree: number;
  radius: number;
  /** Real workspace folder key used for deterministic initial seeding. */
  folderKey: string;
  /** Settled home target for the live spring drag layer (spec 221 T012). */
  homeX?: number;
  homeY?: number;
}

export interface Graph2DLink {
  key: string;
  sourceId: string;
  targetId: string;
  source: string | Graph2DNode;
  target: string | Graph2DNode;
  /** Precomputed endpoint refs; d3-force mutates source/target to these. */
  sourceNode: Graph2DNode;
  targetNode: Graph2DNode;
  isTagEdge: boolean;
  isMissing: boolean;
}

export interface Graph2DData {
  nodes: Graph2DNode[];
  links: Graph2DLink[];
  byId: Map<string, Graph2DNode>;
  /** Precomputed undirected incidence index keyed by node id. */
  adjacency: Map<string, Graph2DLink[]>;
  /** Precomputed link lookup keyed by `${sourceId}->${targetId}`. */
  linksByKey: Map<string, Graph2DLink>;
}

export interface NodePositionCacheEntry {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  fx?: number | null;
  fy?: number | null;
  homeX?: number;
  homeY?: number;
}

export interface BuildGraph2DDataOptions {
  nodeSizeMultiplier: number;
  positions?: ReadonlyMap<string, NodePositionCacheEntry>;
}

function folderKeyOf(node: GraphModelNode): string {
  if (node.type === "tag") return TAG_FOLDER_KEY;
  if (isMissingNode(node)) return "";
  return directoryKeyOf(node.id);
}

/**
 * Builds renderer nodes/links from the visible graph. Existing positions from
 * `positions` are copied onto matching ids so filter changes do not reset the
 * layout for nodes that remain visible.
 */
export function buildGraph2DData(
  visibleGraph: VisibleGraph,
  options: BuildGraph2DDataOptions,
): Graph2DData {
  const nodes: Graph2DNode[] = [];
  const byId = new Map<string, Graph2DNode>();
  for (const item of visibleGraph.nodes) {
    const info = visibleGraph.nodeInfo[item.id];
    if (!info) continue;
    const degree = info.neighbors?.length ?? 0;
    const node: Graph2DNode = {
      id: item.id,
      info,
      degree,
      radius: graph2DNodeRadius(
        degree,
        options.nodeSizeMultiplier,
        nodeTypeSizeScale(info),
      ),
      folderKey: folderKeyOf(info),
    };
    const cached = options.positions?.get(item.id);
    if (cached) {
      node.x = cached.x;
      node.y = cached.y;
      node.vx = cached.vx;
      node.vy = cached.vy;
      node.fx = cached.fx;
      node.fy = cached.fy;
      if (Number.isFinite(cached.homeX) && Number.isFinite(cached.homeY)) {
        node.homeX = cached.homeX;
        node.homeY = cached.homeY;
      }
    }
    nodes.push(node);
    byId.set(item.id, node);
  }

  const links: Graph2DLink[] = [];
  const linksByKey = new Map<string, Graph2DLink>();
  const adjacency = new Map<string, Graph2DLink[]>();
  for (const node of nodes) adjacency.set(node.id, []);
  for (const link of visibleGraph.links) {
    const sourceId = LinkUtil.getNodeId(link.source);
    const targetId = LinkUtil.getNodeId(link.target);
    const sourceNode = byId.get(sourceId);
    const targetNode = byId.get(targetId);
    if (!sourceNode || !targetNode) continue;
    const next: Graph2DLink = {
      key: `${sourceId}->${targetId}`,
      sourceId,
      targetId,
      source: sourceId,
      target: targetId,
      sourceNode,
      targetNode,
      isTagEdge:
        sourceNode.info.type === "tag" || targetNode.info.type === "tag",
      isMissing: isMissingLink(
        link as Pick<GraphModelLink, "isResolved">,
        targetNode.info,
      ),
    };
    links.push(next);
    linksByKey.set(next.key, next);
    adjacency.get(sourceId)?.push(next);
    if (targetId !== sourceId) adjacency.get(targetId)?.push(next);
  }

  // Missing notes have no path of their own: seed beside a linked source.
  for (const node of nodes) {
    if (node.folderKey) continue;
    let anchor = ROOT_FOLDER_KEY;
    for (const link of links) {
      if (link.sourceId !== node.id && link.targetId !== node.id) continue;
      const otherId = link.sourceId === node.id ? link.targetId : link.sourceId;
      const other = byId.get(otherId);
      if (
        other &&
        other.folderKey &&
        other.folderKey !== TAG_FOLDER_KEY &&
        other.folderKey !== ""
      ) {
        anchor = other.folderKey;
        break;
      }
    }
    node.folderKey = anchor;
  }

  return { nodes, links, byId, adjacency, linksByKey };
}
