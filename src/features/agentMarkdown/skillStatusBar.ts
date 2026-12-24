/**
 * skillStatusBar.ts — agent skill and Markdown problem state for the Writing
 * status bar item (`flow.status.writing`) and the Writing view (spec 125),
 * and the `flow.agentMarkdown.addSkill` command (spec 120,
 * generalised to every bundled skill by spec 159).
 *
 * The bundled skills come from `dist/skills/` (`src/services/bundledSkills.ts`).
 * For the active file inside a workspace folder it publishes the skill
 * recommended for that file type (`flow-skill.json` `recommendFor`) and
 * whether a configured skill folder (`agentMarkdown.skillFolders`) is
 * missing it or holds an outdated copy, plus how many `flow-markdown` syntax
 * problems the note has. "Add <label>" writes `<folder>/<name>/…` into every
 * configured folder of that workspace folder, never touching a skill whose
 * generated marker was removed (`user-owned`). With no skill name the
 * command offers a quick pick of every bundled skill.
 *
 * Feedback follows DESIGN.md § 8.1 / ADR 0010: transient
 * `setStatusBarMessage` / `flashSuccess` on success + `logInfo` per path;
 * `logError` (toast with "Show Output") on failure.
 */

import * as vscode from "vscode";
import {
  classifyInstalledSkill,
  loadBundledSkills,
  recommendedSkill,
  renderSkillFiles,
  sortSkills,
  type BundledSkill,
  type SkillState,
} from "../../services/bundledSkills";
import {
  getExtensionConfig,
  onConfigChange,
} from "../../config/extensionConfig";
import { logError, logInfo, logWarn } from "../../core/logger";
import { toErrorMessage } from "../../shared/errorUtils";
import { DIAGNOSTIC_SOURCE, isMarkdownFileUri } from "./diagnostics";
import {
  updateFlowStatus,
  type SkillSummary,
} from "../../services/flowStatusState";
import { PRODUCT } from "../../shared/productIdentity";
import { flashSuccess } from "../notifications";
import {
  folderSegments,
  isSafeRelativeFolder,
  parseSkillFolders,
} from "../../shared/skillFolders";

import {
  ADD_SKILL_COMMAND,
  ADD_PRESENTATION_SKILL_COMMAND,
} from "../../shared/skillCommands";

export { ADD_SKILL_COMMAND, ADD_PRESENTATION_SKILL_COMMAND };

const LOG_SCOPE = "[Flow][AgentMarkdown]";

// ── Pure helpers (exported for unit tests) ──────────────────────────────

export { parseSkillFolders, isSafeRelativeFolder, folderSegments };

/** Display path of a skill directory, e.g. `.opencode/skills/flow-markdown`. */
export function skillDisplayPath(folder: string, name: string): string {
  return [...folderSegments(folder), name].join("/");
}

/**
 * Pure skill summary: "missing" when any folder is missing the skill,
 * "outdated" when none is missing but one is outdated, else "current".
 */
export function computeSkillSummary(
  states: readonly SkillState[],
): Exclude<SkillSummary, "not-applicable"> {
  if (states.includes("missing")) return "missing";
  if (states.includes("outdated")) return "outdated";
  return "current";
}

/** Quick-pick description of a skill's state across the configured folders. */
export function describeSkillStates(states: readonly SkillState[]): string {
  if (states.length > 0 && states.every((s) => s === "user-owned")) {
    return "Customised by your team";
  }
  const summary = computeSkillSummary(states);
  if (summary === "missing" || states.length === 0) return "Not added";
  if (summary === "outdated") return "Update available";
  return "Up to date";
}

/** Pure: `flow-markdown` problems among a document's diagnostics. */
export function countMarkdownProblems(
  diagnostics: readonly vscode.Diagnostic[],
): number {
  return diagnostics.filter((d) => d.source === DIAGNOSTIC_SOURCE).length;
}

/**
 * The active document's URI: the active tab's input (the Flow custom
 * editor has no `activeTextEditor`), falling back to `activeTextEditor`.
 */
export function getActiveDocumentUri(): vscode.Uri | undefined {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (
    input instanceof vscode.TabInputText ||
    input instanceof vscode.TabInputCustom
  ) {
    return input.uri;
  }
  return vscode.window.activeTextEditor?.document.uri;
}

function skillDirUri(
  workspaceFolder: vscode.WorkspaceFolder,
  folder: string,
  name: string,
): vscode.Uri {
  return vscode.Uri.joinPath(
    workspaceFolder.uri,
    ...folderSegments(folder),
    name,
  );
}

