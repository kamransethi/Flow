import type { GraphData } from "../protocol";
import {
  GraphModelLink,
  type GraphModel,
  type GraphModelNode,
  type GraphStates,
  type NodeState,
  type LinkState,
} from "./types";

export function createGraphModel(graph: GraphData): GraphModel {
  const model: GraphModel = { nodeInfo: {}, links: [] };

  // Copy nodes with initialized neighbors/links
  for (const node of Object.values(graph.nodeInfo)) {
    model.nodeInfo[node.id] = { ...node, neighbors: [], links: [] };
  }

  // Copy links
  model.links = graph.links.map((l) => ({ ...l }));

  // Process tags: create tag nodes and hierarchy links
  for (const node of Object.values(model.nodeInfo)) {
    if (!node.tags?.length) continue;
    for (const tag of node.tags) {
      const subtags = tag.label.split("/");
      for (let i = 0; i < subtags.length; i++) {
        const label = subtags.slice(0, i + 1).join("/");
        if (!model.nodeInfo[label]) {
          model.nodeInfo[label] = {
            id: label,
            title: "#" + label,
            type: "tag",
            properties: {},
            tags: [],
            neighbors: [],
            links: [],
          };
        }
        if (i > 0) {
          const parent = subtags.slice(0, i).join("/");
          model.links.push({ source: parent, target: label });
        }
      }
      model.links.push({ source: tag.label, target: node.id });
    }
  }

  // Deduplicate links
  const seen = new Set<string>();
  model.links = model.links.filter((link) => {
    const key = GraphModelLink.getKey(link);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Build neighbor relationships. A neighbour is listed once even when two
  // notes link both ways, so `neighbors.length` is the node's degree.
  const neighborSets = new Map<string, Set<string>>();
  const addNeighbor = (node: GraphModelNode, other: string): void => {
    let seenNeighbors = neighborSets.get(node.id);
    if (!seenNeighbors) {
      seenNeighbors = new Set();
      neighborSets.set(node.id, seenNeighbors);
    }
    if (seenNeighbors.has(other)) return;
    seenNeighbors.add(other);
    node.neighbors.push(other);
  };
  for (const link of model.links) {
    const a = model.nodeInfo[GraphModelLink.getNodeId(link.source)];
    const b = model.nodeInfo[GraphModelLink.getNodeId(link.target)];
    if (a && b) {
      addNeighbor(a, b.id);
      addNeighbor(b, a.id);
      a.links.push(link);
      b.links.push(link);
    }
  }

  return model;
}

export function getNeighbors(
  nodeId: string,
  depth: number,
  nodeInfo: Record<string, GraphModelNode>,
): Set<string> {
  const neighbors = new Set([nodeId]);
  for (let i = 0; i < depth; i++) {
    const newNeighbors = new Set<string>();
    for (const id of neighbors) {
      const node = nodeInfo[id];
      if (node) {
        for (const n of node.neighbors) newNeighbors.add(n);
      } else {
        console.debug(
          `getNeighbors: node '${id}' not found in nodeInfo, skipping.`,
        );
      }
    }
    for (const n of newNeighbors) neighbors.add(n);
  }
  return neighbors;
}

export function computeFocusSets(
  selectedNodes: Set<string>,
  hoverNode: string | null,
  neighborDepth: number,
  nodeInfo: Record<string, GraphModelNode>,
  links: GraphModelLink[],
): { focusNodes: Set<string>; focusLinks: Set<GraphModelLink> } {
  const focusNodes = new Set<string>();
  const focusLinks = new Set<GraphModelLink>();

  const originNodes = [...selectedNodes, hoverNode].filter(Boolean) as string[];

  for (const nodeId of originNodes) {
    const neighbors = getNeighbors(nodeId, neighborDepth, nodeInfo);
    for (const n of neighbors) focusNodes.add(n);
  }

  const originSet = new Set(originNodes);
  for (const link of links) {
    const src = GraphModelLink.getNodeId(link.source);
    const tgt = GraphModelLink.getNodeId(link.target);
    if (originSet.has(src) || originSet.has(tgt)) {
      focusLinks.add(link);
    }
  }

  return { focusNodes, focusLinks };
}

export function getNodeState(
  nodeId: string,
  selectedNodes: Set<string>,
  hoverNode: string | null,
  focusNodes: Set<string>,
): "regular" | "highlighted" | "lessened" {
  if (selectedNodes.has(nodeId) || hoverNode === nodeId) return "highlighted";
  if (focusNodes.size === 0 || focusNodes.has(nodeId)) return "regular";
  return "lessened";
}

/**
 * Link keys of a focus-link set, built once per set. `computeFocusSets`
 * returns a fresh Set on every focus change, so keying the cache on that Set
 * rebuilds it exactly once per change (spec 143: no per-link scan).
 */
const focusLinkKeys = new WeakMap<Set<GraphModelLink>, Set<string>>();

function keysOf(focusLinks: Set<GraphModelLink>): Set<string> {
  let keys = focusLinkKeys.get(focusLinks);
  if (!keys || keys.size !== focusLinks.size) {
    keys = new Set<string>();
    for (const fl of focusLinks) keys.add(GraphModelLink.getKey(fl));
    focusLinkKeys.set(focusLinks, keys);
  }
  return keys;
}

export function getLinkState(
  link: GraphModelLink,
  focusNodes: Set<string>,
  focusLinks: Set<GraphModelLink>,
): "regular" | "highlighted" | "lessened" {
  if (focusNodes.size === 0) return "regular";
  return keysOf(focusLinks).has(GraphModelLink.getKey(link))
    ? "highlighted"
    : "lessened";
}

export function getFocusSubset(
  graphModel: GraphModel,
  focusNodeId: string,
  focusDepth: number,
): Set<string> {
  return getNeighbors(focusNodeId, focusDepth, graphModel.nodeInfo);
}

export function computeGraphStates(
  graphModel: GraphModel,
  selectedNodes: Set<string>,
  hoverNode: string | null,
  neighborDepth: number,
): GraphStates {
  const { focusNodes, focusLinks } = computeFocusSets(
    selectedNodes,
    hoverNode,
    neighborDepth,
    graphModel.nodeInfo,
    graphModel.links,
  );

  const nodeStates = new Map<string, NodeState>();
  for (const id of Object.keys(graphModel.nodeInfo)) {
    nodeStates.set(id, getNodeState(id, selectedNodes, hoverNode, focusNodes));
  }

  const highlightedLinks = new Set(
    [...focusLinks].map((link) => GraphModelLink.getKey(link)),
  );
  const linkStates = new Map<string, LinkState>();
  for (const link of graphModel.links) {
    const key = GraphModelLink.getKey(link);
    if (focusNodes.size === 0) {
      linkStates.set(key, "regular");
    } else {
      linkStates.set(
        key,
        highlightedLinks.has(key) ? "highlighted" : "lessened",
      );
    }
  }

  return { nodeStates, linkStates };
}

/**
 * "Find node" filter: while a search is active, every node that doesn't
 * match is dimmed (unless it is selected/hovered), and so is every link
 * that doesn't join two matches. `null` means no search is active.
 */
export function applySearchDimming(
  states: GraphStates,
  matchIds: ReadonlySet<string> | null,
): GraphStates {
  if (!matchIds) return states;
  const nodeStates = new Map<string, NodeState>();
  for (const [id, state] of states.nodeStates) {
    nodeStates.set(
      id,
      state === "highlighted" || matchIds.has(id) ? state : "lessened",
    );
  }
  const linkStates = new Map<string, LinkState>();
  for (const [key, state] of states.linkStates) {
    const [src, tgt] = key.split("->");
    linkStates.set(
      key,
      state === "highlighted" || (matchIds.has(src) && matchIds.has(tgt))
        ? state
        : "lessened",
    );
  }
  return { nodeStates, linkStates };
}
