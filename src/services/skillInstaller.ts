/**
 * skillInstaller.ts — where skills go and how they're written (spec 157).
 *
 * Workspace target: the first safe folder in `agentMarkdown.skillFolders`
 * (default `.opencode/skills`), which OpenCode reads. Global target: the
 * per-user OpenCode skills folder.
 *
 * Adding is all-or-nothing: every target's copy is written to a hidden
 * temp folder first, with `.flow-source.json` written last; only when every
 * copy is complete are they renamed into place. A folder Flow didn't add
 * (no `.flow-source.json`) is only replaced after the user confirms.
 * Copies, never symlinks (Windows). No `vscode` import.
 */

import * as fs from "fs";
import * as path from "path";
import { randomBytes } from "crypto";
import {
  PROVENANCE_FILE,
  isSafeSkillName,
  type GlobalTarget,
  type InstalledSkill,
  type SkillProvenance,
  type WorkspaceTarget,
} from "../shared/skillsLibrary";
import type { SkillAddTarget } from "../shared/payloads/skillsPayloads";
import {
  folderSegments,
  isSafeRelativeFolder,
  parseSkillFolders,
} from "../shared/skillFolders";

/** Per-user skill folders, relative to the home folder. */
export const GLOBAL_SKILL_FOLDERS = [
  { id: "opencode", segments: [".config", "opencode", "skills"] },
] as const;

/** Flow's own generated Markdown skill (spec 120), managed by the Writing view. */
const BUILT_IN_SKILL = "flow-markdown";
const DEFAULT_WORKSPACE_FOLDER = ".opencode/skills";

export interface InstallerEnv {
  homeDir: string;
  workspaceFolders: Array<{ uri: string; name: string; fsPath: string }>;
  /** Raw `agentMarkdown.skillFolders` value. */
  skillFoldersSetting: string;
}

function workspaceSkillFolders(env: InstallerEnv): string[] {
  const safe = parseSkillFolders(env.skillFoldersSetting).filter(
    isSafeRelativeFolder,
  );
  return safe.length > 0 ? safe : [DEFAULT_WORKSPACE_FOLDER];
}

const display = (folder: string): string => folderSegments(folder).join("/");

function isDir(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

export function workspaceTargets(env: InstallerEnv): WorkspaceTarget[] {
  const folder = workspaceSkillFolders(env)[0];
  return env.workspaceFolders.map((ws) => ({
    uri: ws.uri,
    name: ws.name,
    skillFolder: display(folder),
    harnessPresent: isDir(path.join(ws.fsPath, "core", "harness")),
  }));
}

/** `exists`: OpenCode's config folder (`~/.config/opencode`) is there. */
export function globalTargets(env: InstallerEnv): GlobalTarget[] {
  return GLOBAL_SKILL_FOLDERS.map((g) => ({
    id: g.id,
    label: `~/${g.segments.join("/")}`,
    exists: isDir(path.join(env.homeDir, ...g.segments.slice(0, -1))),
  }));
}

/** Absolute parent folders for an add request; throws for unknown targets. */
export function resolveTargetDirs(
  target: SkillAddTarget,
  env: InstallerEnv,
): string[] {
  if (target.kind === "workspace") {
    const ws = env.workspaceFolders.find((w) => w.uri === target.workspaceUri);
    if (!ws) throw new Error("That workspace folder isn't open.");
    return [
      path.join(ws.fsPath, ...folderSegments(workspaceSkillFolders(env)[0])),
    ];
  }
  return GLOBAL_SKILL_FOLDERS.filter((g) =>
    target.folderIds.includes(g.id),
  ).map((g) => path.join(env.homeDir, ...g.segments));
}

export interface InstallRequest {
  name: string;
  files: Array<{ path: string; content: Buffer }>;
  provenance: SkillProvenance;
  parentDirs: string[];
  /** The user confirmed replacing folders Flow didn't add. */
  replace: boolean;
}

export type InstallResult =
  { ok: true; written: string[] } | { ok: false; conflicts: string[] };

function readProvenance(dir: string): SkillProvenance | null {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(dir, PROVENANCE_FILE), "utf8"),
    ) as SkillProvenance;
    return parsed && parsed.schema === 1 && typeof parsed.skillId === "string"
      ? parsed
      : null;
  } catch {
    return null;
  }
}

/** Resolve a skill-relative file path, refusing anything that leaves `root`. */
function safeJoin(root: string, rel: string): string {
  const parts = rel.split(/[\\/]/).filter((p) => p !== "" && p !== ".");
  if (
    parts.length === 0 ||
    parts.includes("..") ||
    path.isAbsolute(rel) ||
    /^[a-zA-Z]:/.test(rel)
  ) {
    throw new Error(`Unsafe path in skill: ${rel}`);
  }
  return path.join(root, ...parts);
}

