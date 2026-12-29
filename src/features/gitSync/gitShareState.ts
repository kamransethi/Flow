/**
 * Pure git-share types, parsing and per-repo memory for the Flow Home Share
 * card (spec 237). No VS Code API and no subprocess here.
 */

export type ShareFileKind = "new" | "edited" | "deleted";

export interface ShareChangedFile {
  path: string;
  kind: ShareFileKind;
}

export type ShareRepoState = "ok" | "noRepo" | "noRemote" | "noUpstream";

export interface ShareArrival {
  path: string;
  author?: string;
}

export interface ShareLastCommit {
  author: string;
  date: string;
}

export interface ShareGitInfo {
  state: ShareRepoState;
  repoRoot?: string;
  files: ShareChangedFile[];
  ahead: number;
  behind: number;
  conflict: boolean;
  offline: boolean;
  arrivals: ShareArrival[];
  lastCommit: ShareLastCommit | null;
}

export interface ParsedPorcelain {
  ahead: number;
  behind: number;
  hasUpstream: boolean;
  files: ShareChangedFile[];
  conflict: boolean;
}

const CONFLICT_CODES = new Set(["UU", "AA", "DU", "UD", "AU", "UA", "DD"]);

function countFrom(counts: string, label: "ahead" | "behind"): number {
  const match = new RegExp(`\\b${label} (\\d+)`).exec(counts);
  return match ? Number(match[1]) : 0;
}

function fileKind(code: string): ShareFileKind {
  if (code.includes("D")) return "deleted";
  if (code === "??" || code.includes("A")) return "new";
  return "edited";
}

/** Parse `git status --porcelain=v1 -z --branch` output. */
export function parsePorcelainStatus(out: string): ParsedPorcelain {
  const tokens = out.split("\0");
  const header = tokens[0] ?? "";
  const counts = /\[([^\]]*)\]/.exec(header)?.[1] ?? "";
  const hasUpstream =
    header.includes("...") &&
    !/\bgone\b/.test(counts) &&
    !/^## No commits yet/.test(header);
  const files: ShareChangedFile[] = [];
  let conflict = false;
  for (let i = 1; i < tokens.length; i += 1) {
    const entry = tokens[i];
    if (!entry) continue;
    const code = entry.slice(0, 2);
    const path = entry.slice(3);
    if (
      code[0] === "R" ||
      code[0] === "C" ||
      code[1] === "R" ||
      code[1] === "C"
    ) {
      i += 1; // the next NUL token is the old path
    }
    if (!path) continue;
    if (CONFLICT_CODES.has(code)) conflict = true;
    files.push({ path, kind: fileKind(code) });
  }
  return {
    ahead: countFrom(counts, "ahead"),
    behind: countFrom(counts, "behind"),
    hasUpstream,
    files,
    conflict,
  };
}

/** Parse `git log --format=%x1e%an --name-only <range>` output, newest first. */
export function parseArrivalsLog(out: string): ShareArrival[] {
  const byPath = new Map<string, string | undefined>();
  let author: string | undefined;
  for (const raw of out.split("\n")) {
    const line = raw.replace(/\r$/, "").trim();
    if (!line) continue;
    if (line.startsWith("\u001e")) {
      author = line.slice(1).trim() || undefined;
      continue;
    }
    if (!byPath.has(line)) byPath.set(line, author);
  }
  return [...byPath].slice(0, 20).map(([path, by]) => ({ path, author: by }));
}

// Per-repo state kept in memory for the session; cleared on the next operation.
const offlineRepos = new Map<string, boolean>();
const arrivalsByRepo = new Map<string, ShareArrival[]>();

export function setShareOffline(repoRoot: string, offline: boolean): void {
  offlineRepos.set(repoRoot, offline);
}

export function isShareOffline(repoRoot: string): boolean {
  return offlineRepos.get(repoRoot) === true;
}

export function setShareArrivals(
  repoRoot: string,
  arrivals: ShareArrival[],
): void {
  arrivalsByRepo.set(repoRoot, arrivals);
}

export function getShareArrivals(repoRoot: string): ShareArrival[] {
  return arrivalsByRepo.get(repoRoot) ?? [];
}

export function clearShareArrivals(repoRoot: string): void {
  arrivalsByRepo.delete(repoRoot);
}

/** Test-only: drop all per-repo memory. */
export function resetShareStateForTests(): void {
  offlineRepos.clear();
  arrivalsByRepo.clear();
}
