/**
 * skillLibraryRuntime.ts — the one skills catalog per session (spec 162).
 *
 * The Skills Library panel and Flow Home share it: Home reads the cache and
 * never starts a fetch; the panel refreshes and fires `onSkillCatalogChange`
 * after a refresh, install or remove so Home re-renders.
 */

import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import {
  getExtensionConfig,
  inspectExtensionConfigValue,
  updateExtensionConfigValueAt,
} from "../config/extensionConfig";
import { logInfo, logWarn } from "../core/logger";
import { createGhClient, defaultGhRunner } from "./githubCli";
import { BUILT_IN_SKILL_SOURCES, SkillCatalog } from "./skillCatalog";
import type { SkillSourceDef } from "./skillMetadata";
import {
  customSkillSourceId,
  parseSkillSourceSpec,
  skillSourceKey,
} from "../shared/skillSourceSpec";
import { compareVersions, type InstalledSkill } from "../shared/skillsLibrary";
import { listInstalledSkills, type InstallerEnv } from "./skillInstaller";

const LOG_SCOPE = "[Flow][Skills]";
const SOURCES_KEY = "skills.sources";

let catalog: SkillCatalog | undefined;
const changed = new vscode.EventEmitter<void>();

/** Fires after the catalog was refreshed or the installed set changed. */
export const onSkillCatalogChange = changed.event;

export function notifySkillCatalogChanged(): void {
  changed.fire();
}

export function installerEnv(): InstallerEnv {
  const homeDir = os.homedir();
  return {
    homeDir,
    workspaceFolders: (vscode.workspace.workspaceFolders ?? [])
      .filter((f) => f.uri.scheme === "file")
      .map((f) => ({
        uri: f.uri.toString(),
        name: f.name,
        fsPath: f.uri.fsPath,
      })),
    skillFoldersSetting: getExtensionConfig().agentMarkdownSkillFolders,
  };
}

const warnedSpecs = new Set<string>();

function specList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string")
    : [];
}

function parseCustom(
  specs: string[],
  origin: "workspace" | "user",
): SkillSourceDef[] {
  return specs.flatMap((spec) => {
    const parsed = parseSkillSourceSpec(spec);
    if ("error" in parsed) {
      if (!warnedSpecs.has(spec)) {
        warnedSpecs.add(spec);
        logWarn(LOG_SCOPE, `Skipping skill source "${spec}": ${parsed.error}`);
      }
      return [];
    }
    return [
      {
        id: customSkillSourceId(parsed),
        label: `${parsed.owner}/${parsed.repo}`,
        host: parsed.host,
        owner: parsed.owner,
        repo: parsed.repo,
        skillsPath: parsed.skillsPath,
        ...(parsed.branch ? { branch: parsed.branch } : {}),
        origin,
      },
    ];
  });
}

/** Restricted Mode: workspace-level sources are not read. */
export function workspaceSourcesRestricted(): boolean {
  return vscode.workspace.isTrusted === false;
}

/** Whether Restricted Mode is hiding sources a workspace defines. */
export function hasIgnoredWorkspaceSources(): boolean {
  return (
    workspaceSourcesRestricted() &&
    specList(inspectExtensionConfigValue(SOURCES_KEY)?.workspaceValue).length >
      0
  );
}

/**
 * Built-ins, trusted-workspace sources, then user sources; de-duplicated by
 * host/owner/repo/path, first wins.
 */
export function skillSources(): SkillSourceDef[] {
  const inspected = inspectExtensionConfigValue(SOURCES_KEY);
  const workspace = workspaceSourcesRestricted()
    ? []
    : parseCustom(specList(inspected?.workspaceValue), "workspace");
  const user = parseCustom(specList(inspected?.globalValue), "user");
  const seen = new Set<string>();
  return [...BUILT_IN_SKILL_SOURCES, ...workspace, ...user].filter((s) => {
    const key = skillSourceKey(s);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Remove a custom source from the setting level that defines it. Returns
 * false when the id is not a removable user or workspace source.
 */
export async function removeCustomSkillSource(
  sourceId: string,
): Promise<boolean> {
  const inspected = inspectExtensionConfigValue(SOURCES_KEY);
  const levels = [
    {
      skip: workspaceSourcesRestricted(),
      target: "workspace",
      specs: specList(inspected?.workspaceValue),
    },
    {
      skip: false,
      target: "global",
      specs: specList(inspected?.globalValue),
    },
  ] as const;
  for (const level of levels) {
    if (level.skip) continue;
    const kept = level.specs.filter((spec) => {
      const parsed = parseSkillSourceSpec(spec);
      return "error" in parsed || customSkillSourceId(parsed) !== sourceId;
    });
    if (kept.length === level.specs.length) continue;
    await updateExtensionConfigValueAt(
      SOURCES_KEY,
      kept.length ? kept : undefined,
      level.target,
    );
    return true;
  }
  return false;
}

/**
 * Append a custom source spec at the chosen settings level. A duplicate spec
 * at that level is not written twice.
 */
export async function addCustomSkillSource(
  spec: string,
  scope: "workspace" | "user",
): Promise<void> {
  const inspected = inspectExtensionConfigValue(SOURCES_KEY);
  const current = specList(
    scope === "workspace" ? inspected?.workspaceValue : inspected?.globalValue,
  );
  if (current.includes(spec)) return;
  await updateExtensionConfigValueAt(
    SOURCES_KEY,
    [...current, spec],
    scope === "workspace" ? "workspace" : "global",
  );
}

/** Installed skills, flagging Flow-managed ones with a newer catalog version. */
export function listInstalledWithUpdates(
  env: InstallerEnv,
  latestVersion: (skillId: string) => string | null | undefined,
): InstalledSkill[] {
  return listInstalledSkills(env).map((s) => {
    const latest = s.skillId ? latestVersion(s.skillId) : null;
    const newer =
      s.managedBy === "flow" &&
      latest &&
      s.version &&
      compareVersions(latest, s.version) > 0;
    return newer ? { ...s, updateAvailable: latest } : s;
  });
}

export function getSkillCatalog(
  context: vscode.ExtensionContext,
): SkillCatalog {
  catalog ??= new SkillCatalog({
    cacheFile: path.join(
      context.globalStorageUri.fsPath,
      "skills-catalog.json",
    ),
    sources: skillSources,
    ghFor: (host) =>
      createGhClient(
        host,
        defaultGhRunner((line) => logInfo(LOG_SCOPE, line)),
      ),
  });
  return catalog;
}

/** The catalog if the library created it this session (Home never creates one). */
export function peekSkillCatalog(): SkillCatalog | undefined {
  return catalog;
}

/** Test seam: forget the singleton. */
export function resetSkillCatalogForTests(): void {
  catalog = undefined;
}
