/**
 * flowHomeView.ts: the Flow Home sidebar webview (spec 160). The controller
 * turns webview messages into host actions and keeps the last snapshot (the
 * webview may only trigger action ids from it); the provider owns the
 * `WebviewView`: HTML, theme, debounced refresh, badge and `reveal(tab)`.
 */

import * as vscode from "vscode";
import { getExtensionConfig, SECTION } from "../../config/extensionConfig";
import { logWarn } from "../../core/logger";
import { postToWebview } from "../../core/postToWebview";
import { registerFlowWebview } from "../../services/flowThemeBroadcaster";
import type { FlowHomeState } from "../../services/flowHomeState";
import { MessageType } from "../../shared/messageTypes";
import type { HostToWebviewPayloadMap } from "../../shared/messageTypes";
import type {
  HomeSectionId,
  HomeSnapshot,
  HomeStatusResult,
} from "../../shared/payloads/homePayloads";
import { flashSuccess, showWarningWithActions } from "../notifications";
import { FLOW_HOME_VIEW_ID } from "./homeTree";
import { buildFlowHomeHtml } from "./flowHomeHtml";
import type { HomeCommand } from "./homeRows";
import { buildHomeSnapshot, type HomeSources } from "./homeSnapshot";
import { readHomeBadge, readHomeSources } from "./homeSources";
import { HOME_SHARE_COMMANDS } from "./homeShareCommands";
import type { GitState } from "./integrationsView";

export { FLOW_HOME_VIEW_ID };
/** Focuses the Flow activity bar container (`package.json` view container id `flow`). */
export const FLOW_CONTAINER_FOCUS_COMMAND = "workbench.view.extension.flow";
export const FLOW_HOME_REFRESH_MS = 200;
const SCOPE = "[Flow home]";

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;
const isStr = (v: unknown): v is string =>
  typeof v === "string" && v.length > 0 && v.length < 2048;

export interface HomeControllerDeps {
  read(): Promise<HomeSources>;
  post<K extends keyof HostToWebviewPayloadMap>(
    type: K,
    payload: HostToWebviewPayloadMap[K],
  ): void;
  state: Pick<FlowHomeState, "setDismissed">;
  /** Runs one action from the snapshot's registry. */
  runCommand(cmd: HomeCommand, commitMessage?: string): void;
  /** Panel opened: kick the background check for team updates. */
  onOpen?: () => void;
  /** The sidebar badge; 0 clears it. */
  setBadge(count: number, tooltip?: string): void;
  notify(text: string): void;
  warn(text: string): void;
  log(text: string): void;
  /** Status pill writeback (spec 267), backed by writeSheetProperty. */
  writeStatus?: (input: {
    workspacePath: string;
    notePath: string;
    value: string;
    expectedMtime: number;
  }) => Promise<HomeStatusResult>;
  undoStatus?: (workspacePath: string) => Promise<HomeStatusResult>;
}

export interface FlowHomeController {
  /** A webview message: `{ type, ...payload }`. */
  handle(message: Record<string, unknown>): Promise<void>;
  /** Reads the sources, builds the snapshot, posts it and sets the badge. */
  push(): Promise<void>;
  lastSnapshot(): HomeSnapshot | undefined;
}

