/**
 * skillsLibraryPanel.ts — the Skills Library panel (spec 157): command,
 * single webview panel and its message dispatch.
 *
 * The controller holds the logic with injected dependencies (catalog,
 * installer environment, post, UI actions) so it is tested without VS Code;
 * `registerSkillsLibrary` wires it to the extension context. Everything from
 * the webview is untrusted: payloads are validated and failures logged.
 */

import * as path from "path";
import * as vscode from "vscode";
import {
  MessageType,
  type HostToWebviewPayloadMap,
} from "../shared/messageTypes";
import {
  type InstalledSkill,
  type SkillProvenance,
  type SkillsSnapshot,
  type SkillsStatus,
} from "../shared/skillsLibrary";
import type {
  SkillAddTarget,
  SkillSourceScope,
} from "../shared/payloads/skillsPayloads";
import {
  customSkillSourceId,
  parseSkillSourceSpec,
  skillSourceKey,
} from "../shared/skillSourceSpec";
import type { SkillSourceDef } from "../services/skillMetadata";
import { OPEN_SKILLS_LIBRARY_COMMAND } from "../shared/skillCommands";
export { OPEN_SKILLS_LIBRARY_COMMAND };
import { getExtensionConfig } from "../config/extensionConfig";
import { postToWebview } from "../core/postToWebview";
import { getOutputChannel, logInfo, logWarn } from "../core/logger";
import { openFlowPanel } from "../editor/flowPanel";
import {
  isAllowedExternalLinkUrl,
  openExternalLinkUrl,
} from "../editor/utils/linkNavigation";
import { BEST_SKILLS_HUB_URL, SkillCatalog } from "../services/skillCatalog";
import {
  addCustomSkillSource,
  getSkillCatalog,
  installerEnv,
  listInstalledWithUpdates,
  notifySkillCatalogChanged,
  removeCustomSkillSource,
  skillSources,
} from "../services/skillLibraryRuntime";
import {
  flowInstalledProvenance,
  globalTargets,
  installSkill,
  removeSkill,
  resolveTargetDirs,
  workspaceTargets,
  type InstallerEnv,
} from "../services/skillInstaller";
import {
  createSkillsFilterStore,
  type SkillsFilterStore,
} from "../services/skillsLibraryFilters";
import { DEFAULT_SAVED_SKILL_FILTERS } from "../shared/skillsLibraryFilters";
import { confirmModal, flashSuccess } from "./notifications";
import { buildSkillsLibraryHtml } from "./skillsLibraryHtml";

const PANEL_VIEW_TYPE = "flow.skillsLibrary";
const LOG_SCOPE = "[Flow][Skills]";
const STALE_AFTER_MS = 60 * 60_000;

type CatalogPort = Pick<
  SkillCatalog,
  | "refresh"
  | "skills"
  | "sources"
  | "fetchedAt"
  | "findSkill"
  | "origin"
  | "getDetail"
  | "versionsFor"
  | "fetchFiles"
  | "probeSource"
>;

/** The `skills.sources` setting and what is already listed; injected in tests. */
export interface SkillSourceStore {
  list(): SkillSourceDef[];
  add(spec: string, scope: SkillSourceScope): Promise<void>;
  remove(sourceId: string): Promise<boolean>;
}

export const settingsSourceStore: SkillSourceStore = {
  list: skillSources,
  add: addCustomSkillSource,
  remove: removeCustomSkillSource,
};

export interface SkillsControllerDeps {
  catalog: CatalogPort;
  env: () => InstallerEnv;
  post: <K extends keyof HostToWebviewPayloadMap>(
    type: K,
    payload: HostToWebviewPayloadMap[K],
  ) => void;
  openExternal: (url: string) => void;
  showOutput: () => void;
  /** Transient success feedback (status bar). */
  notify: (message: string) => void;
  log: (message: string) => void;
  now: () => number;
  /** Add/remove source support; the messages are refused without it. */
  sourceStore?: SkillSourceStore;
  /** Modal confirmation for removing a source. */
  confirm?: (message: string, confirmLabel: string) => Promise<boolean>;
  /** The catalog or installed set changed (Home re-reads its cache). */
  changed?: () => void;
  /** Remembered Library filters, per user (spec 162). */
  filterStore?: SkillsFilterStore;
}

