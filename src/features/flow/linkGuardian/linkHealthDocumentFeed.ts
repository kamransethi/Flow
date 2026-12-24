/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * linkHealthDocumentFeed — sends each open Flow editor the link problems of
 * its own document (spec 125, ADR 0017), so Properties → Issues → "Broken
 * links in this note" reads the same LinkHealthStore as the Link health
 * view, the Problems panel and the quick fixes. Sent after every store
 * change and whenever an editor webview completes its READY handshake.
 */

import * as path from "path";
import * as vscode from "vscode";
import { ignoreMatchFor } from "./linkIgnore";
import {
  listReadyWebviews,
  onDidWebviewReady,
  type ReadyWebview,
} from "../../../core/activeWebview";
import { logWarn } from "../../../core/logger";
import { postToWebview } from "../../../editor/messageRouter";
import { MessageType } from "../../../shared/messageTypes";
import type { LinkHealthDocumentReportPayload } from "../../../shared/payloads/linkHealthPayloads";
import {
  issueSourcePath,
  type LinkIssue,
} from "../../../core/graph/linkHealthModel";
import { samePath, type LinkHealthStore } from "./linkHealthStore";

/** Where the feed finds and reaches the open editors (injected for tests). */
export interface LinkHealthDocumentFeedDeps {
  listWebviews(): ReadyWebview[];
  onWebviewReady(listener: (entry: ReadyWebview) => void): vscode.Disposable;
  post(
    webview: vscode.Webview,
    payload: LinkHealthDocumentReportPayload,
  ): Thenable<boolean>;
  /** The ignore-list rule matching the document at `fsPath`, if any (spec 155). */
  ignoreFor?(fsPath: string): { pattern: string } | undefined;
}

/** Matches the document's workspace-relative path against the ignore list. */
function defaultIgnoreFor(fsPath: string): { pattern: string } | undefined {
  const folder = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(fsPath));
  if (!folder) return undefined;
  const rel = path
    .relative(folder.uri.fsPath, fsPath)
    .split(path.sep)
    .join("/");
  const match = ignoreMatchFor(rel);
  return match.ignored ? { pattern: match.pattern ?? "" } : undefined;
}

const defaultDeps: LinkHealthDocumentFeedDeps = {
  listWebviews: listReadyWebviews,
  onWebviewReady: onDidWebviewReady,
  post: (webview, payload) =>
    postToWebview(webview, MessageType.LINK_HEALTH_DOCUMENT_REPORT, payload),
  ignoreFor: defaultIgnoreFor,
};

/** The issues whose source is `fsPath`, as the Broken links section expects them. */
export function documentReportFor(
  issues: readonly LinkIssue[],
  fsPath: string,
  ignored?: { pattern: string },
): LinkHealthDocumentReportPayload {
  const report: LinkHealthDocumentReportPayload = {
    entries: [],
    ambiguous: [],
    ...(ignored ? { ignored } : {}),
  };
  for (const issue of issues) {
    if (!samePath(issueSourcePath(issue), fsPath)) continue;
    if (issue.kind === "ambiguous") {
      report.ambiguous.push({
        sourcePath: issue.file,
        rawTarget: issue.target,
        lineNumber: issue.line,
        candidates: issue.candidates,
      });
    } else if (issue.reason !== "ambiguous-wikilink") {
      report.entries.push({
        sourcePath: issue.file,
        rawTarget: issue.target,
        lineNumber: issue.line,
        context: issue.text,
        linkType: issue.linkType,
        reason: issue.reason,
      });
    }
  }
  return report;
}

/** Wires the store to every open Flow editor; dispose to stop. */
export function registerLinkHealthDocumentFeed(
  store: LinkHealthStore,
  deps: LinkHealthDocumentFeedDeps = defaultDeps,
): vscode.Disposable {
  // What each webview last received, so a no-op refresh does not redraw it.
  const lastSent = new WeakMap<vscode.Webview, string>();

  const send = ({ uri, webview }: ReadyWebview, force: boolean): void => {
    const payload = documentReportFor(
      store.allIssues,
      uri.fsPath,
      deps.ignoreFor?.(uri.fsPath),
    );
    const key = JSON.stringify(payload);
    if (!force && lastSent.get(webview) === key) return;
    lastSent.set(webview, key);
    try {
      Promise.resolve(deps.post(webview, payload)).catch((err: unknown) => {
        lastSent.delete(webview);
        logWarn(
          "linkHealth",
          `Could not send link problems to ${uri.fsPath}: ${String(err)}`,
        );
      });
    } catch (err) {
      lastSent.delete(webview);
      logWarn(
        "linkHealth",
        `Could not send link problems to ${uri.fsPath}: ${String(err)}`,
      );
    }
  };

  const subscriptions = [
    store.onDidChange(() => {
      for (const entry of deps.listWebviews()) send(entry, false);
    }),
    deps.onWebviewReady((entry) => send(entry, true)),
  ];
  // Editors that were ready before the feed started.
  for (const entry of deps.listWebviews()) send(entry, false);
  return {
    dispose: () => {
      for (const s of subscriptions) s.dispose();
    },
  };
}
