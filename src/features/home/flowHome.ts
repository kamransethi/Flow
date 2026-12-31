/**
 * flowHome.ts — registers Flow Home (spec 160): the one sidebar webview view
 * that replaced the six tree views, its commands and every refresh trigger.
 * Also owns `plugins.refresh` and `openWalkthrough`.
 */

import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { createNoteFromTemplate } from "../../core/graph/writeTools";
import {
  getExtensionConfig,
  onConfigChange,
} from "../../config/extensionConfig";
import { createFlowHomeState } from "../../services/flowHomeState";
import { onFlowStatusChange } from "../../services/flowStatusState";
import { migrateLegacyTab } from "../../shared/flowHomeState";
import {
  isHomeSectionId,
  migrateLegacySection,
  type HomeSectionId,
} from "../../shared/payloads/homePayloads";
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
  readTemplateNotes,
  type GitApi,
  type GitApiRepository,
} from "./homeSources";
import { showError, showWarningWithActions } from "../notifications";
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
import { createHomeStatusStore, type HomeStatusStore } from "./homeStatusWrite";
import { indexMarkdownFileForWikilinks } from "../flow/flowIndexer";
import { getScopedProjectionContexts } from "../flow/flowWikilinkQueries";
import { notifyWikilinkChange } from "../flow/flowState";
import type { HomeStatusResult } from "../../shared/payloads/homePayloads";

const SCOPE = "[Flow home]";
export const WALKTHROUGH_ID = "flow.getStarted";
export const HOME_OPEN_COMMAND = "flow.home.open";
const SECRET_PREFIX = "flow.";
const GRAPH_POLL_MS = 1000;

/** Former view ids whose `.focus` commands keep working for user keybindings (plan § 7). */
export const LEGACY_FOCUS_ALIASES: Readonly<Record<string, HomeSectionId>> = {
  "flow.view.graph.focus": "inbox",
  "flow.view.linkHealth.focus": "inbox",
  "flow.view.writing.focus": "note",
  "flow.view.integrations.focus": "share",
  "flow.view.plugins.focus": "inbox",
  "flow.view.getStarted.focus": "inbox",
};

async function reindexStatusNote(root: string, rel: string): Promise<void> {
  const db = getScopedProjectionContexts().find(
    (c) => c.workspacePath === root,
  )?.db;
  if (!db) return;
  await indexMarkdownFileForWikilinks(db, root, path.join(root, rel), true);
  db.resolveLinks();
  db.scheduleSave();
  notifyWikilinkChange();
}