export interface SkillsLibraryController {
  /** A webview message: `{ type, ...payload }` (`postTypedMessage` flattens it). */
  handle(message: Record<string, unknown>): Promise<void>;
  /** Ask the webview to open its Add source dialog. */
  openAddSource(): void;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;
const isStr = (v: unknown): v is string =>
  typeof v === "string" && v.length > 0 && v.length < 2048;

function parseTarget(v: unknown): SkillAddTarget | null {
  if (!isObj(v)) return null;
  if (v.kind === "workspace" && isStr(v.workspaceUri))
    return { kind: "workspace", workspaceUri: v.workspaceUri };
  if (
    v.kind === "global" &&
    Array.isArray(v.folderIds) &&
    v.folderIds.every(isStr)
  ) {
    return { kind: "global", folderIds: v.folderIds };
  }
  return null;
}

/** `~` for the home folder, `/` separators, so messages read the same on every OS. */
function shortPath(p: string, env: InstallerEnv): string {
  for (const ws of env.workspaceFolders) {
    if (p.startsWith(ws.fsPath + path.sep)) {
      const rel = path.relative(ws.fsPath, p).split(path.sep).join("/");
      return env.workspaceFolders.length > 1 ? `${ws.name}/${rel}` : rel;
    }
  }
  if (p.startsWith(env.homeDir + path.sep))
    return `~/${path.relative(env.homeDir, p).split(path.sep).join("/")}`;
  return p;
}

export function createSkillsLibraryController(
  deps: SkillsControllerDeps,
): SkillsLibraryController {
  let status: SkillsStatus =
    deps.catalog.fetchedAt() === null ? "loading" : "ready";
  let message: string | null = null;
  let refreshing: Promise<void> | null = null;

  const installed = (env: InstallerEnv): InstalledSkill[] =>
    listInstalledWithUpdates(
      env,
      (skillId) => deps.catalog.findSkill(skillId)?.version,
    );

  const snapshot = (): SkillsSnapshot => {
    const env = deps.env();
    return {
      status,
      message,
      refreshing: refreshing !== null,
      fetchedAt: deps.catalog.fetchedAt(),
      sources: deps.catalog.sources(),
      skills: deps.catalog.skills(),
      installed: installed(env),
      workspaceTargets: workspaceTargets(env),
      globalTargets: globalTargets(env),
      hubUrl: BEST_SKILLS_HUB_URL,
      savedFilters: deps.filterStore?.get() ?? DEFAULT_SAVED_SKILL_FILTERS,
    };
  };
  const postSnapshot = () => deps.post(MessageType.SKILLS_SNAPSHOT, snapshot());

  const refresh = async (): Promise<void> => {
    if (refreshing) return refreshing;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => (started = resolve));
    refreshing = (async () => {
      await gate;
      postSnapshot();
      const result = await deps.catalog.refresh();
      // Offline keeps showing the cache; without one there is nothing to show.
      status =
        result.status === "offline" && deps.catalog.fetchedAt() === null
          ? "error"
          : result.status;
      message = result.message;
      if (result.message)
        deps.log(`Catalog: ${result.status}: ${result.message}`);
    })().finally(() => {
      refreshing = null;
    });
    started(); // `refreshing` is set, so the first snapshot says so
    await refreshing;
    postSnapshot();
    deps.changed?.();
  };

  const result = (
    requestId: string,
    ok: boolean,
    text: string,
    conflicts?: string[],
  ) =>
    deps.post(
      MessageType.SKILLS_OP_RESULT,
      ok
        ? { requestId, ok: true, message: text }
        : {
            requestId,
            ok: false,
            message: text,
            ...(conflicts ? { conflicts } : {}),
          },
    );