export function createFlowHomeController(
  deps: HomeControllerDeps,
): FlowHomeController {
  let snapshot: HomeSnapshot | undefined;
  let actions = new Map<string, HomeCommand>();
  let seq = 0;

  const push = async (): Promise<void> => {
    const mine = ++seq;
    const read = await deps.read();
    if (mine !== seq) return; // a newer read superseded this one
    const built = buildHomeSnapshot(read);
    snapshot = built.snapshot;
    actions = built.actions;
    deps.post(MessageType.HOME_SNAPSHOT, { snapshot: built.snapshot });
    deps.setBadge(built.snapshot.left.badge, built.snapshot.left.badgeTooltip);
  };

  return {
    lastSnapshot: () => snapshot,
    push,
    async handle(msg) {
      switch (msg.type) {
        case MessageType.HOME_READY:
          deps.onOpen?.();
          return push();
        case MessageType.HOME_RUN_ACTION: {
          const cmd = isStr(msg.actionId)
            ? actions.get(msg.actionId)
            : undefined;
          if (!cmd) {
            deps.log("Ignored an unknown action id.");
            return;
          }
          if (isStr(msg.commitMessage)) {
            deps.runCommand(cmd, msg.commitMessage);
          } else {
            deps.runCommand(cmd);
          }
          return;
        }
        case MessageType.HOME_DISMISS_GET_STARTED:
          await deps.state.setDismissed(true);
          return push();
        case MessageType.HOME_SET_STATUS: {
          const workspacePath = isStr(msg.workspacePath)
            ? msg.workspacePath.trim()
            : "";
          const notePath = isStr(msg.notePath) ? msg.notePath.trim() : "";
          const value = typeof msg.value === "string" ? msg.value : "";
          const expectedMtime =
            typeof msg.expectedMtime === "number" &&
            Number.isFinite(msg.expectedMtime)
              ? msg.expectedMtime
              : 0;
          const snapshotWorkspace = snapshot?.left.pipeline.workspacePath ?? "";
          let result: HomeStatusResult;
          if (
            !workspacePath ||
            workspacePath !== snapshotWorkspace ||
            !notePath ||
            !value.trim() ||
            !deps.writeStatus
          ) {
            result = {
              ok: false,
              kind: "error",
              message: "Could not write that status.",
              canUndo: false,
              ...(notePath ? { notePath } : {}),
            };
          } else {
            result = await deps.writeStatus({
              workspacePath,
              notePath,
              value,
              expectedMtime,
            });
            if (result.ok) deps.notify(result.message);
          }
          deps.post(MessageType.HOME_STATUS_RESULT, result);
          await push();
          return;
        }
        case MessageType.HOME_UNDO_STATUS: {
          const workspacePath = isStr(msg.workspacePath)
            ? msg.workspacePath.trim()
            : "";
          const snapshotWorkspace = snapshot?.left.pipeline.workspacePath ?? "";
          const result: HomeStatusResult =
            deps.undoStatus &&
            workspacePath &&
            workspacePath === snapshotWorkspace
              ? await deps.undoStatus(workspacePath)
              : {
                  ok: false,
                  kind: "error",
                  message: "Nothing to undo.",
                  canUndo: false,
                };
          if (result.ok) deps.notify(result.message);
          deps.post(MessageType.HOME_STATUS_RESULT, result);
          await push();
          return;
        }
        default:
          return;
      }
    },
  };
}

export interface FlowHomeViewDeps {
  state: FlowHomeState;
  git: () => Promise<GitState | undefined>;
  /** Background fetch for the Share card; resolved when the check finishes. */
  refreshRemote?: () => Promise<void>;
  /** First time the view resolves: start watchers and polling lazily. */
  onViewResolved?: () => void;
  writeStatus?: HomeControllerDeps["writeStatus"];
  undoStatus?: HomeControllerDeps["undoStatus"];
}

/** Light/dark of the active VS Code color theme, for the first paint. */
function vscodeThemeName(): "light" | "dark" {
  const kind = vscode.window.activeColorTheme?.kind;
  return kind === vscode.ColorThemeKind?.Dark ||
    kind === vscode.ColorThemeKind?.HighContrast
    ? "dark"
    : "light";
}

