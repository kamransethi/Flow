/**
 * Regression test for a multi-root workspace bug: extension.ts used to
 * compute `workspaceFolders?.[0]?.uri.fsPath` once at activate() and reuse
 * that single value for every onDidRenameFiles/onDidDeleteFiles/onDidCreateFiles
 * event, regardless of which workspace folder the file actually belonged to.
 * In a multi-root workspace, a rename inside the second (or later) folder was
 * tagged with the first folder's path, so the indexer looked up the wrong
 * folder's GraphDatabase and the rename was silently dropped — leaving the
 * old file name in the graph indefinitely.
 *
 * resolveRenameWorkspacePath() replaces the frozen closure variable with a
 * per-event lookup via vscode.workspace.getWorkspaceFolder(uri).
 */
import { resolveRenameWorkspacePath } from "../features/activation/workspaceEvents";
import type * as vscode from "vscode";

function fakeUri(fsPath: string): vscode.Uri {
  return { fsPath, path: fsPath, scheme: "file" } as unknown as vscode.Uri;
}

function fakeFolder(fsPath: string): vscode.WorkspaceFolder {
  return {
    uri: fakeUri(fsPath),
    name: fsPath,
    index: 0,
  } as vscode.WorkspaceFolder;
}

describe("resolveRenameWorkspacePath", () => {
  it("resolves the folder containing the new location, not a hardcoded first folder", () => {
    const folderA = fakeFolder("/repo-a");
    const folderB = fakeFolder("/repo-b");
    const getWorkspaceFolder = jest.fn((uri: vscode.Uri) => {
      if (uri.fsPath.startsWith("/repo-a")) return folderA;
      if (uri.fsPath.startsWith("/repo-b")) return folderB;
      return undefined;
    });

    // Rename entirely within the SECOND workspace folder — a naive
    // `workspaceFolders[0]` would have wrongly returned "/repo-a".
    const result = resolveRenameWorkspacePath(
      fakeUri("/repo-b/notes/old.md"),
      fakeUri("/repo-b/notes/new.md"),
      getWorkspaceFolder,
    );

    expect(result).toBe("/repo-b");
  });

  it("falls back to the old location's folder when the new location isn't in any workspace folder", () => {
    const folderA = fakeFolder("/repo-a");
    const getWorkspaceFolder = jest.fn((uri: vscode.Uri) =>
      uri.fsPath.startsWith("/repo-a") ? folderA : undefined,
    );

    const result = resolveRenameWorkspacePath(
      fakeUri("/repo-a/notes/old.md"),
      fakeUri("/outside/new.md"),
      getWorkspaceFolder,
    );

    expect(result).toBe("/repo-a");
  });

  it("returns undefined when neither the old nor new location is inside a workspace folder", () => {
    const getWorkspaceFolder = jest.fn(() => undefined);

    const result = resolveRenameWorkspacePath(
      fakeUri("/outside/old.md"),
      fakeUri("/outside/new.md"),
      getWorkspaceFolder,
    );

    expect(result).toBeUndefined();
  });
});
