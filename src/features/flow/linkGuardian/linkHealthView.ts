/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * linkHealthView — registers the Link health commands, the Problems-panel
 * diagnostics and the Markdown quick fixes, all fed by one LinkHealthStore so
 * they always agree. The list itself lives in Flow Home (spec 160).
 */

import * as fs from "fs";
import * as vscode from "vscode";
import { createFlowHomeState } from "../../../services/flowHomeState";
import { getExtensionConfig } from "../../../config/extensionConfig";
import {
  getActiveWebviewPanel,
  getReadyWebview,
} from "../../../core/activeWebview";
import { postToWebview } from "../../../editor/messageRouter";
import { MessageType } from "../../../shared/messageTypes";
import { showSuccessWithActions } from "../../notifications";
import { LinkHealthStore, type LinkHealthDeps } from "./linkHealthStore";
import type { LinkIssue } from "../../../core/graph/linkHealthModel";
import { fixLinkIssue, openLinkIssue } from "./linkHealthFix";
import { LINK_HEALTH_COMMANDS } from "./linkHealthCommands";
import {
  LINK_DIAGNOSTIC_SOURCE,
  LinkHealthCodeActionProvider,
  syncLinkDiagnostics,
} from "./linkHealthDiagnostics";

export { LINK_HEALTH_COMMANDS };

const FLOW_EDITOR_VIEW_TYPE = "flow.editor";
const REFRESH_DEBOUNCE_MS = 300;

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** A command argument: the issue itself. */
function issueFromArg(arg: unknown): LinkIssue | undefined {
  if (!arg || typeof arg !== "object") return undefined;
  if ("workspacePath" in arg && "file" in arg && "line" in arg) {
    return arg as LinkIssue;
  }
  return undefined;
}

/** The webview of the active Flow editor, if one is active. */
export function getActiveFlowWebview(): vscode.Webview | undefined {
  const panel = getActiveWebviewPanel();
  if (panel) return panel.webview;
  const input = vscode.window.tabGroups?.activeTabGroup?.activeTab?.input;
  if (
    input instanceof vscode.TabInputCustom &&
    input.viewType === FLOW_EDITOR_VIEW_TYPE
  ) {
    return getReadyWebview(input.uri);
  }
  return undefined;
}

function focusLinkHealthView(): Thenable<unknown> {
  return getExtensionConfig().homeEnabled
    ? vscode.commands.executeCommand("flow.home.open", "workspace")
    : vscode.commands.executeCommand("workbench.actions.view.problems");
}

export interface LinkHealthRegistration {
  store: LinkHealthStore;
  diagnostics: vscode.DiagnosticCollection;
}

let registration: { store: LinkHealthStore; deps: LinkHealthDeps } | undefined;

/** The store and deps `registerLinkHealth` created; Flow Home reads Link Health through them (spec 160). */
export function getLinkHealthRegistration():
  { store: LinkHealthStore; deps: LinkHealthDeps } | undefined {
  return registration;
}

/** Registers the view, commands, diagnostics and quick fixes. */
export function registerLinkHealth(
  context: vscode.ExtensionContext,
  deps: LinkHealthDeps,
): LinkHealthRegistration {
  const store = new LinkHealthStore(deps);
  registration = { store, deps };

  // Remember the Needs attention scope per workspace (spec 162). Both the Home
  // picker and the Explorer folder menu go through `store.setScope`, so one
  // listener persists either. A folder that no longer exists is dropped.
  const homeState = createFlowHomeState(context);
  const folders = (vscode.workspace.workspaceFolders ?? []).map(
    (f) => f.uri.fsPath,
  );
  const remembered = homeState.linkScope(folders);
  if (remembered && fs.existsSync(remembered)) {
    store.setScope(remembered);
  } else if (remembered) {
    void homeState.setLinkScope(undefined);
  }
  const persistScope = store.onDidChange(() => {
    if (store.scope !== homeState.linkScope(folders)) {
      void homeState.setLinkScope(store.scope);
    }
  });
  context.subscriptions.push(persistScope);

  const diagnostics = vscode.languages.createDiagnosticCollection(
    LINK_DIAGNOSTIC_SOURCE,
  );

  let timer: ReturnType<typeof setTimeout> | undefined;
  const scheduleRefresh = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      store.refresh();
    }, REFRESH_DEBOUNCE_MS);
  };

  const openFlowTab = async (runAudit: boolean): Promise<boolean> => {
    const webview = getActiveFlowWebview();
    if (!webview) return false;
    await postToWebview(webview, MessageType.OPEN_PROPERTIES_TAB, {
      tab: "issues",
      ...(runAudit ? { runAudit: true } : {}),
    });
    return true;
  };

  context.subscriptions.push(
    store,
    diagnostics,
    { dispose: () => timer && clearTimeout(timer) },
    store.onDidChange(() => {
      syncLinkDiagnostics(diagnostics, store.allIssues, deps.readFile);
    }),
    deps.onIndexChange(scheduleRefresh),
    vscode.languages.registerCodeActionsProvider(
      { language: "markdown" },
      new LinkHealthCodeActionProvider(store, deps),
      { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] },
    ),
    vscode.commands.registerCommand(LINK_HEALTH_COMMANDS.rescan, () => {
      store.refresh();
      const issues = store.visibleIssues;
      vscode.window.setStatusBarMessage(
        issues.length === 0
          ? "$(check) No broken links found"
          : `$(warning) ${plural(issues.length, "link problem")} found`,
        3000,
      );
    }),
    vscode.commands.registerCommand(
      LINK_HEALTH_COMMANDS.openLink,
      async (arg: unknown) => {
        const issue = issueFromArg(arg);
        if (issue) await openLinkIssue(issue);
      },
    ),
    vscode.commands.registerCommand(
      LINK_HEALTH_COMMANDS.fixLink,
      async (arg: unknown) => {
        const issue = issueFromArg(arg);
        if (issue) await fixLinkIssue(issue, deps, store);
      },
    ),
    vscode.commands.registerCommand(
      LINK_HEALTH_COMMANDS.showAllBrokenLinks,
      async (resource?: unknown) => {
        // From the Explorer folder menu the folder URI scopes the view
        // (P-12); from anywhere else, show the whole workspace.
        store.setScope(isUriLike(resource) ? resource.fsPath : undefined);
        store.refresh();
        await focusLinkHealthView();
      },
    ),
    vscode.commands.registerCommand(
      LINK_HEALTH_COMMANDS.showIssues,
      async () => {
        if (!(await openFlowTab(false))) await focusLinkHealthView();
      },
    ),
    vscode.commands.registerCommand(
      LINK_HEALTH_COMMANDS.auditStart,
      async () => {
        if (!(await openFlowTab(true))) {
          void showSuccessWithActions(
            "Open a Markdown file in Flow to check it.",
          );
        }
      },
    ),
  );

  store.refresh();
  return { store, diagnostics };
}

function isUriLike(value: unknown): value is vscode.Uri {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as { fsPath?: unknown }).fsPath === "string" &&
    typeof (value as { scheme?: unknown }).scheme === "string"
  );
}