async function readText(uri: vscode.Uri): Promise<string | undefined> {
  try {
    const bytes = await vscode.workspace.fs.readFile(uri);
    return new TextDecoder("utf-8").decode(bytes);
  } catch {
    return undefined;
  }
}

function classifyIn(skill: BundledSkill, dir: vscode.Uri): Promise<SkillState> {
  return classifyInstalledSkill(skill, (rel) =>
    readText(vscode.Uri.joinPath(dir, ...rel.split("/"))),
  );
}

/** Classify `skill` in every safe configured folder of `workspaceFolder`. */
export async function getSkillStates(
  workspaceFolder: vscode.WorkspaceFolder,
  folders: readonly string[],
  skill: BundledSkill,
): Promise<SkillState[]> {
  return Promise.all(
    folders
      .filter(isSafeRelativeFolder)
      .map((folder) =>
        classifyIn(skill, skillDirUri(workspaceFolder, folder, skill.name)),
      ),
  );
}

interface SkillTarget {
  workspaceFolder: vscode.WorkspaceFolder;
  folders: string[];
}

interface SkillPickItem extends vscode.QuickPickItem {
  skill: BundledSkill;
}

// ── Writing state publisher + command ───────────────────────────────────

export class MarkdownSkillStatusBar implements vscode.Disposable {
  private readonly disposables: vscode.Disposable[] = [];
  /** Guards against an older, slower refresh overwriting a newer one. */
  private refreshSeq = 0;
  private readonly catalog: Promise<BundledSkill[]>;

  /** `skillsDir`: the bundled catalog, `getBundledSkillsDir(extensionPath)`. */
  constructor(
    private readonly extensionVersion: string,
    skillsDir: string,
  ) {
    this.catalog = loadBundledSkills(skillsDir).then(({ skills, problems }) => {
      for (const problem of problems) {
        if (skills.length === 0) logError(LOG_SCOPE, problem);
        else logWarn(LOG_SCOPE, problem);
      }
      return skills;
    });
    const watcher = vscode.workspace.createFileSystemWatcher("**/SKILL.md");
    const refresh = () => void this.refresh();
    const refreshProblems = () => this.publishProblems();
    this.disposables.push(
      watcher,
      watcher.onDidCreate(refresh),
      watcher.onDidChange(refresh),
      watcher.onDidDelete(refresh),
      vscode.commands.registerCommand(ADD_SKILL_COMMAND, (name?: unknown) =>
        this.addSkill(name),
      ),
      vscode.commands.registerCommand(ADD_PRESENTATION_SKILL_COMMAND, () =>
        this.addSkill("flow-presentation"),
      ),
      vscode.window.onDidChangeActiveTextEditor(refresh),
      vscode.window.tabGroups.onDidChangeTabs(refresh),
      vscode.languages.onDidChangeDiagnostics(refreshProblems),
      onConfigChange(refresh),
    );
  }

  /** Publish the active note's `flow-markdown` problem count. */
  publishProblems(): void {
    const uri = getActiveDocumentUri();
    updateFlowStatus("writing", {
      markdownValidationEnabled:
        getExtensionConfig().agentMarkdownValidationEnabled,
      markdownProblems:
        uri && isMarkdownFileUri(uri)
          ? countMarkdownProblems(vscode.languages.getDiagnostics(uri))
          : 0,
    });
  }

  /** Recompute the recommended skill's state and the problem count. */
  async refresh(): Promise<void> {
    const seq = ++this.refreshSeq;
    this.publishProblems();
    const uri = getActiveDocumentUri();
    const workspaceFolder =
      uri?.scheme === "file"
        ? vscode.workspace.getWorkspaceFolder(uri)
        : undefined;
    const folders = parseSkillFolders(
      getExtensionConfig().agentMarkdownSkillFolders,
    );
    const skill =
      uri && workspaceFolder && folders.length > 0
        ? recommendedSkill(await this.catalog, uri.path)
        : undefined;
    if (seq !== this.refreshSeq) return;
    if (!workspaceFolder || !skill) {
      updateFlowStatus("writing", {
        skill: "not-applicable",
        skillName: "",
        skillLabel: "",
      });
      return;
    }
    const states = await getSkillStates(workspaceFolder, folders, skill);
    if (seq !== this.refreshSeq) return;
    updateFlowStatus("writing", {
      skill: computeSkillSummary(states),
      skillName: skill.name,
      skillLabel: skill.label,
    });
  }

