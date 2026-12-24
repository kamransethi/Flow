/**
 * "Open with System" Explorer context-menu command — hands a file off to
 * the OS default application (Preview/Photos/etc.) via VS Code's built-in
 * `vscode.env.openExternal`, the same primitive already used by
 * `handleOpenSystemImageViewer` in `src/editor/handlers/fileHandlers.ts`.
 *
 * @module openWithSystem
 */

import * as vscode from "vscode";

/**
 * Opens each of `uris` with the OS default application. Directories are
 * skipped silently (the Explorer `when`-clause already excludes them, but
 * this guards command-palette/API invocations too). Each file is opened
 * independently so one failure doesn't stop the rest of a multi-select.
 */
export async function openWithSystem(uris: vscode.Uri[]): Promise<void> {
  for (const uri of uris) {
    try {
      const stat = await vscode.workspace.fs.stat(uri);
      if (stat.type === vscode.FileType.Directory) {
        continue;
      }
      await vscode.env.openExternal(uri);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      vscode.window.showErrorMessage(
        `Failed to open "${uri.fsPath}" with the system default application: ${message}`,
      );
    }
  }
}

/** Registers the `flow.openWithSystem` command. */
export function registerOpenWithSystemCommand(
  context: vscode.ExtensionContext,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "flow.openWithSystem",
      async (uri?: vscode.Uri, selectedUris?: vscode.Uri[]) => {
        const targets =
          selectedUris && selectedUris.length > 0
            ? selectedUris
            : uri
              ? [uri]
              : vscode.window.activeTextEditor
                ? [vscode.window.activeTextEditor.document.uri]
                : [];
        await openWithSystem(targets);
      },
    ),
  );
}