  /** Fetch a skill at `ref` and write it into `parentDirs`. */
  const write = async (
    requestId: string,
    skillId: string,
    ref: string,
    parentDirs: string[],
    replace: boolean,
  ): Promise<
    { ok: true; written: string[] } | { ok: false; conflicts: string[] }
  > => {
    const skill = deps.catalog.findSkill(skillId);
    const origin = deps.catalog.origin(skillId);
    if (!skill || !origin)
      throw new Error(
        "That skill isn't in the catalog any more. Refresh and try again.",
      );
    const fetched = await deps.catalog.fetchFiles(skillId, ref, (done, total) =>
      deps.post(MessageType.SKILLS_PROGRESS, { requestId, done, total }),
    );
    const version =
      ref === origin.branch ? skill.version : ref.slice(skill.name.length + 2);
    const provenance: SkillProvenance = {
      schema: 1,
      skillId,
      source: skill.sourceId,
      repo: origin.repo,
      path: origin.path,
      ref,
      version,
      commit: fetched.commit,
      installedAt: new Date(deps.now()).toISOString(),
    };
    return installSkill({
      name: skill.name,
      files: fetched.files,
      provenance,
      parentDirs,
      replace,
    });
  };

  const add = async (p: Record<string, unknown>): Promise<void> => {
    const { requestId, skillId, ref, replace } = p;
    const target = parseTarget(p.target);
    if (!isStr(requestId)) return;
    if (
      !isStr(skillId) ||
      !isStr(ref) ||
      !target ||
      typeof replace !== "boolean"
    ) {
      return result(requestId, false, "That request wasn't valid.");
    }
    if (status === "offline")
      return result(
        requestId,
        false,
        "Adding skills is paused until GitHub can be reached.",
      );
    const skill = deps.catalog.findSkill(skillId);
    const origin = deps.catalog.origin(skillId);
    if (!skill || !origin)
      return result(
        requestId,
        false,
        "That skill isn't in the catalog any more. Refresh and try again.",
      );
    const validRef =
      ref === origin.branch ||
      (ref.startsWith(`${skill.name}@v`) && /^[\w.@-]+$/.test(ref));
    if (!validRef) return result(requestId, false, `Unknown version ${ref}.`);
    const env = deps.env();
    const parentDirs = resolveTargetDirs(target, env);
    if (parentDirs.length === 0)
      return result(requestId, false, "Choose at least one folder.");
    const outcome = await write(requestId, skillId, ref, parentDirs, replace);
    if (!outcome.ok) {
      return result(
        requestId,
        false,
        "A folder with this name already exists.",
        outcome.conflicts.map((c) => shortPath(c, env)),
      );
    }
    const where = parentDirs.map((d) => shortPath(d, env)).join(", ");
    logInfo(
      LOG_SCOPE,
      `Added ${skillId} (${ref}) to ${outcome.written.join(", ")}`,
    );
    deps.notify(
      `Added ${skill.name} to ${where}. Ask your agent for it now; it may not appear under / until you start a new chat.`,
    );
    result(requestId, true, `Added ${skill.name}`);
    postSnapshot();
    deps.changed?.();
  };

  const update = async (p: Record<string, unknown>): Promise<void> => {
    const { requestId, installedId } = p;
    if (!isStr(requestId)) return;
    if (!isStr(installedId))
      return result(requestId, false, "That request wasn't valid.");
    const env = deps.env();
    const provenance = flowInstalledProvenance(installedId, env);
    const origin = deps.catalog.origin(provenance.skillId);
    if (!origin)
      return result(
        requestId,
        false,
        "That skill isn't in the catalog any more.",
      );
    const versions = await deps.catalog
      .versionsFor(provenance.skillId)
      .catch(() => []);
    const ref = versions[0]?.ref ?? origin.branch;
    const outcome = await write(
      requestId,
      provenance.skillId,
      ref,
      [path.dirname(installedId)],
      true,
    );
    if (!outcome.ok)
      return result(requestId, false, "Couldn't replace the skill folder.");
    const name = path.basename(installedId);
    logInfo(LOG_SCOPE, `Updated ${installedId} to ${ref}`);
    deps.notify(
      `Updated ${name} in ${shortPath(path.dirname(installedId), env)}`,
    );
    result(requestId, true, `Updated ${name}`);
    postSnapshot();
    deps.changed?.();
  };

