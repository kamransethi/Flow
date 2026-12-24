import * as path from "path";
import * as vscode from "vscode";
import { getActiveDocumentUri } from "../core/activeWebview";
import {
  showSuccessWithActions,
  showWarningWithActions,
} from "./notifications";
import { unwrapParagraphs } from "../shared/unwrapParagraphs";
import { PRODUCT } from "../shared/productIdentity";

/** Explorer context menu and Command Palette id (spec 150). */
export const UNWRAP_PARAGRAPHS_COMMAND = "flow.unwrapParagraphs";

const MARKDOWN_EXTENSIONS = new Set([".md", ".markdown"]);

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** Targets in priority order: the Explorer selection, the clicked file, the active document. */
function resolveTargets(
  uri: vscode.Uri | undefined,
  selected: vscode.Uri[] | undefined,
): vscode.Uri[] {
  const picked =
    selected && selected.length > 0
      ? selected
      : [
          uri ??
            getActiveDocumentUri() ??
            vscode.window.activeTextEditor?.document.uri,
        ];
  return picked.filter(
    (target): target is vscode.Uri =>
      !!target &&
      MARKDOWN_EXTENSIONS.has(path.extname(target.fsPath).toLowerCase()),
  );
}

/**
 * "Remove hard line breaks": rewrites each Markdown file with the useless
 * line breaks inside paragraphs removed and everything else untouched
 * (`unwrapParagraphs`). Saved in place, only when the text changed.
 */
export function registerUnwrapParagraphsCommand(
  context: vscode.ExtensionContext,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(
      UNWRAP_PARAGRAPHS_COMMAND,
      async (uri?: vscode.Uri, selected?: vscode.Uri[]) => {
        const targets = resolveTargets(uri, selected);
        if (targets.length === 0) {
          void showWarningWithActions(
            `${PRODUCT.shortName}: select or open a Markdown file first.`,
          );
          return;
        }

        let paragraphs = 0;
        let files = 0;
        for (const target of targets) {
          const doc = await vscode.workspace.openTextDocument(target);
          const original = doc.getText();
          const result = unwrapParagraphs(original);
          if (result.paragraphsChanged === 0) continue;

          const edit = new vscode.WorkspaceEdit();
          edit.replace(
            target,
            new vscode.Range(
              doc.positionAt(0),
              doc.positionAt(original.length),
            ),
            result.text,
          );
          await vscode.workspace.applyEdit(edit);
          await doc.save();
          paragraphs += result.paragraphsChanged;
          files += 1;
        }

        void showSuccessWithActions(
          paragraphs === 0
            ? "Nothing to unwrap: no hard line breaks inside paragraphs."
            : `Unwrapped ${plural(paragraphs, "paragraph")} in ${plural(files, "file")}.`,
        );
      },
    ),
  );
}
