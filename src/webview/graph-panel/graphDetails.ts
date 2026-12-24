/**
 * Pure node, link and issue models for the graph detail card and issues tray.
 */
import type {
  GraphContractPayload,
  GraphMissingOccurrence,
} from "../../shared/payloads/graphPayloads";
import {
  creatableNoteTarget,
  nodeFolder,
  nodeRelativePath,
  resolveNodeType,
} from "./graphWebviewHelpers";

export interface GraphLinkDetail {
  id: string;
  direction: "outbound" | "inbound";
  otherNodeId: string;
  otherTitle: string;
  sourcePath: string;
  sourceTitle: string;
  otherNodeExists: boolean;
  lineNumber?: number;
  context?: string;
  linkType?: "wikilink" | "markdown";
  isResolved: boolean;
}

export interface GraphNodeDetails {
  nodeId: string;
  title: string;
  label: string;
  folder: string;
  relativePath: string;
  workspacePath: string;
  tags: string[];
  properties: Array<{ key: string; value: string }>;
  outbound: GraphLinkDetail[];
  inbound: GraphLinkDetail[];
  occurrences: GraphMissingOccurrence[];
  isMissing: boolean;
  isPlaceholder: boolean;
  creatableTarget: string | null;
  uri?: string;
}

export function graphNodeDetails(
  payload: GraphContractPayload | null,
  nodeId: string | null,
): GraphNodeDetails | null {
  if (!payload || !nodeId) return null;
  const nodes = payload.graph.nodes;
  const node = nodes.find((n) => n.nodeId === nodeId);
  if (!node) return null;
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const isMissing = node.isMissing === true;
  const relativePath = isMissing
    ? ""
    : (node.relativePath ?? nodeRelativePath(node));
  const folder = isMissing ? "" : nodeFolder(node);
  const linkDetail = (
    direction: "outbound" | "inbound",
    edge: GraphContractPayload["graph"]["edges"][number],
  ): GraphLinkDetail => {
    const source = byId.get(edge.sourceNodeId);
    const otherId =
      direction === "outbound" ? edge.targetNodeId : edge.sourceNodeId;
    const other = byId.get(otherId);
    return {
      id: edge.edgeId,
      direction,
      otherNodeId: otherId,
      otherTitle: other?.title ?? (otherId.split("::").pop() || otherId),
      sourcePath: source
        ? (source.relativePath ?? nodeRelativePath(source))
        : "",
      sourceTitle: source?.title ?? "",
      otherNodeExists: !!other,
      ...(edge.lineNumber !== undefined ? { lineNumber: edge.lineNumber } : {}),
      ...(edge.context ? { context: edge.context } : {}),
      ...(edge.linkType ? { linkType: edge.linkType } : {}),
      isResolved: edge.isResolved,
    };
  };
  const outbound = payload.graph.edges
    .filter((edge) => edge.sourceNodeId === nodeId)
    .map((edge) => linkDetail("outbound", edge));
  const inbound = payload.graph.edges
    .filter((edge) => edge.targetNodeId === nodeId)
    .map((edge) => linkDetail("inbound", edge));
  return {
    nodeId: node.nodeId,
    title: node.title,
    label: isMissing ? `${node.title} (missing)` : node.title,
    folder,
    relativePath,
    workspacePath: node.workspacePath ?? "",
    tags: (node.tags ?? []).map((t) => t.label),
    properties: Object.entries(node.properties ?? {})
      .map(([key, value]) => ({ key, value }))
      .sort((a, b) => a.key.localeCompare(b.key)),
    outbound,
    inbound,
    occurrences: node.occurrences ?? [],
    isMissing,
    isPlaceholder: node.isPlaceholder === true,
    creatableTarget: isMissing ? creatableNoteTarget(node.title) : null,
    ...(node.uri ? { uri: node.uri } : {}),
  };
}

type GraphIssueKind = "broken" | "placeholder" | "orphan";

export interface GraphIssue {
  id: string;
  kind: GraphIssueKind;
  nodeId: string;
  targetTitle: string;
  sourcePath: string;
  workspacePath: string;
  lineNumber: number;
  context?: string;
  rawTarget?: string;
  canCreate: boolean;
}

export function graphIssues(
  payload: GraphContractPayload | null,
): GraphIssue[] {
  if (!payload) return [];
  const issues: GraphIssue[] = [];
  const degrees = new Map<string, number>();
  for (const edge of payload.graph.edges) {
    degrees.set(edge.sourceNodeId, (degrees.get(edge.sourceNodeId) ?? 0) + 1);
    degrees.set(edge.targetNodeId, (degrees.get(edge.targetNodeId) ?? 0) + 1);
  }
  for (const node of payload.graph.nodes) {
    if (node.isMissing) {
      const kind: GraphIssueKind = node.isPlaceholder
        ? "placeholder"
        : "broken";
      const canCreate = creatableNoteTarget(node.title) !== null;
      for (const o of node.occurrences ?? []) {
        issues.push({
          id: `${kind}:${node.nodeId}:${o.sourcePath}:${o.lineNumber}:${o.rawTarget}`,
          kind,
          nodeId: node.nodeId,
          targetTitle: node.title,
          sourcePath: o.sourcePath,
          workspacePath: node.workspacePath ?? node.nodeId.split("::")[0] ?? "",
          lineNumber: Math.max(1, o.lineNumber),
          ...(o.context ? { context: o.context } : {}),
          ...(o.rawTarget ? { rawTarget: o.rawTarget } : {}),
          canCreate,
        });
      }
      continue;
    }
    if (
      resolveNodeType(node) === "note" &&
      (degrees.get(node.nodeId) ?? 0) === 0
    ) {
      issues.push({
        id: `orphan:${node.nodeId}`,
        kind: "orphan",
        nodeId: node.nodeId,
        targetTitle: node.title,
        sourcePath: node.relativePath ?? nodeRelativePath(node),
        workspacePath: node.workspacePath ?? node.nodeId.split("::")[0] ?? "",
        lineNumber: 1,
        canCreate: false,
      });
    }
  }
  const order: Record<GraphIssueKind, number> = {
    broken: 0,
    placeholder: 1,
    orphan: 2,
  };
  return issues.sort(
    (a, b) =>
      order[a.kind] - order[b.kind] ||
      a.sourcePath.localeCompare(b.sourcePath) ||
      a.lineNumber - b.lineNumber,
  );
}
