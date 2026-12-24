/**
 * Inspector local graph (spec 143): replies with the workspace link graph of
 * the open document, built by the same projection as the graph panel so the
 * Inspector shows the same nodes (missing notes included). The webview picks
 * the 1 or 2 hop subset.
 */

import * as path from "path";
import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import type { LocalGraphResultPayload } from "../../shared/messageTypes";
import type { HandlerContext, MessageRouter } from "../messageRouter";
import type { HostPlugin } from "../hostPlugin";
import { getWikilinkDatabase } from "../../features/flow/index";
import { buildScopedGraphPayload } from "../../features/flow/graphProjection";
import { logWarn } from "../../core/logger";

const EMPTY: LocalGraphResultPayload = {
  currentNodeId: null,
  nodes: [],
  edges: [],
};

export function buildLocalGraphResult(
  workspacePath: string,
  documentFsPath: string,
): LocalGraphResultPayload {
  const db = getWikilinkDatabase(workspacePath);
  if (!db) return EMPTY;
  const { graph } = buildScopedGraphPayload(
    [{ workspacePath, db }],
    [workspacePath],
    "user_requested",
  );
  const relPath = path
    .relative(workspacePath, documentFsPath)
    .split(path.sep)
    .join("/");
  const currentNodeId = `${workspacePath}::${relPath}`;
  return {
    currentNodeId: graph.nodes.some((n) => n.nodeId === currentNodeId)
      ? currentNodeId
      : null,
    nodes: graph.nodes.map((n) => ({
      nodeId: n.nodeId,
      title: n.title,
      kind: n.kind,
      ...(n.isMissing ? { isMissing: true } : {}),
      ...(n.uri ? { uri: n.uri } : {}),
      ...(n.workspacePath ? { workspacePath: n.workspacePath } : {}),
    })),
    edges: graph.edges.map((e) => ({
      source: e.sourceNodeId,
      target: e.targetNodeId,
      isResolved: e.isResolved,
    })),
  };
}

export function handleLocalGraphRequest(
  _message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): void {
  const { document, webview } = ctx;
  let result = EMPTY;
  try {
    const workspacePath = vscode.workspace.getWorkspaceFolder(document.uri)?.uri
      .fsPath;
    if (workspacePath) {
      result = buildLocalGraphResult(workspacePath, document.uri.fsPath);
    }
  } catch (error) {
    logWarn(
      "LocalGraph",
      `Local graph unavailable: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  void webview.postMessage({ type: MessageType.LOCAL_GRAPH_RESULT, ...result });
}

export function registerLocalGraphHandlers(router: MessageRouter): void {
  router.register(MessageType.LOCAL_GRAPH_REQUEST, handleLocalGraphRequest);
}

export const plugin: HostPlugin = {
  register(router) {
    registerLocalGraphHandlers(router);
  },
};
