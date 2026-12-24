/**
 * Author: Flux Software
 *
 * Git utility functions for generating shareable repository file URLs.
 * Supports GitHub, GitLab, and other Git hosting platforms.
 * Handles SSH → HTTPS conversion and detached HEAD states.
 */

import * as vscode from "vscode";
import * as path from "path";
import { spawnSync } from "child_process";
import {
  registerDoctorCheck,
  type DoctorCheckResult,
} from "../services/doctorChecks";
import { logWarn } from "../core/logger";
import { probeTool } from "../services/toolProbe";

interface GitCommit {
  hash: string;
  message: string;
  commitDate?: string;
  authorName?: string;
}

/** The subset of the vscode.git extension's Repository API this extension uses. */
export interface GitRepo {
  rootUri: { fsPath: string };
  log(opts: { path?: string; maxEntries?: number }): Promise<GitCommit[]>;
}

/** Returns path relative to repo root, with forward slashes (git requires this). */
export function repoRelativePath(repoRoot: string, filePath: string): string {
  return path.relative(repoRoot, filePath).replace(/\\/g, "/");
}

/**
 * The vscode.git repository containing `filePath`, and its root. Falls back to
 * the file's directory as the root when no repository contains the file.
 */
export async function getGitRepo(
  filePath: string,
): Promise<{ repo: GitRepo | undefined; repoRoot: string }> {
  const gitExt = vscode.extensions.getExtension("vscode.git");
  if (!gitExt?.isActive) await gitExt?.activate();
  const api = gitExt?.exports.getAPI(1) as
    { repositories: GitRepo[] } | undefined;
  const repo = api?.repositories.find((r) =>
    filePath.startsWith(r.rootUri.fsPath),
  );
  const repoRoot = repo?.rootUri.fsPath ?? path.dirname(filePath);
  return { repo, repoRoot };
}

/**
 * Convert SSH git URL to HTTPS
 * @example
 * git@github.com:user/repo.git → https://github.com/user/repo.git
 * git@gitlab.com:group/project.git → https://gitlab.com/group/project.git
 */
function sshToHttps(sshUrl: string): string {
  // Match: git@host:path/to/repo.git
  const match = sshUrl.match(/^git@([^:]+):(.+)$/);
  if (!match) return sshUrl; // Not SSH format, return as-is

  const [, host, pathPart] = match;
  return `https://${host}/${pathPart}`;
}

/**
 * Parse git URL to extract base URL (without .git suffix)
 */
function parseGitUrl(
  remoteUrl: string,
): { baseUrl: string; host: string } | null {
  // First, try to convert SSH to HTTPS
  let url = sshToHttps(remoteUrl);

  // Remove trailing .git if present
  if (url.endsWith(".git")) {
    url = url.slice(0, -4);
  }

  // Extract host from https://host/... or similar
  const urlObj = new URL(url);
  return {
    baseUrl: url,
    host: urlObj.hostname,
  };
}

/**
 * Detect platform based on hostname
 */
function getPlatformType(host: string): "github" | "gitlab" | "generic" {
  if (host.includes("github.com")) return "github";
  if (host.includes("gitlab.com")) return "gitlab";
  return "generic";
}

/**
 * Get the relative file path from the given root (must be an ancestor of docPath)
 */
function getRelativeFilePath(
  documentUri: vscode.Uri,
  rootPath: string,
): string {
  const docPath = documentUri.fsPath;

  // Get relative path, normalized to forward slashes for web URLs
  let relativePath = path.relative(rootPath, docPath);
  relativePath = relativePath.replace(/\\/g, "/"); // Convert Windows backslashes

  return relativePath;
}

/**
 * Execute a git command in the given directory
 */
function executeGitCommand(args: string[], cwd: string): string {
  const r = spawnSync("git", args, {
    cwd,
    encoding: "utf-8",
    stdio: ["pipe", "pipe", "pipe"],
  });
  if (r.status !== 0) {
    throw new Error(`Git command failed: git ${args.join(" ")}`, {
      cause: r.stderr,
    });
  }
  return (r.stdout as string).trim();
}

