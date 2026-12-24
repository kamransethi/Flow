/**
 * Flow Home persisted state (spec 160): recent notes and the selected tab per
 * workspace (`workspaceState`), the Get started flags per user (`globalState`).
 * Not user-facing settings, so they live in Mementos (ABSTRACTIONS.md
 * persistence decision tree). Everything read back is sanitised.
 */

import type * as vscode from "vscode";
import {
  sanitizeGetStarted,
  sanitizeHomeTab,
  sanitizeLinkScope,
  sanitizeRecentNotes,
  touchRecent,
  type HomeGetStartedState,
} from "../shared/flowHomeState";
import type { HomeTab } from "../shared/payloads/homePayloads";

export const HOME_RECENT_KEY = "flowHome.recent";
export const HOME_TAB_KEY = "flowHome.tab";
export const HOME_LINK_SCOPE_KEY = "flowHome.linkScope";
export const HOME_GET_STARTED_KEY = "flowHome.getStarted";

export interface FlowHomeState {
  recent(workspacePath: string): string[];
  touch(workspacePath: string, rel: string): Promise<void>;
  tab(): HomeTab;
  setTab(tab: HomeTab): Promise<void>;
  /** Needs attention scope; dropped when outside the workspace folders. */
  linkScope(workspaceFolders: readonly string[]): string | undefined;
  setLinkScope(scope: string | undefined): Promise<void>;
  getStarted(): HomeGetStartedState;
  setDismissed(dismissed: boolean): Promise<void>;
  markWalkthroughOpened(): Promise<void>;
  /** Re-shows the checklist ("Get started" menu item). */
  showGetStarted(): Promise<void>;
}

function recentByWorkspace(
  context: vscode.ExtensionContext,
): Record<string, unknown> {
  const raw = context.workspaceState.get<unknown>(HOME_RECENT_KEY);
  return typeof raw === "object" && raw !== null && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

export function createFlowHomeState(
  context: vscode.ExtensionContext,
): FlowHomeState {
  const getStarted = (): HomeGetStartedState =>
    sanitizeGetStarted(context.globalState.get<unknown>(HOME_GET_STARTED_KEY));
  const putGetStarted = (next: HomeGetStartedState): Thenable<void> =>
    context.globalState.update(HOME_GET_STARTED_KEY, next);

  return {
    recent: (workspacePath) =>
      sanitizeRecentNotes(recentByWorkspace(context)[workspacePath]),
    async touch(workspacePath, rel) {
      const all = recentByWorkspace(context);
      const current = sanitizeRecentNotes(all[workspacePath]);
      const next = touchRecent(current, rel);
      if (
        next.length === current.length &&
        next.every((x, i) => x === current[i])
      ) {
        return;
      }
      await context.workspaceState.update(HOME_RECENT_KEY, {
        ...all,
        [workspacePath]: next,
      });
    },
    tab: () =>
      sanitizeHomeTab(context.workspaceState.get<unknown>(HOME_TAB_KEY)),
    async setTab(tab) {
      await context.workspaceState.update(HOME_TAB_KEY, sanitizeHomeTab(tab));
    },
    linkScope: (workspaceFolders) =>
      sanitizeLinkScope(
        context.workspaceState.get<unknown>(HOME_LINK_SCOPE_KEY),
        workspaceFolders,
      ),
    async setLinkScope(scope) {
      await context.workspaceState.update(HOME_LINK_SCOPE_KEY, scope);
    },
    getStarted,
    async setDismissed(dismissed) {
      await putGetStarted({ ...getStarted(), dismissed });
    },
    async markWalkthroughOpened() {
      await putGetStarted({ ...getStarted(), walkthroughOpened: true });
    },
    async showGetStarted() {
      await putGetStarted({ ...getStarted(), dismissed: false });
    },
  };
}