  const remove = (p: Record<string, unknown>): void => {
    const { requestId, installedId } = p;
    if (!isStr(requestId)) return;
    if (!isStr(installedId))
      return result(requestId, false, "That request wasn't valid.");
    const env = deps.env();
    removeSkill(installedId, env);
    const name = path.basename(installedId);
    logInfo(LOG_SCOPE, `Removed ${installedId}`);
    deps.notify(
      `Removed ${name} from ${shortPath(path.dirname(installedId), env)}`,
    );
    result(requestId, true, `Removed ${name}`);
    postSnapshot();
    deps.changed?.();
  };

  const addSource = async (p: Record<string, unknown>): Promise<void> => {
    const { requestId, spec, scope } = p;
    if (!isStr(requestId)) return;
    const store = deps.sourceStore;
    if (!store || !isStr(spec) || (scope !== "workspace" && scope !== "user"))
      return result(requestId, false, "That request wasn't valid.");
    const parsed = parseSkillSourceSpec(spec);
    if ("error" in parsed) return result(requestId, false, parsed.error);
    const id = customSkillSourceId(parsed);
    const key = skillSourceKey(parsed);
    const known = store.list().find((s) => skillSourceKey(s) === key);
    if (known)
      return result(
        requestId,
        false,
        `This source is already listed as ${known.label}.`,
      );
    const def: SkillSourceDef = {
      id,
      label: `${parsed.owner}/${parsed.repo}`,
      host: parsed.host,
      owner: parsed.owner,
      repo: parsed.repo,
      skillsPath: parsed.skillsPath,
      ...(parsed.branch ? { branch: parsed.branch } : {}),
      origin: scope,
    };
    const probe = await deps.catalog.probeSource(def);
    if (!probe.ok) return result(requestId, false, probe.message);
    await store.add(spec.trim(), scope);
    logInfo(LOG_SCOPE, `Added skill source ${def.label} (${scope})`);
    await refresh();
    const count = `${probe.skillCount} skill${probe.skillCount === 1 ? "" : "s"}`;
    deps.notify(`Added ${def.label}: ${count}`);
    deps.post(MessageType.SKILLS_OP_RESULT, {
      requestId,
      ok: true,
      message: `Added ${def.label}: ${count}`,
      sourceId: id,
    });
  };

  const removeSource = async (p: Record<string, unknown>): Promise<void> => {
    const { requestId, sourceId } = p;
    if (!isStr(requestId)) return;
    const store = deps.sourceStore;
    const info = isStr(sourceId)
      ? deps.catalog.sources().find((s) => s.id === sourceId && s.removable)
      : undefined;
    if (!store || !info)
      return result(requestId, false, "That source can't be removed.");
    const confirmed = await (deps.confirm?.(
      `Remove ${info.label} from your skill sources? Installed skills stay installed.`,
      "Remove",
    ) ?? Promise.resolve(false));
    if (!confirmed) return result(requestId, false, "Not removed.");
    if (!(await store.remove(info.id)))
      return result(requestId, false, "That source can't be removed.");
    logInfo(LOG_SCOPE, `Removed skill source ${info.label}`);
    deps.notify(`Removed ${info.label}`);
    result(requestId, true, `Removed ${info.label}`);
    postSnapshot();
    deps.changed?.();
  };

