/** Pure issue model for the graph issues tray. */
import type { GraphContractPayload } from "../../shared/payloads/graphPayloads";
import {
  creatableNoteTarget,
  nodeRelativePath,
  resolveNodeType,
} from "./graphWebviewHelpers";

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
