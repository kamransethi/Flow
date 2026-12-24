/**
 * Tests for gitUtils.ts — getRepositoryFileUrl.
 *
 * Regression coverage for the "subfolder workspace" bug: when the VS Code
 * workspace folder is opened at a subfolder of the git repository (a common
 * monorepo layout), the generated file URL must still include the path
 * segments between the repo root and the workspace folder. Previously the
 * relative path was computed against the workspace folder instead of the
 * repo root, silently dropping those segments.
 */

import * as vscode from "vscode";
import { spawnSync } from "child_process";
import { getRepositoryFileUrl, checkGitCli } from "../../features/gitUtils";
import { getOutputChannel } from "../../core/logger";

jest.mock("child_process", () => ({
  spawnSync: jest.fn(),
}));

const mockSpawnSync = spawnSync as jest.Mock;

function mockGit(responses: Record<string, string>): void {
  mockSpawnSync.mockImplementation((_cmd: string, args: string[]) => {
    const key = args.join(" ");
    for (const [match, stdout] of Object.entries(responses)) {
      if (key.startsWith(match)) {
        return { status: 0, stdout, stderr: "" };
      }
    }
    return { status: 1, stdout: "", stderr: `no mock for: ${key}` };
  });
}

describe("getRepositoryFileUrl", () => {
  beforeEach(() => jest.clearAllMocks());

  it("includes path segments between the repo root and a subfolder workspace", async () => {
    // Repo root is ABOVE the opened workspace folder — the monorepo case
    // reported by users: repo at .../acme-tools, workspace
    // opened at .../acme-tools/docs-bulk.
    mockGit({
      "config --get remote.origin.url": "https://github.com/acme/tools.git",
      "rev-parse --abbrev-ref HEAD": "draft",
      "rev-parse --show-toplevel": "/repo/acme-tools",
    });

    const workspaceFolder = {
      uri: vscode.Uri.file("/repo/acme-tools/docs-bulk"),
      name: "docs-bulk",
      index: 0,
    } as vscode.WorkspaceFolder;

    const documentUri = vscode.Uri.file("/repo/acme-tools/docs-bulk/README.md");

    const url = await getRepositoryFileUrl(documentUri, workspaceFolder);

    expect(url).toBe(
      "https://github.com/acme/tools/blob/draft/docs-bulk/README.md",
    );
  });

  it("still works when the workspace folder is the repo root", async () => {
    mockGit({
      "config --get remote.origin.url": "https://github.com/org/repo.git",
      "rev-parse --abbrev-ref HEAD": "main",
      "rev-parse --show-toplevel": "/repo",
    });

    const workspaceFolder = {
      uri: vscode.Uri.file("/repo"),
      name: "repo",
      index: 0,
    } as vscode.WorkspaceFolder;

    const documentUri = vscode.Uri.file("/repo/docs/file.md");

    const url = await getRepositoryFileUrl(documentUri, workspaceFolder);

    expect(url).toBe("https://github.com/org/repo/blob/main/docs/file.md");
  });

  it("runs git from the file's directory when there is no workspace folder", async () => {
    mockGit({
      "config --get remote.origin.url": "https://github.com/org/repo.git",
      "rev-parse --abbrev-ref HEAD": "main",
      "rev-parse --show-toplevel": "/repo",
    });

    const url = await getRepositoryFileUrl(
      vscode.Uri.file("/repo/docs/file.md"),
    );

    expect(url).toBe("https://github.com/org/repo/blob/main/docs/file.md");
    expect(mockSpawnSync).toHaveBeenCalledWith(
      "git",
      expect.anything(),
      expect.objectContaining({ cwd: "/repo/docs" }),
    );
  });

  it("logs a warning through the shared logger when the git remote can't be resolved", async () => {
    mockGit({});

    const workspaceFolder = {
      uri: vscode.Uri.file("/repo"),
      name: "repo",
      index: 0,
    } as vscode.WorkspaceFolder;
    const documentUri = vscode.Uri.file("/repo/file.md");

    const result = await getRepositoryFileUrl(documentUri, workspaceFolder);

    expect(result).toBeNull();
    expect(getOutputChannel().appendLine).toHaveBeenCalledWith(
      expect.stringContaining("[Flow][Git]"),
    );
  });
});

describe("checkGitCli", () => {
  it("passes with the version string when git resolves", async () => {
    mockSpawnSync.mockReturnValue({
      status: 0,
      stdout: "git version 2.43.0\n",
      stderr: "",
    });

    const result = await checkGitCli();

    expect(result.status).toBe("pass");
    expect(result.detail).toContain("git version 2.43.0");
  });

  it("fails with an install hint when git is not on PATH", async () => {
    mockSpawnSync.mockReturnValue({
      status: 1,
      stdout: "",
      stderr: "not found",
    });

    const result = await checkGitCli();

    expect(result.status).toBe("fail");
    expect(result.fixHint).toContain("git-scm.com");
  });

  it("fails without throwing when spawnSync itself throws", async () => {
    mockSpawnSync.mockImplementation(() => {
      throw new Error("ENOENT");
    });

    const result = await checkGitCli();

    expect(result.status).toBe("fail");
  });
});