function workspaceRoot(): string | undefined {
  const active = readActiveNote();
  if (active.folder) return active.folder.uri.fsPath;
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

async function createHomeNote(template?: string): Promise<void> {
  const root = workspaceRoot();
  if (!root) {
    void showWarningWithActions("Open a folder before creating a note.");
    return;
  }
  try {
    let name = "Untitled.md";
    for (let i = 2; fs.existsSync(path.join(root, name)); i++) {
      name = `Untitled ${i}.md`;
    }
    const result = createNoteFromTemplate(root, {
      path: name,
      ...(template ? { template } : {}),
    });
    await vscode.commands.executeCommand(
      "vscode.open",
      vscode.Uri.file(path.join(root, result.file)),
    );
  } catch (err) {
    void showError(err, "Could not create the note");
  }
}

export function registerFlowHome(
  context: vscode.ExtensionContext,
): vscode.Disposable[] {
  const disposables: vscode.Disposable[] = [];
  const state = createFlowHomeState(context);
  void state.migrateLegacyTab();

  let gitApi: GitApi | undefined;
  let gitWatched = false;
  const statusStores = new Map<string, HomeStatusStore>();
  const statusStoreFor = (root: string): HomeStatusStore => {
    let store = statusStores.get(root);
    if (!store) {
      store = createHomeStatusStore(root);
      statusStores.set(root, store);
    }
    return store;
  };
  const noWorkspaceStatus = (): HomeStatusResult => ({
    ok: false,
    kind: "error",
    message: "Open a folder before changing a status.",
    canUndo: false,
  });
  const samePath = (a: string, b: string): boolean => {
    const real = (p: string) => {
      try {
        return fs.realpathSync(p);
      } catch {
        return p;
      }
    };
    return real(a) === real(b);
  };
  const allowedRoot = (requested: string): string | undefined => {
    if (!requested) return undefined;
    return (vscode.workspace.workspaceFolders ?? [])
      .map((folder) => folder.uri.fsPath)
      .find((root) => samePath(root, requested));
  };
  const writeStatus = async (input: {
    workspacePath: string;
    notePath: string;
    value: string;
    expectedMtime: number;
  }): Promise<HomeStatusResult> => {
    const root = allowedRoot(input.workspacePath);
    if (!root) return noWorkspaceStatus();
    const result = statusStoreFor(root).write(
      input.notePath,
      input.value,
      input.expectedMtime,
    );
    if (result.ok && result.notePath) {
      try {
        await reindexStatusNote(root, result.notePath);
      } catch (err) {
        logWarn(SCOPE, `Status reindex failed: ${String(err)}`);
      }
    }
    return { ...result, workspacePath: root };
  };
  const undoStatus = async (
    workspacePath: string,
  ): Promise<HomeStatusResult> => {
    const root = allowedRoot(workspacePath);
    if (!root) return noWorkspaceStatus();
    const result = statusStoreFor(root).undo();
    if (result.ok && result.notePath) {
      try {
        await reindexStatusNote(root, result.notePath);
      } catch (err) {
        logWarn(SCOPE, `Status undo reindex failed: ${String(err)}`);
      }
    }
    return { ...result, workspacePath: root };
  };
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
    onViewResolved: () => setupLazy(),
    writeStatus,
    undoStatus,
  });

  let lazy = false;
  function setupLazy(): void {
    if (lazy) return;
    lazy = true;
    const lazyDisposables: vscode.Disposable[] = [];
    const keep = (...items: vscode.Disposable[]) => {
      lazyDisposables.push(...items);
      context.subscriptions.push(...items);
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
    keep({ dispose: () => clearInterval(poll) });

    const watchers = [getPluginsRuntimeDir(), getExternalPluginsDir()].map(
      (dir) =>
        vscode.workspace.createFileSystemWatcher(
          new vscode.RelativePattern(
            vscode.Uri.file(dir),
            "*/.install-state.json",
          ),
        ),
    );
    for (const w of watchers) {
      keep(
        w,
        w.onDidCreate(refresh),
        w.onDidChange(refresh),
        w.onDidDelete(refresh),
      );
    }

    const linkStore = getLinkHealthRegistration()?.store;
    if (linkStore) keep(linkStore.onDidChange(refresh));

    const onEditorChange = () => {
      touchActiveNote();
      refresh();
    };
    let shareWasEnabled = getExtensionConfig().homeShareEnabled;
    keep(
      onSkillCatalogChange(refresh),
      vscode.window.onDidChangeActiveTextEditor(onEditorChange),
      vscode.window.tabGroups.onDidChangeTabs(onEditorChange),
      onFlowStatusChange(refresh),
      onWikilinkIndexChange(refresh),
      onConfigChange((config) => {
        refresh();
        if (config.homeShareEnabled && !shareWasEnabled) {
          void refreshShareRemote()
            .then(refresh)
            .catch((err: unknown) =>
              logWarn("[Flow home]", `Background check failed: ${String(err)}`),
            );
        }
        shareWasEnabled = config.homeShareEnabled;
      }),
      onDidChangeLinkIgnore(refresh),
      onPluginsChanged(refresh),
      vscode.workspace.onDidChangeWorkspaceFolders(refresh),
      context.secrets.onDidChange((e) => {
        if (e.key.startsWith(SECRET_PREFIX)) refresh();
      }),
    );
    disposables.push(...lazyDisposables);
    touchActiveNote();
  }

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

  const openHome = (tab?: unknown) =>
    provider.reveal(
      tab === undefined
        ? state.section()
        : (migrateLegacyTab(tab) ??
            migrateLegacySection(tab) ??
            (isHomeSectionId(tab) ? tab : state.section())),
    );

  disposables.push(
    provider,
    vscode.window.registerWebviewViewProvider(FLOW_HOME_VIEW_ID, provider, {
      webviewOptions: { retainContextWhenHidden: false },
    }),
    vscode.commands.registerCommand(HOME_OPEN_COMMAND, openHome),
    vscode.commands.registerCommand("flow.home.showGetStarted", async () => {
      await state.showGetStarted();
      await provider.reveal("inbox");
      refresh();
    }),
    vscode.commands.registerCommand("flow.home.refresh", refresh),
    vscode.commands.registerCommand("flow.home.newNote", () =>
      createHomeNote(),
    ),
    vscode.commands.registerCommand("flow.home.newFromTemplate", async () => {
      const root = workspaceRoot();
      if (!root) {
        void showWarningWithActions("Open a folder before creating a note.");
        return;
      }
      const templates = readTemplateNotes(root);
      if (templates.length === 0) {
        void showWarningWithActions(
          "No templates found. Add a note under templates/ to use it as a template.",
        );
        return;
      }
      const picked = await vscode.window.showQuickPick(
        templates.map((t) => ({
          label: t.title,
          description: t.path,
          templatePath: t.path,
        })),
        { title: "New note from template" },
      );
      if (picked) await createHomeNote(picked.templatePath);
    }),
    vscode.commands.registerCommand("flow.home.retryShare", () => {
      void refreshShareRemote()
        .then(refresh)
        .catch((err: unknown) =>
          logWarn("[Flow home]", `Share retry failed: ${String(err)}`),
        );
    }),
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
    ...Object.entries(LEGACY_FOCUS_ALIASES).map(([id, section]) =>
      vscode.commands.registerCommand(id, () => provider.reveal(section)),
    ),
  );

  context.subscriptions.push(...disposables);
  return disposables;
}
