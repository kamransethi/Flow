/**
 * Git ignore utilities for Flow indexer.
 * Checks whether files are excluded by .gitignore rules.
 */

import * as fs from "fs";
import * as path from "path";
import { captureStdout } from "../../services/uvRuntime";
import { logWarn } from "../../core/logger";
import { LruMap } from "../../shared/lruMap";

/**
 * Find the nearest git repository root for a file.
 * Walks up directories looking for .git folder.
 */
export function findGitRoot(fsPath: string): string | null {
  let current = path.dirname(fsPath);
  const root = path.parse(current).root;

  while (current !== root) {
    if (fs.existsSync(path.join(current, ".git"))) {
      return current;
    }
    current = path.dirname(current);
  }
  return null;
}

/**
 * Batch check multiple files for git ignore status.
 * Much more efficient than calling git check-ignore for each file individually.
 * Uses stdin to pass all paths to a single git process.
 */
export async function checkPathsGitIgnored(
  gitRoot: string,
  filePaths: string[],
): Promise<Map<string, boolean>> {
  const result = new Map<string, boolean>();

  if (filePaths.length === 0) {
    return result;
  }

  try {
    const relPaths = filePaths.map((p) => path.relative(gitRoot, p));
    const input = relPaths.join("\n");

    const startTime = Date.now();
    const res = await captureStdout("git", ["check-ignore", "--stdin"], {
      stdin: input,
      timeoutMs: 10000,
      cwd: gitRoot,
    });
    if (res.code !== 0 && res.code !== 1) {
      throw new Error(`git check-ignore exited with status ${res.code}`);
    }
    const output: string = res.stdout;
    const elapsed = Date.now() - startTime;

    const ignoredPaths = new Set(output.trim().split("\n").filter(Boolean));
    for (let i = 0; i < relPaths.length; i++) {
      result.set(filePaths[i], ignoredPaths.has(relPaths[i]));
    }

    if (elapsed > 500) {
      logWarn(
        "[Flow][Git]",
        `batch git check-ignore took ${elapsed}ms for ${filePaths.length} files`,
      );
    }
  } catch {
    // If batch check fails, assume nothing is ignored
    for (const p of filePaths) {
      result.set(p, false);
    }
  }

  return result;
}

/** Per-root cache entries, capped so a long session cannot grow without bound. */
const GIT_IGNORE_CACHE_MAX = 5000;

interface RootIgnoreCache {
  /** `.gitignore` mtime + size; a change invalidates this root's entries. */
  fingerprint: string;
  entries: LruMap<string, boolean>;
}

const gitIgnoreCache = new Map<string, RootIgnoreCache>();

function gitignoreFingerprint(gitRoot: string): string {
  try {
    const stat = fs.statSync(path.join(gitRoot, ".gitignore"));
    return `${stat.mtimeMs}:${stat.size}`;
  } catch {
    return "none";
  }
}

function rootCache(gitRoot: string): LruMap<string, boolean> {
  const fingerprint = gitignoreFingerprint(gitRoot);
  const existing = gitIgnoreCache.get(gitRoot);
  if (existing && existing.fingerprint === fingerprint) {
    return existing.entries;
  }
  const entries = new LruMap<string, boolean>(GIT_IGNORE_CACHE_MAX);
  gitIgnoreCache.set(gitRoot, { fingerprint, entries });
  return entries;
}

/** Flush all cached git-ignore results. Call when workspace folders change. */
export function clearGitIgnoreCache(): void {
  gitIgnoreCache.clear();
}

/**
 * Check if a file is ignored by git (respects .gitignore).
 * Falls back gracefully if git is unavailable or .gitignore doesn't exist.
 * Uses caching to avoid spawning git process for every file.
 */
export async function isPathGitIgnored(
  _workspacePath: string,
  fsPath: string,
): Promise<boolean> {
  try {
    // Find the actual git repository root for this file
    const gitRoot = findGitRoot(fsPath);
    if (!gitRoot) {
      // No git repository found, file is not ignored
      return false;
    }

    const relPath = path.relative(gitRoot, fsPath);

    // Check cache first (keyed by git root; cleared when .gitignore changes).
    const cache = rootCache(gitRoot);
    if (cache.has(relPath)) {
      return cache.get(relPath)!;
    }

    // Async single-path check; never blocks the extension host.
    const res = await captureStdout("git", ["check-ignore", relPath], {
      timeoutMs: 5000,
      cwd: gitRoot,
    });
    // Exit code 0 = ignored, 1 = not ignored, anything else = error (treat as not ignored)
    const ignored = res.code === 0 && !res.timedOut;
    cache.set(relPath, ignored);
    return ignored;
  } catch {
    // Exit code non-0 or git error means file is not ignored
    const gitRoot = findGitRoot(fsPath);
    if (gitRoot) rootCache(gitRoot).set(path.relative(gitRoot, fsPath), false);
    return false;
  }
}

/**
 * Warm the cache for many paths with one `git check-ignore --stdin` per git
 * root, so later isPathGitIgnored calls for them are cache hits.
 */
export async function prefetchGitIgnored(fsPaths: string[]): Promise<void> {
  const byRoot = new Map<string, string[]>();
  for (const fsPath of fsPaths) {
    const root = findGitRoot(fsPath);
    if (!root) continue;
    if (rootCache(root).has(path.relative(root, fsPath))) continue;
    const list = byRoot.get(root) ?? [];
    list.push(fsPath);
    byRoot.set(root, list);
  }
  for (const [root, paths] of byRoot) {
    const results = await checkPathsGitIgnored(root, paths);
    const cache = rootCache(root);
    for (const [p, ignored] of results) {
      cache.set(path.relative(root, p), ignored);
    }
  }
}