const tempName = (name: string, kind: string): string =>
  `.${name}.flow-${kind}-${randomBytes(4).toString("hex")}`;

export function installSkill(req: InstallRequest): InstallResult {
  if (!isSafeSkillName(req.name))
    throw new Error(`Unsafe skill name: ${req.name}`);
  const dests = req.parentDirs.map((dir) => path.join(dir, req.name));
  const conflicts = dests.filter((d) => fs.existsSync(d) && !readProvenance(d));
  if (conflicts.length > 0 && !req.replace) return { ok: false, conflicts };

  // Phase 1: write complete copies into temp folders beside each target.
  const temps: string[] = [];
  try {
    for (const parent of req.parentDirs) {
      fs.mkdirSync(parent, { recursive: true });
      const tmp = path.join(parent, tempName(req.name, "tmp"));
      temps.push(tmp);
      fs.mkdirSync(tmp);
      for (const file of req.files) {
        const target = safeJoin(tmp, file.path);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, file.content);
      }
      fs.writeFileSync(
        path.join(tmp, PROVENANCE_FILE),
        `${JSON.stringify(req.provenance, null, 2)}\n`,
      );
    }
  } catch (err) {
    for (const tmp of temps) fs.rmSync(tmp, { recursive: true, force: true });
    throw err;
  }

  // Phase 2: swap each copy into place, keeping the old folder until done.
  dests.forEach((dest, i) => {
    let old: string | null = null;
    if (fs.existsSync(dest)) {
      old = path.join(path.dirname(dest), tempName(req.name, "old"));
      fs.renameSync(dest, old);
    }
    try {
      fs.renameSync(temps[i], dest);
    } catch (err) {
      if (old) fs.renameSync(old, dest);
      for (const tmp of temps.slice(i))
        fs.rmSync(tmp, { recursive: true, force: true });
      throw err;
    }
    if (old) fs.rmSync(old, { recursive: true, force: true });
  });
  return { ok: true, written: dests };
}

interface ScanRoot {
  dir: string;
  location: InstalledSkill["location"];
  label: string;
}

function scanRoots(env: InstallerEnv): ScanRoot[] {
  const roots: ScanRoot[] = [];
  for (const ws of env.workspaceFolders) {
    for (const folder of workspaceSkillFolders(env)) {
      const label =
        env.workspaceFolders.length > 1
          ? `${ws.name}/${display(folder)}`
          : display(folder);
      roots.push({
        dir: path.join(ws.fsPath, ...folderSegments(folder)),
        location: "workspace",
        label,
      });
    }
  }
  for (const g of GLOBAL_SKILL_FOLDERS) {
    roots.push({
      dir: path.join(env.homeDir, ...g.segments),
      location: "global",
      label: `~/${g.segments.join("/")}`,
    });
  }
  return roots;
}

/** Every skill folder (one holding a SKILL.md) in the workspace and global folders. */
export function listInstalledSkills(env: InstallerEnv): InstalledSkill[] {
  const seen = new Set<string>();
  const out: InstalledSkill[] = [];
  for (const root of scanRoots(env)) {
    let names: string[];
    try {
      names = fs.readdirSync(root.dir);
    } catch {
      continue;
    }
    for (const name of names.sort()) {
      const dir = path.join(root.dir, name);
      if (
        name.startsWith(".") ||
        seen.has(dir) ||
        !fs.existsSync(path.join(dir, "SKILL.md"))
      )
        continue;
      seen.add(dir);
      const provenance = readProvenance(dir);
      out.push({
        id: dir,
        name,
        location: root.location,
        folderLabel: root.label,
        managedBy: provenance
          ? "flow"
          : name === BUILT_IN_SKILL
            ? "flow-builtin"
            : "unknown",
        skillId: provenance?.skillId ?? null,
        version: provenance?.version ?? null,
        updateAvailable: null,
      });
    }
  }
  return out;
}

/** Provenance of an installed skill Flow added; throws for anything else. */
export function flowInstalledProvenance(
  installedId: string,
  env: InstallerEnv,
): SkillProvenance {
  const entry = listInstalledSkills(env).find((s) => s.id === installedId);
  const provenance = entry && readProvenance(entry.id);
  if (!entry || entry.managedBy !== "flow" || !provenance) {
    throw new Error(
      "That skill was not added by Flow, so Flow won't change it.",
    );
  }
  return provenance;
}

/** Delete a skill folder Flow added. Refuses any other path. */
export function removeSkill(installedId: string, env: InstallerEnv): void {
  flowInstalledProvenance(installedId, env);
  fs.rmSync(installedId, { recursive: true, force: true });
}