export class FlowHomeViewProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private dirty = true;
  private badge = 0;
  private badgeSeq = 0;
  private snapshotSent = false;
  private pendingFocus: HomeSectionId | undefined;
  private readonly controller: FlowHomeController;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly deps: FlowHomeViewDeps,
  ) {
    this.controller = createFlowHomeController({
      read: () =>
        readHomeSources({
          context,
          state: deps.state,
          git: deps.git,
        }),
      post: (type, payload) => {
        const view = this.view;
        if (!view) return;
        void postToWebview(view.webview, type, payload).then((ok) => {
          if (type !== MessageType.HOME_SNAPSHOT || !ok) return;
          this.snapshotSent = true;
          this.flushFocus(view.webview);
        });
      },
      state: deps.state,
      runCommand: (cmd, commitMessage) =>
        void runHomeCommand(cmd, commitMessage),
      onOpen: () => {
        if (!getExtensionConfig().homeShareEnabled || !deps.refreshRemote)
          return;
        void deps
          .refreshRemote()
          .then(() => this.scheduleRefresh())
          .catch((err: unknown) =>
            logWarn(SCOPE, `Background check failed: ${String(err)}`),
          );
      },
      setBadge: (count, tooltip) => this.applyBadge(count, tooltip),
      notify: (text) => flashSuccess(text),
      warn: (text) => void showWarningWithActions(text),
      log: (text) => logWarn(SCOPE, text),
      writeStatus: deps.writeStatus,
      undoStatus: deps.undoStatus,
    });
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    this.snapshotSent = false;
    this.deps.onViewResolved?.();
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, "dist"),
      ],
    };
    const renderHtml = (): void => {
      const { homePanelTheme, theme, themePreset } = getExtensionConfig();
      view.webview.html = buildFlowHomeHtml(
        view.webview,
        this.context.extensionUri,
        homePanelTheme === "vscode" ? vscodeThemeName() : theme,
        this.deps.state.section(),
        homePanelTheme,
        themePreset,
      );
    };
    renderHtml();
    // Switching the source swaps the token set, so re-render the shell; the
    // webview announces itself again and receives a fresh snapshot.
    const themeSetting = vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration(`${SECTION}.homePanelTheme`)) renderHtml();
    });
    const theme = registerFlowWebview(view.webview);
    const messages = view.webview.onDidReceiveMessage((msg: unknown) =>
      this.controller.handle(isObj(msg) ? msg : {}),
    );
    const visibility = view.onDidChangeVisibility(() => {
      if (view.visible && this.dirty) this.scheduleRefresh();
    });
    view.onDidDispose(() => {
      theme.dispose();
      themeSetting.dispose();
      messages.dispose();
      visibility.dispose();
      if (this.view === view) this.view = undefined;
      this.dirty = true;
      this.snapshotSent = false;
    });
    this.applyBadge(this.badge);
  }

  get visible(): boolean {
    return !!this.view?.visible;
  }

  /** Recompute soon (200 ms debounce). Hidden: only the badge, and mark the snapshot stale. */
  scheduleRefresh(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (!this.view?.visible) {
        this.dirty = true;
        void this.applyHiddenBadge();
        return;
      }
      this.dirty = false;
      void this.controller.push();
    }, FLOW_HOME_REFRESH_MS);
  }

  /** Opens the Flow container and focuses a section of the column. */
  async reveal(section: HomeSectionId): Promise<void> {
    await this.deps.state.setSection(section);
    this.pendingFocus = section;
    await vscode.commands.executeCommand(FLOW_CONTAINER_FOCUS_COMMAND);
    if (this.view && this.snapshotSent) this.flushFocus(this.view.webview);
  }

  private flushFocus(webview: vscode.Webview): void {
    const section = this.pendingFocus;
    if (!section) return;
    this.pendingFocus = undefined;
    void Promise.resolve(
      postToWebview(webview, MessageType.HOME_FOCUS_SECTION, { section }),
    )
      .then((ok) => {
        if (!ok && !this.pendingFocus) this.pendingFocus = section;
      })
      .catch(() => {
        if (!this.pendingFocus) this.pendingFocus = section;
      });
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
  }

  /** Hidden refresh never rebuilds the snapshot: only the interrupt badge. */
  private async applyHiddenBadge(): Promise<void> {
    const mine = ++this.badgeSeq;
    const badge = await readHomeBadge();
    if (mine !== this.badgeSeq) return;
    this.applyBadge(badge.count, badge.tooltip);
  }

  private applyBadge(count: number, tooltip?: string): void {
    this.badge = count;
    if (!this.view) return;
    this.view.badge =
      count > 0
        ? {
            value: count,
            tooltip:
              tooltip ??
              `${count} item${count === 1 ? "" : "s"} need attention`,
          }
        : undefined;
  }
}

/** `vscode.open` actions carry an absolute path; everything else runs as is. */
export async function runHomeCommand(
  cmd: HomeCommand,
  commitMessage?: string,
): Promise<void> {
  const args = (cmd.args ?? []).map((a, i) =>
    cmd.command === "vscode.open" && i === 0 && typeof a === "string"
      ? vscode.Uri.file(a)
      : a,
  );
  if (commitMessage !== undefined && cmd.command === HOME_SHARE_COMMANDS.save) {
    args.push(commitMessage);
  }
  try {
    await vscode.commands.executeCommand(cmd.command, ...args);
  } catch (err) {
    logWarn(SCOPE, `Action ${cmd.command} failed: ${String(err)}`);
  }
}