  return {
    /** Ask the webview to open its Add source dialog. */
    openAddSource: () => deps.post(MessageType.SKILLS_OPEN_ADD_SOURCE, {}),
    async handle(msg) {
      const payload = msg;
      const requestId = isStr(payload.requestId) ? payload.requestId : null;
      try {
        switch (msg.type) {
          case MessageType.SKILLS_READY: {
            const fetchedAt = deps.catalog.fetchedAt();
            if (fetchedAt === null || deps.now() - fetchedAt > STALE_AFTER_MS)
              return await refresh();
            return postSnapshot();
          }
          case MessageType.SKILLS_REFRESH:
            return await refresh();
          case MessageType.SKILLS_DETAIL_REQUEST:
            if (isStr(payload.skillId))
              deps.post(
                MessageType.SKILLS_DETAIL,
                await deps.catalog.getDetail(payload.skillId),
              );
            return;
          case MessageType.SKILLS_ADD:
            return await add(payload);
          case MessageType.SKILLS_UPDATE:
            return await update(payload);
          case MessageType.SKILLS_REMOVE:
            return remove(payload);
          case MessageType.SKILLS_ADD_SOURCE:
            return await addSource(payload);
          case MessageType.SKILLS_REMOVE_SOURCE:
            return await removeSource(payload);
          case MessageType.SKILLS_SET_FILTERS:
            return await deps.filterStore?.set(payload.filters);
          case MessageType.SKILLS_OPEN_URL:
            if (
              isStr(payload.url) &&
              isAllowedExternalLinkUrl(payload.url, ["https://"])
            )
              deps.openExternal(payload.url);
            return;
          case MessageType.SKILLS_SHOW_OUTPUT:
            return deps.showOutput();
          default:
            return;
        }
      } catch (err) {
        const text = err instanceof Error ? err.message : String(err);
        deps.log(`${String(msg.type)} failed: ${text}`);
        if (requestId) result(requestId, false, text);
      }
    },
  };
}

export function registerSkillsLibrary(context: vscode.ExtensionContext): void {
  let panel: vscode.WebviewPanel | undefined;
  let controller: SkillsLibraryController | undefined;
  let pendingAddSource = false;
  const open = (options?: { addSource?: boolean }): void => {
    if (!getExtensionConfig().skillsMarketplaceEnabled) return;
    const addSource = options?.addSource === true;
    if (panel) {
      panel.reveal();
      if (addSource) controller?.openAddSource();
      return;
    }
    pendingAddSource = addSource;
    const created = openFlowPanel(
      PANEL_VIEW_TYPE,
      "Skills Library",
      vscode.ViewColumn.Active,
      context.extensionUri,
      {
        retainContextWhenHidden: false,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, "dist")],
        onMessage: async (raw) => {
          const message = isObj(raw) ? raw : {};
          const active = controller;
          if (!active) return;
          if (message.type === MessageType.SKILLS_READY) {
            if (pendingAddSource) {
              pendingAddSource = false;
              active.openAddSource();
            }
          }
          await active.handle(message);
        },
      },
    );
    panel = created;
    created.webview.html = buildSkillsLibraryHtml(
      created.webview,
      context.extensionUri,
      getExtensionConfig().theme,
      getExtensionConfig().themePreset,
    );
    const skillsController = createSkillsLibraryController({
      catalog: getSkillCatalog(context),
      env: installerEnv,
      post: (type, payload) =>
        void postToWebview(created.webview, type, payload),
      openExternal: (url) => {
        void openExternalLinkUrl(url);
      },
      showOutput: () => getOutputChannel().show(true),
      notify: (text) => flashSuccess(text),
      log: (text) => logWarn(LOG_SCOPE, text),
      now: Date.now,
      changed: notifySkillCatalogChanged,
      sourceStore: settingsSourceStore,
      confirm: confirmModal,
      filterStore: createSkillsFilterStore(context),
    });
    controller = skillsController;
    created.onDidDispose(() => {
      panel = undefined;
      controller = undefined;
    });
  };

  context.subscriptions.push(
    vscode.commands.registerCommand(OPEN_SKILLS_LIBRARY_COMMAND, open),
  );
}
