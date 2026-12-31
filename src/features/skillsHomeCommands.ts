/**
 * skillsHomeCommands.ts: the commands behind the Skills tab of Flow Home
 * (spec 162): update all, add/remove a source, sign in, request access, open
 * the installed view and refresh the catalog. Each is a thin step over the
 * skills library controller or the catalog cache.
 */

import * as vscode from "vscode";
import { MessageType } from "../shared/messageTypes";
import { SKILLS_COMMANDS } from "../shared/skillCommands";
import { logInfo, logWarn, getOutputChannel } from "../core/logger";
import {
  getSkillCatalog,
  installerEnv,
  listInstalledWithUpdates,
  notifySkillCatalogChanged,
  removeCustomSkillSource,
} from "../services/skillLibraryRuntime";
import { getExtensionConfig, SECTION } from "../config/extensionConfig";
import { confirmModal, showError, flashSuccess } from "./notifications";
import {
  createSkillsLibraryController,
  OPEN_SKILLS_LIBRARY_COMMAND,
} from "./skillsLibraryPanel";

const LOG_SCOPE = "[Flow][Skills]";
/** A host name safe to pass to a shell: letters, digits, dots and dashes. */
const SAFE_HOST = /^[A-Za-z0-9.-]+$/;

/** Updates every Flow-managed skill that has a newer catalog version. */
async function updateAll(context: vscode.ExtensionContext): Promise<void> {
  if (!getExtensionConfig().skillsMarketplaceEnabled) return;
  const catalog = getSkillCatalog(context);
  const stale = listInstalledWithUpdates(
    installerEnv(),
    (id) => catalog.findSkill(id)?.version,
  ).filter((s) => s.managedBy === "flow" && s.updateAvailable);
  if (!stale.length) {
    flashSuccess("All installed skills are up to date.");
    return;
  }
  const controller = createSkillsLibraryController({
    catalog,
    env: installerEnv,
    post: () => undefined,
    openExternal: (url) => void vscode.env.openExternal(vscode.Uri.parse(url)),
    showOutput: () => getOutputChannel().show(true),
    notify: (text) => flashSuccess(text),
    log: (text) => logWarn(LOG_SCOPE, text),
    now: Date.now,
    changed: notifySkillCatalogChanged,
  });
  for (const skill of stale) {
    await controller.handle({
      type: MessageType.SKILLS_UPDATE,
      requestId: `home-update:${skill.id}`,
      installedId: skill.id,
    });
  }
}

async function refresh(context: vscode.ExtensionContext): Promise<void> {
  if (!getExtensionConfig().skillsMarketplaceEnabled) return;
  try {
    await getSkillCatalog(context).refresh();
  } catch (err) {
    void showError(err, "Couldn't refresh skill sources");
  }
  notifySkillCatalogChanged();
}

function signIn(host: unknown): void {
  if (!getExtensionConfig().skillsMarketplaceEnabled) return;
  if (typeof host !== "string" || !SAFE_HOST.test(host)) return;
  const terminal = vscode.window.createTerminal({
    name: `GitHub sign-in (${host})`,
  });
  terminal.show();
  terminal.sendText(`gh auth login --hostname ${host}`);
}

function requestAccess(url: unknown): void {
  if (!getExtensionConfig().skillsMarketplaceEnabled) return;
  if (typeof url === "string" && /^https:\/\//i.test(url))
    void vscode.env.openExternal(vscode.Uri.parse(url));
}

export function registerSkillsHomeCommands(
  context: vscode.ExtensionContext,
): void {
  const openLibrary = (): Thenable<unknown> | undefined =>
    getExtensionConfig().skillsMarketplaceEnabled
      ? vscode.commands.executeCommand(OPEN_SKILLS_LIBRARY_COMMAND)
      : undefined;
  const { registerCommand } = vscode.commands;

  context.subscriptions.push(
    registerCommand(SKILLS_COMMANDS.updateAll, () => updateAll(context)),
    registerCommand(SKILLS_COMMANDS.refresh, () => refresh(context)),
    registerCommand(SKILLS_COMMANDS.signIn, signIn),
    registerCommand(SKILLS_COMMANDS.requestAccess, requestAccess),
    // The Installed view filter argument arrives with the library's filter
    // state (Increment 5); until then the library opens unfiltered.
    registerCommand(SKILLS_COMMANDS.openInstalled, openLibrary),
    // The library opens with its Add source dialog (one dialog, one validator).
    registerCommand(SKILLS_COMMANDS.addSource, () =>
      getExtensionConfig().skillsMarketplaceEnabled
        ? vscode.commands.executeCommand(OPEN_SKILLS_LIBRARY_COMMAND, {
            addSource: true,
          })
        : undefined,
    ),
    registerCommand(SKILLS_COMMANDS.removeSource, removeSource),
    // A sources edit (dialog, settings.json, trust change) re-renders Home.
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration(`${SECTION}.skills.sources`)) {
        notifySkillCatalogChanged();
      }
    }),
    vscode.workspace.onDidGrantWorkspaceTrust(() =>
      notifySkillCatalogChanged(),
    ),
  );
}

/** Removes a user or workspace source from the setting level that defines it. */
export async function removeSource(sourceId: unknown): Promise<void> {
  if (!getExtensionConfig().skillsMarketplaceEnabled) return;
  if (typeof sourceId !== "string" || !sourceId.startsWith("custom:")) {
    logInfo(LOG_SCOPE, `Ignored remove for source ${String(sourceId)}`);
    return;
  }
  const label = sourceId.slice("custom:".length).split("/").slice(1, 3);
  const confirmed = await confirmModal(
    `Remove ${label.join("/")} from your skill sources? Installed skills stay installed.`,
    "Remove",
  );
  if (!confirmed) return;
  try {
    if (!(await removeCustomSkillSource(sourceId))) {
      logInfo(LOG_SCOPE, `No removable source ${sourceId}`);
      return;
    }
  } catch (err) {
    void showError(err, "Couldn't remove the skill source");
    return;
  }
  notifySkillCatalogChanged();
}
