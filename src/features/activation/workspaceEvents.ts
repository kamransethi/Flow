import * as vscode from "vscode";
import type { FeatureActivator } from "../../core/featureActivator";
import { eventBus } from "../../core/eventBus";

/** Derive a wikilink identifier (basename without extension) from a URI. */
function uriToIdentifier(uri: vscode.Uri): string {
  const basename = uri.path.split("/").pop() ?? "";
  return basename.replace(/\.[^.]+$/, "");
}

/**
 * Resolve the workspace folder a rename belongs to, per-event rather than
 * once at activation. Prefers the new location (covers a move across
 * workspace folders); falls back to the old location for the edge case
 * where the file was renamed out of every workspace folder. Returns
 * undefined if neither location is inside any open workspace folder.
 *
 * Exported for unit testing — extracted from the previous approach of
 * computing `workspaceFolders?.[0]?.uri.fsPath` once at activate() and
 * reusing it for every rename/delete/create event regardless of which
 * folder the file actually belonged to, which broke multi-root workspaces
 * and workspaces whose folders were added after activation.
 */
export function resolveRenameWorkspacePath(
  oldUri: vscode.Uri,
  newUri: vscode.Uri,
  getWorkspaceFolder: (
    uri: vscode.Uri,
  ) => vscode.WorkspaceFolder | undefined = vscode.workspace.getWorkspaceFolder,
): string | undefined {
  return (
    getWorkspaceFolder(newUri)?.uri.fsPath ??
    getWorkspaceFolder(oldUri)?.uri.fsPath
  );
}

export const workspaceEventsActivator: FeatureActivator = {
  id: "workspace-events",
  activate: ({ subscribe }) => {
    // ── Event bus wiring ────────────────────────────────────────────────────────
    // Each handler resolves the owning workspace folder per-file via
    // getWorkspaceFolder(uri) rather than a single value captured once at
    // activate() — a multi-root workspace, or one where folders are added
    // after activation, previously had every rename/delete/create event
    // tagged with whichever folder happened to be first at startup (or ""
    // if none was open yet), so events for files in other folders were
    // silently misattributed and the indexer's per-folder database never
    // heard about them correctly.
    subscribe(
      vscode.workspace.onDidRenameFiles((e) => {
        for (const { oldUri, newUri } of e.files) {
          if (!oldUri.path.endsWith(".md") && !newUri.path.endsWith(".md"))
            continue;
          const workspacePath = resolveRenameWorkspacePath(oldUri, newUri);
          if (!workspacePath) continue;
          eventBus.emit({
            type: "document:renamed",
            oldUri,
            newUri,
            oldIdentifier: uriToIdentifier(oldUri),
            newIdentifier: uriToIdentifier(newUri),
            workspacePath,
          });
        }
      }),
      vscode.workspace.onDidDeleteFiles((e) => {
        for (const uri of e.files) {
          if (!uri.path.endsWith(".md")) continue;
          const workspacePath =
            vscode.workspace.getWorkspaceFolder(uri)?.uri.fsPath;
          if (!workspacePath) continue;
          eventBus.emit({
            type: "document:deleted",
            uri,
            identifier: uriToIdentifier(uri),
            workspacePath,
          });
        }
      }),
      vscode.workspace.onDidCreateFiles((e) => {
        for (const uri of e.files) {
          if (!uri.path.endsWith(".md")) continue;
          const workspacePath =
            vscode.workspace.getWorkspaceFolder(uri)?.uri.fsPath;
          if (!workspacePath) continue;
          eventBus.emit({
            type: "document:created",
            uri,
            identifier: uriToIdentifier(uri),
            workspacePath,
          });
        }
      }),
      { dispose: () => eventBus.dispose() },
    );
  },
};
