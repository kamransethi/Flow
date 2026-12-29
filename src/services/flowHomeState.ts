/**
 * Flow Home persisted state (spec 160): recent notes and the selected tab per
 * workspace (`workspaceState`), the Get started flags per user (`globalState`).
 * Not user-facing settings, so they live in Mementos (ABSTRACTIONS.md
 * persistence decision tree). Everything read back is sanitised.
 */

import type * as vscode from "vscode";
import {
  migrateLegacyTab,
  sanitizeGetStarted,
  sanitizeHomeSection,
  sanitizeLinkScope,
  sanitizeRecentNotes,
  touchRecent,
  type HomeGetStartedState,
} from "../shared/flowHomeState";
import type { HomeSectionId } from "../shared/payloads/homePayloads";

export const HOME_RECENT_KEY = "flowHome.recent";
/** Retired pre-one-panel tab key; read once by `migrateLegacyTab`. */
export const HOME_LEGACY_TAB_KEY = "flowHome.tab";
export const HOME_SECTION_KEY = "flowHome.section";
export const HOME_LINK_SCOPE_KEY = "flowHome.linkScope";
export const HOME_GET_STARTED_KEY = "flowHome.getStarted";

export interface FlowHomeState {
  recent(workspacePath: string): string[];
  touch(workspacePath: string, rel: string): Promise<void>;
  section(): HomeSectionId;
  setSection(section: HomeSectionId): Promise<void>;
  /** Moves a remembered old tab to the new key and clears it. */
  migrateLegacyTab(): Promise<void>;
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

function isValidSection(raw: unknown): boolean {
  return (
    raw === "share" ||
    raw === "attention" ||
    raw === "get-started" ||
    raw === "continue" ||
    raw === "note" ||
    raw === "create" ||
    raw === "health"
  );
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
    section() {
      const current = context.workspaceState.get<unknown>(HOME_SECTION_KEY);
      if (isValidSection(current)) return sanitizeHomeSection(current);
      return (
        migrateLegacyTab(
          context.workspaceState.get<unknown>(HOME_LEGACY_TAB_KEY),
        ) ?? "share"
      );
    },
    async setSection(section) {
      await context.workspaceState.update(
        HOME_SECTION_KEY,
        sanitizeHomeSection(section),
      );
    },
    async migrateLegacyTab() {
      const legacy = context.workspaceState.get<unknown>(HOME_LEGACY_TAB_KEY);
      if (legacy === undefined) return;
      const section = migrateLegacyTab(legacy);
      if (section)
        await context.workspaceState.update(HOME_SECTION_KEY, section);
      await context.workspaceState.update(HOME_LEGACY_TAB_KEY, undefined);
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
