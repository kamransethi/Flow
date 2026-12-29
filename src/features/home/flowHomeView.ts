/**
 * flowHomeView.ts: the Flow Home sidebar webview (spec 160). The controller
 * turns webview messages into host actions and keeps the last snapshot (the
 * webview may only trigger action ids from it); the provider owns the
 * `WebviewView`: HTML, theme, debounced refresh, badge and `reveal(tab)`.
 */

import * as path from "path";
import * as vscode from "vscode";
import { getExtensionConfig, SECTION } from "../../config/extensionConfig";
import { logWarn } from "../../core/logger";
import { postToWebview } from "../../core/postToWebview";
import { registerFlowWebview } from "../../services/flowThemeBroadcaster";
import type { FlowHomeState } from "../../services/flowHomeState";
import { MessageType } from "../../shared/messageTypes";
import type { HostToWebviewPayloadMap } from "../../shared/messageTypes";
import {
  isHomeTab,
  type HomeSnapshot,
  type HomeTab,
} from "../../shared/payloads/homePayloads";
import { isPlaceholderTarget } from "../../shared/placeholderLinks";
import { flashSuccess, showWarningWithActions } from "../notifications";
import type { LinkIssue } from "../../core/graph/linkHealthModel";
import { getLinkHealthRegistration } from "../flow/linkGuardian/linkHealthView";
import { FLOW_HOME_VIEW_ID } from "./homeTree";
import { buildFlowHomeHtml } from "./flowHomeHtml";
import {
  appendLinkToNote,
  createFixAllPorts,
  describeFixAll,
  fixAllSingleCandidate,
  pickLinkScope,
  type FixAllResult,
} from "./homeLinkActions";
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
  state: Pick<FlowHomeState, "setTab" | "setDismissed">;
  /** Runs one action from the snapshot's registry. */
  runCommand(cmd: HomeCommand, commitMessage?: string): void;
  /** Panel opened: kick the background check for team updates. */
  onOpen?: () => void;
  fixAll(issues: LinkIssue[]): Promise<FixAllResult>;
  /** Appends `[[linkPath]]` to the note at the absolute path. */
  linkRelated(notePath: string, linkPath: string): Promise<boolean>;
  pickScope(): Promise<void>;
  /** The sidebar badge; 0 clears it. */
  setBadge(count: number): void;
  notify(text: string): void;
  warn(text: string): void;
  log(text: string): void;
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
  let sources: HomeSources | undefined;
  let seq = 0;

  const push = async (): Promise<void> => {
    const mine = ++seq;
    const read = await deps.read();
    if (mine !== seq) return; // a newer read superseded this one
    const built = buildHomeSnapshot(read);
    sources = read;
    snapshot = built.snapshot;
    actions = built.actions;
    deps.post(MessageType.HOME_SNAPSHOT, { snapshot: built.snapshot });
    deps.setBadge(built.snapshot.badges.note);
  };

  async function fixAll(group: unknown): Promise<void> {
    if (group !== "broken" && group !== "ambiguous") return;
    const issues = (sources?.workspace?.issues ?? []).filter(
      (i) => i.kind === group && !isPlaceholderTarget(i.target),
    );
    const result = await deps.fixAll(issues);
    const text = describeFixAll(result);
    if (result.needChoice + result.unfixable > 0) deps.warn(text);
    else deps.notify(text);
    await push();
  }

  async function linkRelated(msg: Record<string, unknown>): Promise<void> {
    const note = sources?.note.note;
    const related = snapshot?.note.related.find(
      (r) => r.workspacePath === msg.workspacePath && r.path === msg.path,
    );
    if (!note || !related) {
      deps.log("Ignored a link request for a note that is not related.");
      return;
    }
    await deps.linkRelated(
      path.join(note.workspacePath, note.path),
      related.linkPath,
    );
    await push();
  }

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
        case MessageType.HOME_SET_TAB:
          if (isHomeTab(msg.tab)) await deps.state.setTab(msg.tab);
          return;
        case MessageType.HOME_DISMISS_GET_STARTED:
          await deps.state.setDismissed(true);
          return push();
        case MessageType.HOME_FIX_ALL:
          return fixAll(msg.group);
        case MessageType.HOME_LINK_RELATED:
          return linkRelated(msg);
        case MessageType.HOME_PICK_SCOPE:
          await deps.pickScope();
          return push();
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
        if (this.view) void postToWebview(this.view.webview, type, payload);
      },
      state: deps.state,
      runCommand: (cmd, commitMessage) =>
        void runHomeCommand(cmd, commitMessage),
      onOpen: () => {
        if (!deps.refreshRemote) return;
        void deps
          .refreshRemote()
          .then(() => this.scheduleRefresh())
          .catch((err: unknown) =>
            logWarn(SCOPE, `Background check failed: ${String(err)}`),
          );
      },
      fixAll: async (issues) => {
        const reg = getLinkHealthRegistration();
        if (!reg) return { fixed: 0, needChoice: 0, unfixable: issues.length };
        return fixAllSingleCandidate(
          issues,
          createFixAllPorts(reg.deps, reg.store),
        );
      },
      linkRelated: (notePath, linkPath) =>
        appendLinkToNote(vscode.Uri.file(notePath), linkPath),
      pickScope: async () => {
        const reg = getLinkHealthRegistration();
        if (reg) await pickLinkScope(reg.store);
      },
      setBadge: (count) => this.applyBadge(count),
      notify: (text) => flashSuccess(text),
      warn: (text) => void showWarningWithActions(text),
      log: (text) => logWarn(SCOPE, text),
    });
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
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
        this.deps.state.tab(),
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
        this.applyBadge(readHomeBadge());
        return;
      }
      this.dirty = false;
      void this.controller.push();
    }, FLOW_HOME_REFRESH_MS);
  }

  /** Opens the Flow container and shows `tab`. */
  async reveal(tab: HomeTab): Promise<void> {
    await this.deps.state.setTab(tab);
    await vscode.commands.executeCommand(FLOW_CONTAINER_FOCUS_COMMAND);
    if (this.view) {
      void postToWebview(this.view.webview, MessageType.HOME_SELECT_TAB, {
        tab,
      });
    }
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
  }

  private applyBadge(count: number): void {
    this.badge = count;
    if (!this.view) return;
    this.view.badge =
      count > 0
        ? {
            value: count,
            tooltip: `${count} problem${count === 1 ? "" : "s"} in this note`,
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