  /**
   * Write or update a bundled skill in every configured folder, then
   * refresh. A string `name` picks the skill; anything else (the palette
   * passes nothing) opens a quick pick.
   */
  async addSkill(name?: unknown): Promise<void> {
    const skills = await this.catalog;
    if (typeof name === "string") {
      const skill = skills.find((s) => s.name === name);
      if (!skill) {
        logError(
          LOG_SCOPE,
          `Can't add the skill "${name}": it isn't bundled with this version of ${PRODUCT.shortName}.`,
        );
        return;
      }
      const target = this.resolveTarget(skill.label);
      if (target) await this.writeSkill(skill, target);
      return;
    }
    const target = this.resolveTarget("agent skill");
    if (!target) return;
    const skill = await this.pickSkill(skills, target);
    if (skill) await this.writeSkill(skill, target);
  }

  /** The workspace folder (active file's, else the first) and the configured folders. */
  private resolveTarget(label: string): SkillTarget | undefined {
    const activeUri = getActiveDocumentUri();
    const workspaceFolder =
      (activeUri
        ? vscode.workspace.getWorkspaceFolder(activeUri)
        : undefined) ?? vscode.workspace.workspaceFolders?.[0];
    if (!workspaceFolder) {
      logError(
        LOG_SCOPE,
        `Can't add the ${label}: no workspace folder is open.`,
      );
      return undefined;
    }
    const folders = parseSkillFolders(
      getExtensionConfig().agentMarkdownSkillFolders,
    );
    if (folders.length === 0) {
      logError(
        LOG_SCOPE,
        `Can't add the ${label}: the ${PRODUCT.shortName} 'Skill Folders' setting (agentMarkdown.skillFolders) is empty.`,
      );
      return undefined;
    }
    return { workspaceFolder, folders };
  }

  private async pickSkill(
    skills: readonly BundledSkill[],
    { workspaceFolder, folders }: SkillTarget,
  ): Promise<BundledSkill | undefined> {
    if (skills.length === 0) {
      logError(
        LOG_SCOPE,
        `No agent skills are bundled with this build of ${PRODUCT.shortName}.`,
      );
      return undefined;
    }
    const items: SkillPickItem[] = await Promise.all(
      sortSkills(skills).map(async (skill) => ({
        label: skill.label,
        description: describeSkillStates(
          await getSkillStates(workspaceFolder, folders, skill),
        ),
        detail: skill.description,
        skill,
      })),
    );
    const picked = await vscode.window.showQuickPick(items, {
      title: "Add agent skill to repository",
      placeHolder: `Writes into ${folders.join(", ")}`,
      matchOnDescription: true,
      matchOnDetail: true,
    });
    return picked?.skill;
  }

  private async writeSkill(
    skill: BundledSkill,
    { workspaceFolder, folders }: SkillTarget,
  ): Promise<void> {
    const encoder = new TextEncoder();
    const files = renderSkillFiles(skill, this.extensionVersion);
    const written: string[] = [];
    let failed = false;
    let current = 0;
    for (const folder of folders) {
      if (!isSafeRelativeFolder(folder)) {
        logWarn(
          LOG_SCOPE,
          `Skipped skill folder "${folder}": it must be a workspace-relative path without "..".`,
        );
        continue;
      }
      const displayPath = skillDisplayPath(folder, skill.name);
      const dir = skillDirUri(workspaceFolder, folder, skill.name);
      const state = await classifyIn(skill, dir);
      if (state === "user-owned") {
        logInfo(
          LOG_SCOPE,
          `Left ${displayPath} untouched: its SKILL.md has no generated-by marker (customised by the team).`,
        );
        continue;
      }
      if (state === "current") {
        current++;
        continue;
      }
      try {
        await vscode.workspace.fs.createDirectory(dir);
        for (const file of files) {
          const segments = file.path.split("/");
          if (segments.length > 1) {
            await vscode.workspace.fs.createDirectory(
              vscode.Uri.joinPath(dir, ...segments.slice(0, -1)),
            );
          }
          const fileUri = vscode.Uri.joinPath(dir, ...segments);
          await vscode.workspace.fs.writeFile(
            fileUri,
            encoder.encode(file.content),
          );
          logInfo(LOG_SCOPE, `Wrote ${skill.label} file ${fileUri.fsPath}`);
        }
        written.push(displayPath);
      } catch (err) {
        failed = true;
        logError(
          LOG_SCOPE,
          `Failed to write the ${skill.label} to ${displayPath}: ${toErrorMessage(err)}`,
        );
      }
    }

    if (written.length > 0) {
      flashSuccess(`${skill.label} added to ${written.join(", ")}`);
    } else if (!failed) {
      vscode.window.setStatusBarMessage(
        current > 0
          ? `$(check) ${skill.label} is already up to date`
          : `$(info) ${skill.label} left as is: your team customised it`,
        3000,
      );
    }
    await this.refresh();
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}
