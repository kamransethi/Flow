/**
 * flowHome.ts — registers Flow Home (spec 160): the one sidebar webview view
 * that replaced the six tree views, its commands and every refresh trigger.
 * Also owns `plugins.refresh` and `openWalkthrough`.
 */

import * as vscode from "vscode";
import { onConfigChange } from "../../config/extensionConfig";
import { createFlowHomeState } from "../../services/flowHomeState";
import { onFlowStatusChange } from "../../services/flowStatusState";
import { sanitizeHomeTab } from "../../shared/flowHomeState";
import type { HomeTab } from "../../shared/payloads/homePayloads";
import { getProgressState } from "../flow/flowCallbacks";
import { onWikilinkIndexChange } from "../flow/flowWikilinkQueries";
import { onDidChangeLinkIgnore } from "../flow/linkGuardian/linkIgnore";
import { getLinkHealthRegistration } from "../flow/linkGuardian/linkHealthView";
import {
  getExternalPluginsDir,
  onPluginsChanged,
  rediscoverPlugins,
} from "../plugins/index";
import { getPluginsRuntimeDir } from "../plugins/pythonEnv";
import { onSkillCatalogChange } from "../../services/skillLibraryRuntime";
import { FLOW_HOME_VIEW_ID, FlowHomeViewProvider } from "./flowHomeView";
import {
  getGitApi,
  readActiveNote,
  readGitState,
  type GitApi,
  type GitApiRepository,
} from "./homeSources";
import { HOME_SHARE_COMMANDS } from "./homeShareCommands";
import {
  openShareDiff,
  openShareHistory,
  refreshShareRemote,
  runShareGetLatest,
  runShareRecovery,
  runShareResolve,
  runShareSave,
  runShareUndo,
} from "./homeShareActions";
import { logWarn } from "../../core/logger";

export const WALKTHROUGH_ID = "flow.getStarted";
export const HOME_OPEN_COMMAND = "flow.home.open";
const SECRET_PREFIX = "flow.";
const GRAPH_POLL_MS = 1000;

/** Former view ids whose `.focus` commands keep working for user keybindings (plan § 7). */
export const LEGACY_FOCUS_ALIASES: Readonly<Record<string, HomeTab>> = {
  "flow.view.graph.focus": "workspace",
  "flow.view.linkHealth.focus": "workspace",
  "flow.view.writing.focus": "note",
  "flow.view.integrations.focus": "setup",
  "flow.view.plugins.focus": "setup",
  "flow.view.getStarted.focus": "setup",
};

