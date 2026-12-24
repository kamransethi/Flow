/**
 * skillSourceSpec.ts — parse and format custom skill source specs (spec 162).
 *
 * A spec is `[host/]owner/repo[/path][#branch]`, stored as one string per
 * source in `flow.skills.sources`. Pure: used by the host and
 * the webview, so the dialog and the setting share one validator.
 */

export const DEFAULT_SKILL_SOURCE_HOST = "github.com";
export const DEFAULT_SKILLS_PATH = "skills";

export interface ParsedSkillSource {
  host: string;
  owner: string;
  repo: string;
  skillsPath: string;
  /** The repo's default branch when absent. */
  branch?: string;
}

export interface SkillSourceSpecError {
  error: string;
}

const OWNER = /^[A-Za-z0-9-]{1,39}$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
const PATH_SEGMENT = /^[A-Za-z0-9._-]+$/;
const BRANCH = /^[A-Za-z0-9._/-]{1,100}$/;
const HOST = /^[A-Za-z0-9.-]+$/;

const fail = (error: string): SkillSourceSpecError => ({ error });

function build(
  host: string,
  segments: string[],
  branch: string | undefined,
): ParsedSkillSource | SkillSourceSpecError {
  if (!HOST.test(host)) return fail("Host is not valid.");
  const [owner, repo, ...pathSegments] = segments;
  if (!owner || !repo) return fail("Use owner/repo.");
  if (!OWNER.test(owner)) return fail("Owner is not valid.");
  if (!REPO.test(repo) || repo === "." || repo === "..") {
    return fail("Repository is not valid.");
  }
  if (
    pathSegments.some((s) => !PATH_SEGMENT.test(s) || s === "." || s === "..")
  ) {
    return fail("Folder path is not valid.");
  }
  if (branch !== undefined && (!BRANCH.test(branch) || branch.includes(".."))) {
    return fail("Branch is not valid.");
  }
  return {
    host,
    owner,
    repo,
    skillsPath: pathSegments.join("/") || DEFAULT_SKILLS_PATH,
    ...(branch ? { branch } : {}),
  };
}

/** Parse `[host/]owner/repo[/path][#branch]`; never throws. */
export function parseSkillSourceSpec(
  text: string,
): ParsedSkillSource | SkillSourceSpecError {
  const trimmed = text.trim();
  if (!trimmed) return fail("Enter owner/repo.");
  const hash = trimmed.indexOf("#");
  const body = hash < 0 ? trimmed : trimmed.slice(0, hash);
  const branch = hash < 0 ? undefined : trimmed.slice(hash + 1);
  if (branch === "") return fail("Branch is empty.");
  const segments = body.split("/");
  if (segments.some((s) => s === "")) return fail("Use owner/repo.");
  const hasHost = segments[0].includes(".");
  return build(
    hasHost ? segments[0] : DEFAULT_SKILL_SOURCE_HOST,
    hasHost ? segments.slice(1) : segments,
    branch,
  );
}

/** The spec string for a parsed source; omits defaults. */
export function formatSkillSourceSpec(def: ParsedSkillSource): string {
  const host = def.host === DEFAULT_SKILL_SOURCE_HOST ? "" : `${def.host}/`;
  const path =
    def.skillsPath === DEFAULT_SKILLS_PATH ? "" : `/${def.skillsPath}`;
  return `${host}${def.owner}/${def.repo}${path}${def.branch ? `#${def.branch}` : ""}`;
}

/** Identity for de-duplication: `host/owner/repo/path`, lower-cased. */
export function skillSourceKey(
  def: Pick<ParsedSkillSource, "host" | "owner" | "repo" | "skillsPath">,
): string {
  return `${def.host}/${def.owner}/${def.repo}/${def.skillsPath}`.toLowerCase();
}

/** The catalog id of a custom source: `custom:<key>`. */
export function customSkillSourceId(def: ParsedSkillSource): string {
  return `custom:${skillSourceKey(def)}`;
}

/**
 * Accept what a user pastes: `owner/repo`, a full spec, or a repository URL
 * (optionally `/tree/<branch>/<path>`).
 */
export function parseRepoInput(
  input: string,
): ParsedSkillSource | SkillSourceSpecError {
  const text = input.trim();
  if (!/^https?:\/\//i.test(text)) return parseSkillSourceSpec(text);
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return fail("That is not a valid link.");
  }
  const segments = url.pathname.split("/").filter(Boolean);
  if (segments.length < 2) return fail("Use a link to a repository.");
  const [owner, rawRepo, kind, branch, ...rest] = segments;
  const repo = rawRepo.replace(/\.git$/, "");
  if (kind === "tree" && branch) {
    return build(url.hostname, [owner, repo, ...rest], branch);
  }
  return build(url.hostname, [owner, repo, ...segments.slice(2)], undefined);
}
