/**
 * Spec 159: loads the bundled skills from the repo's `skills/` folder (the
 * source of `dist/skills/`) for tests, synchronously.
 */
import * as fs from "fs";
import * as path from "path";
import {
  classifyInstalledSkill,
  parseBundledSkill,
  renderSkillFile,
  type BundledSkill,
  type SkillState,
} from "../../services/bundledSkills";

export const REPO_ROOT = path.resolve(__dirname, "../../..");
export const REPO_SKILLS_DIR = path.join(REPO_ROOT, "skills");

/** Every file of a folder keyed by `/`-separated relative path. */
export function readTreeSync(
  root: string,
  dir = "",
  out = new Map<string, string>(),
): Map<string, string> {
  for (const entry of fs.readdirSync(path.join(root, dir), {
    withFileTypes: true,
  })) {
    if (entry.name.startsWith(".")) continue;
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) readTreeSync(root, rel, out);
    else out.set(rel, fs.readFileSync(path.join(root, rel), "utf8"));
  }
  return out;
}

export function loadRepoSkill(name: string): BundledSkill {
  return parseBundledSkill(
    name,
    readTreeSync(path.join(REPO_SKILLS_DIR, name)),
  );
}

/** The rendered `SKILL.md` a repository receives. */
export function renderRepoSkill(name: string, version = "1.0.0"): string {
  return renderSkillFile(loadRepoSkill(name), version);
}

/**
 * Classifies an installed `SKILL.md` text; the skill's extra files are read
 * from `extra` when given, otherwise as installed unchanged.
 */
export function classifySkillText(
  skill: BundledSkill,
  text: string | undefined,
  extra?: ReadonlyMap<string, string>,
): Promise<SkillState> {
  return classifyInstalledSkill(skill, async (rel) =>
    rel === "SKILL.md"
      ? text
      : extra
        ? extra.get(rel)
        : skill.files.find((f) => f.path === rel)?.content,
  );
}
