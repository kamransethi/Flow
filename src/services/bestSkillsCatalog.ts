/**
 * bestSkillsCatalog.ts — the built-in skills catalog backed by
 * LinklyAI/best-skills `data/latest/rankings/best-100.csv`.
 *
 * Only rows pointing at a public GitHub repository are kept: each maps to an
 * upstream skill folder resolved from the repository tree so the existing
 * copy installer can fetch it.
 */

import type { GhClient } from "./githubCli";
import { parseSkillMarkdown } from "./skillMetadata";

export const BEST_SKILLS_SOURCE_ID = "best-skills";
export const BEST_SKILLS_URL = "https://github.com/LinklyAI/best-skills";

export interface BestSkillsRow {
  rank: number;
  skill: string;
  vendor: string;
  platform: string;
  description: string;
  category: string;
  repoUrl: string;
  wis: string;
}

export interface UpstreamSkill {
  host: string;
  owner: string;
  repo: string;
  branch: string;
  /** Folder path in the repository ("" for the repository root). */
  path: string;
  files: Array<{ path: string; size: number; sha: string }>;
}

/** Minimal RFC 4180 CSV parser: quoted fields, escaped quotes, CRLF/LF. */
export function parseCsv(text: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((cell) => cell !== "")) rows.push(row);
  const [header, ...body] = rows;
  if (!header) return [];
  return body.map((cells) =>
    Object.fromEntries(
      header.map((name, index) => [name.trim(), cells[index] ?? ""]),
    ),
  );
}

export function githubRepoFromUrl(
  url: string,
): { owner: string; repo: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.hostname.toLowerCase() !== "github.com") return null;
  const [owner, rawRepo] = parsed.pathname.split("/").filter(Boolean);
  if (!owner || !rawRepo) return null;
  const repo = rawRepo.replace(/\.git$/, "");
  if (!/^[A-Za-z0-9._-]+$/.test(owner) || !/^[A-Za-z0-9._-]+$/.test(repo)) {
    return null;
  }
  return { owner, repo };
}

/** GitHub-installable rows from best-100.csv, in rank order. */
export function bestSkillsRowsFromCsv(csv: string): BestSkillsRow[] {
  return parseCsv(csv)
    .filter((row) => githubRepoFromUrl(row.repo_url ?? "") !== null)
    .map((row) => ({
      rank: parseInt(row.rank ?? "", 10) || 0,
      skill: row.skill ?? "",
      vendor: row.vendor ?? "",
      platform: row.platform ?? "",
      description: row.description ?? "",
      category: row.category ?? "",
      repoUrl: row.repo_url ?? "",
      wis: row.wis ?? "",
    }))
    .filter((row) => row.skill !== "" && row.rank > 0);
}

interface TreeBlob {
  path: string;
  type: string;
  sha: string;
  size?: number;
}

interface RepoTree {
  branch: string;
  blobs: TreeBlob[];
}

export interface UpstreamResolver {
  resolve(repoUrl: string, skillName: string): Promise<UpstreamSkill | null>;
}

/**
 * Resolves skill folders per upstream repository, sharing each repo's default
 * branch and recursive tree across all ranked skills from that repo.
 */
export function createUpstreamResolver(gh: GhClient): UpstreamResolver {
  const repos = new Map<string, Promise<RepoTree>>();
  const treeFor = (owner: string, repo: string): Promise<RepoTree> => {
    const key = `${owner}/${repo}`;
    let pending = repos.get(key);
    if (!pending) {
      pending = (async () => {
        const info = await gh.rest<{ default_branch: string }>(
          `repos/${owner}/${repo}`,
        );
        const tree = await gh.rest<{ tree: TreeBlob[] }>(
          `repos/${owner}/${repo}/git/trees/${encodeURIComponent(info.default_branch)}?recursive=1`,
        );
        return { branch: info.default_branch, blobs: tree.tree };
      })();
      repos.set(key, pending);
    }
    return pending;
  };

  return {
    async resolve(repoUrl, skillName) {
      const parsed = githubRepoFromUrl(repoUrl);
      if (!parsed) return null;
      const { branch, blobs } = await treeFor(parsed.owner, parsed.repo);
      const folders = blobs
        .filter((b) => b.type === "blob" && b.path.endsWith("SKILL.md"))
        .map((b) => b.path.slice(0, -"SKILL.md".length).replace(/\/$/, ""));
      const target = skillName.toLowerCase();
      const exact = folders
        .filter(
          (folder) => (folder.split("/").pop() ?? "").toLowerCase() === target,
        )
        .sort((a, b) => a.length - b.length);
      let chosen = exact[0];
      if (chosen === undefined && folders.length === 1 && folders[0] === "") {
        chosen = "";
      }
      if (chosen === undefined) {
        // Some upstream folders are named differently from the skill's
        // frontmatter name; match on the SKILL.md name as a fallback.
        const words = new Set(target.split(/[^a-z0-9]+/).filter(Boolean));
        const score = (folder: string): number =>
          [...words].filter((w) => folder.toLowerCase().includes(w)).length;
        for (const folder of [...folders].sort(
          (a, b) => score(b) - score(a) || a.length - b.length,
        )) {
          const filePath = folder ? `${folder}/SKILL.md` : "SKILL.md";
          const encoded = filePath.split("/").map(encodeURIComponent).join("/");
          const contents = await gh.rest<{ content: string; encoding: string }>(
            `repos/${parsed.owner}/${parsed.repo}/contents/${encoded}?ref=${encodeURIComponent(branch)}`,
          );
          const text = Buffer.from(
            contents.content ?? "",
            contents.encoding === "base64" ? "base64" : "utf8",
          ).toString("utf8");
          const name = parseSkillMarkdown(text).frontmatter.name;
          if (typeof name === "string" && name.toLowerCase() === target) {
            chosen = folder;
            break;
          }
        }
      }
      if (chosen === undefined) return null;
      const prefix = chosen ? `${chosen}/` : "";
      const files = blobs
        .filter((b) => b.type === "blob" && b.path.startsWith(prefix))
        .map((b) => ({
          path: b.path.slice(prefix.length),
          size: b.size ?? 0,
          sha: b.sha,
        }))
        .sort((a, b) =>
          a.path === "SKILL.md"
            ? -1
            : b.path === "SKILL.md"
              ? 1
              : a.path.localeCompare(b.path),
        );
      if (!files.some((f) => f.path === "SKILL.md")) return null;
      return {
        host: "github.com",
        owner: parsed.owner,
        repo: parsed.repo,
        branch,
        path: chosen,
        files,
      };
    },
  };
}