export async function checkGitCli(): Promise<DoctorCheckResult> {
  const probe = probeTool("git");
  if (!probe.found) {
    return {
      status: "fail",
      detail: `git could not be run: ${probe.output}`,
      fixHint:
        "Install git from https://git-scm.com/downloads, then reload the window.",
      tools: [{ name: "git", status: "fail", note: probe.output }],
    };
  }
  return {
    status: "pass",
    detail: probe.output,
    tools: [
      {
        name: "git",
        status: "pass",
        version: probe.version,
        path: probe.resolvedPath,
      },
    ],
  };
}

registerDoctorCheck({
  id: "git-cli",
  label: "git CLI",
  description:
    "Required for Save to Git, file history, and shareable repo links",
  priority: 3,
  run: checkGitCli,
});

/**
 * Get current branch name, or commit SHA if detached HEAD
 */
function getCurrentBranchOrSha(workspacePath: string): string {
  try {
    // Try to get branch name
    const branch = executeGitCommand(
      ["rev-parse", "--abbrev-ref", "HEAD"],
      workspacePath,
    );
    if (branch && branch !== "HEAD") {
      return branch;
    }

    // If detached HEAD, get short commit SHA
    const sha = executeGitCommand(
      ["rev-parse", "--short", "HEAD"],
      workspacePath,
    );
    return sha || "main"; // Fallback to 'main' if both fail
  } catch {
    // Default to main if unable to determine
    return "main";
  }
}

/**
 * Get the absolute path to the git repository root.
 *
 * The VS Code workspace folder is frequently a *subfolder* of the actual git
 * repository (e.g. a monorepo opened at one of its packages). Relative paths
 * must be computed against the repo root — not the workspace folder — or the
 * generated URL silently drops the leading path segments.
 */
function getRepoRoot(workspacePath: string): string {
  return executeGitCommand(["rev-parse", "--show-toplevel"], workspacePath);
}

/**
 * Get the repository remote URL
 */
function getRemoteUrl(workspacePath: string): string {
  try {
    return executeGitCommand(
      ["config", "--get", "remote.origin.url"],
      workspacePath,
    );
  } catch (error) {
    throw new Error(
      "No git remote found. Please add a remote origin to your repository.",
      {
        cause: error,
      },
    );
  }
}

/**
 * Construct the file URL based on the hosting platform
 */
function constructFileUrl(
  baseUrl: string,
  platform: "github" | "gitlab" | "generic",
  branch: string,
  filePath: string,
): string {
  // URL encode the file path to handle special characters
  const encodedPath = filePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  switch (platform) {
    case "github":
    case "gitlab":
      // Both use /blob/ for branches, /raw/ for raw content
      return `${baseUrl}/blob/${branch}/${encodedPath}`;

    case "generic":
    default:
      // Assume generic Git host follows GitHub pattern
      return `${baseUrl}/blob/${branch}/${encodedPath}`;
  }
}

/**
 * Get the file URL for a document in a git repository. Git discovers the
 * enclosing repository from any directory, so `workspaceFolder` is optional:
 * without one (file outside every open folder) the file's own directory is
 * used as the working directory.
 */
export async function getRepositoryFileUrl(
  documentUri: vscode.Uri,
  workspaceFolder?: vscode.WorkspaceFolder,
): Promise<string | null> {
  try {
    const cwd = workspaceFolder?.uri.fsPath ?? path.dirname(documentUri.fsPath);

    // 1. Get git remote URL
    const remoteUrl = getRemoteUrl(cwd);
    if (!remoteUrl) {
      throw new Error("No remote origin configured");
    }

    // 2. Parse and convert SSH to HTTPS
    const parsed = parseGitUrl(remoteUrl);
    if (!parsed) {
      throw new Error("Unable to parse git remote URL");
    }

    // 3. Get current branch or commit SHA
    const branch = getCurrentBranchOrSha(cwd);

    // 4. Get relative file path — from the git repo root, not the (possibly
    // narrower) VS Code workspace folder, so files in a monorepo subfolder
    // resolve to the correct URL.
    const repoRoot = getRepoRoot(cwd);
    const filePath = getRelativeFilePath(documentUri, repoRoot);

    // 5. Detect platform and construct URL
    const platform = getPlatformType(parsed.host);
    const fileUrl = constructFileUrl(
      parsed.baseUrl,
      platform,
      branch,
      filePath,
    );

    return fileUrl;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    logWarn("[Flow][Git]", `Failed to get file URL: ${message}`);
    return null;
  }
}