export function registerFlowHome(
  context: vscode.ExtensionContext,
): vscode.Disposable[] {
  const disposables: vscode.Disposable[] = [];
  const state = createFlowHomeState(context);

  let gitApi: GitApi | undefined;
  let gitWatched = false;
  const refresh = () => provider.scheduleRefresh();
  const watchRepo = (repo: GitApiRepository) =>
    context.subscriptions.push(repo.state.onDidChange(refresh));
  const watchGit = () => {
    if (gitWatched || !gitApi) return;
    gitWatched = true;
    gitApi.repositories.forEach(watchRepo);
    context.subscriptions.push(
      gitApi.onDidOpenRepository((repo) => {
        watchRepo(repo);
        refresh();
      }),
    );
  };

  const provider = new FlowHomeViewProvider(context, {
    state,
    git: async () => {
      if (!gitApi) gitApi = await getGitApi().catch(() => undefined);
      watchGit();
      return readGitState(gitApi);
    },
    refreshRemote: refreshShareRemote,
  });

  const shareOperation = (run: () => Promise<void>) => async () => {
    try {
      await run();
    } catch (err) {
      logWarn("[Flow home]", `Share action failed: ${String(err)}`);
    } finally {
      refresh();
      void refreshShareRemote()
        .then(refresh)
        .catch(() => refresh());
    }
  };

  const touchActiveNote = () => {
    const note = readActiveNote();
    if (note.kind === "note" && note.folder && note.rel) {
      void state.touch(note.folder.uri.fsPath, note.rel);
    }
  };

  // The indexer reports progress through a single-slot callback owned by the
  // status bar, so Home polls while visible and the phase moves.
  let lastPhase = getProgressState().phase;
  const poll = setInterval(() => {
    if (!provider.visible) return;
    const { phase } = getProgressState();
    if (phase !== lastPhase || phase === "indexing") refresh();
    lastPhase = phase;
  }, GRAPH_POLL_MS);

  const watchers = [getPluginsRuntimeDir(), getExternalPluginsDir()].map(
    (dir) =>
      vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(
          vscode.Uri.file(dir),
          "*/.install-state.json",
        ),
      ),
  );
  // The skills library refreshes, installs and removes (spec 162).
  disposables.push(onSkillCatalogChange(refresh));
  for (const w of watchers) {
    disposables.push(
      w,
      w.onDidCreate(refresh),
      w.onDidChange(refresh),
      w.onDidDelete(refresh),
    );
  }

  const linkStore = getLinkHealthRegistration()?.store;
  if (linkStore) disposables.push(linkStore.onDidChange(refresh));

  const openHome = (tab?: unknown) =>
    provider.reveal(tab === undefined ? state.tab() : sanitizeHomeTab(tab));
  const onEditorChange = () => {
    touchActiveNote();
    refresh();
  };

  disposables.push(
    provider,
    { dispose: () => clearInterval(poll) },
    vscode.window.registerWebviewViewProvider(FLOW_HOME_VIEW_ID, provider, {
      webviewOptions: { retainContextWhenHidden: false },
    }),
    vscode.window.onDidChangeActiveTextEditor(onEditorChange),
    vscode.window.tabGroups.onDidChangeTabs(onEditorChange),
    onFlowStatusChange(refresh),
    onWikilinkIndexChange(refresh),
    onConfigChange(refresh),
    onDidChangeLinkIgnore(refresh),
    onPluginsChanged(refresh),
    vscode.workspace.onDidChangeWorkspaceFolders(refresh),
    context.secrets.onDidChange((e) => {
      if (e.key.startsWith(SECRET_PREFIX)) refresh();
    }),
    vscode.commands.registerCommand(HOME_OPEN_COMMAND, openHome),
    vscode.commands.registerCommand("flow.home.showGetStarted", async () => {
      await state.showGetStarted();
      await provider.reveal("note");
      refresh();
    }),
    vscode.commands.registerCommand("flow.home.refresh", refresh),
    vscode.commands.registerCommand(
      HOME_SHARE_COMMANDS.getLatest,
      shareOperation(runShareGetLatest),
    ),
    vscode.commands.registerCommand(
      HOME_SHARE_COMMANDS.save,
      (launchArgs: unknown) => shareOperation(() => runShareSave(launchArgs))(),
    ),
    vscode.commands.registerCommand(HOME_SHARE_COMMANDS.diff, (target) => {
      void openShareDiff(target).catch((err) =>
        logWarn("[Flow home]", `Open diff failed: ${String(err)}`),
      );
    }),
    vscode.commands.registerCommand(HOME_SHARE_COMMANDS.history, () => {
      void openShareHistory().catch((err) =>
        logWarn("[Flow home]", `Open history failed: ${String(err)}`),
      );
    }),
    vscode.commands.registerCommand(
      HOME_SHARE_COMMANDS.resolve,
      shareOperation(runShareResolve),
    ),
    vscode.commands.registerCommand(
      HOME_SHARE_COMMANDS.recovery,
      (action: unknown) => shareOperation(() => runShareRecovery(action))(),
    ),
    vscode.commands.registerCommand(
      HOME_SHARE_COMMANDS.undoShare,
      shareOperation(runShareUndo),
    ),
    vscode.commands.registerCommand("flow.plugins.refresh", () =>
      rediscoverPlugins(),
    ),
    vscode.commands.registerCommand("flow.openWalkthrough", async () => {
      void state.markWalkthroughOpened().then(refresh);
      await vscode.commands.executeCommand(
        "workbench.action.openWalkthrough",
        `${context.extension.id}#${WALKTHROUGH_ID}`,
        false,
      );
    }),
    ...Object.entries(LEGACY_FOCUS_ALIASES).map(([id, tab]) =>
      vscode.commands.registerCommand(id, () => provider.reveal(tab)),
    ),
  );

  touchActiveNote();
  context.subscriptions.push(...disposables);
  return disposables;
}
