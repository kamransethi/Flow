/**
 * Spec 158: "Open in Flow outline" opens an `.html` / `.htm` file in the
 * opt-in HTML outline editor (`HtmlOutlineEditorProvider`). From the editor
 * title bar and the Explorer it gets the file's URI; from the palette it uses
 * the active HTML text editor, or asks for a file.
 */
import * as vscode from "vscode";
import { HTML_OUTLINE_VIEW_TYPE } from "../editor/htmlOutlineEditor";

export const OPEN_HTML_OUTLINE_COMMAND = "flow.openHtmlOutline";

const HTML_FILE = /\.html?$/i;

export async function openHtmlOutline(uri?: vscode.Uri): Promise<void> {
  let target = uri;
  const active = vscode.window.activeTextEditor?.document;
  if (!target && active && HTML_FILE.test(active.uri.path)) target = active.uri;
  if (!target) {
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { HTML: ["html", "htm"] },
    });
    target = picked?.[0];
  }
  if (!target) return;
  await vscode.commands.executeCommand(
    "vscode.openWith",
    target,
    HTML_OUTLINE_VIEW_TYPE,
  );
}

export function registerHtmlOutlineCommand(
  context: vscode.ExtensionContext,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(OPEN_HTML_OUTLINE_COMMAND, openHtmlOutline),
  );
}
