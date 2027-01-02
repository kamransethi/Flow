/**
 * Apply an inline diagram editor save directly to the owning note's fenced
 * block. The Markdown document is the source of truth, so this works even
 * when the note webview was disposed while the editor was open.
 */
import * as vscode from "vscode";
import { enqueueDocumentEdit } from "../core/documentEditQueue";
import { findFenceForEdit } from "../shared/fenceLocate";
import { diagramFormatByFenceOrAlias } from "../shared/diagramFormats";
import type { DiagramFenceOrigin } from "../shared/diagramFenceOrigin";
import { toErrorMessage } from "../shared/errorUtils";

export type { DiagramFenceOrigin };

export type FenceApplyResult = { ok: true } | { ok: false; error: string };

export function isValidFenceOrigin(
  value: unknown,
): value is DiagramFenceOrigin {
  if (!value || typeof value !== "object") return false;
  const origin = value as { index?: unknown; body?: unknown };
  return (
    typeof origin.index === "number" &&
    Number.isInteger(origin.index) &&
    origin.index >= 1 &&
    typeof origin.body === "string"
  );
}

export async function applyFenceContent(
  document: vscode.TextDocument,
  format: string,
  origin: DiagramFenceOrigin,
  newBody: string,
): Promise<FenceApplyResult> {
  const result = await enqueueDocumentEdit(
    document.uri.toString(),
    async (): Promise<FenceApplyResult> => {
      let text: string;
      try {
        text = document.getText();
      } catch (error) {
        return {
          ok: false,
          error: `The note could not be read: ${toErrorMessage(error)}. Nothing was saved.`,
        };
      }
      const row = diagramFormatByFenceOrAlias(format);
      const fence = row?.fence ?? format;
      const aliases = row?.aliases ?? [];
      const block = findFenceForEdit(
        text,
        fence,
        origin.body,
        origin.index,
        aliases,
      );
      if (!block) {
        return {
          ok: false,
          error:
            "The diagram block in the note changed or could not be found. Nothing was saved.",
        };
      }
      const eol = document.eol === vscode.EndOfLine.CRLF ? "\r\n" : "\n";
      const normalized = newBody.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
      let replacement = "";
      if (normalized) {
        replacement = normalized
          .split("\n")
          .map((line) => block.quotePrefix + line)
          .join(eol);
        if (block.closed || text.endsWith("\n")) replacement += eol;
      }
      const bodyStartsLine =
        block.bodyStartOffset === 0 || text[block.bodyStartOffset - 1] === "\n";
      if (!bodyStartsLine && replacement) {
        replacement = eol + replacement;
      }
      const edit = new vscode.WorkspaceEdit();
      edit.replace(
        document.uri,
        new vscode.Range(
          document.positionAt(block.bodyStartOffset),
          document.positionAt(block.bodyEndOffset),
        ),
        replacement,
      );
      try {
        const applied = await vscode.workspace.applyEdit(edit);
        if (!applied) {
          return {
            ok: false,
            error:
              "The note rejected the change. Your edits are still open here and nothing was saved.",
          };
        }
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: `The note could not be updated: ${toErrorMessage(error)}. Nothing was saved.`,
        };
      }
    },
  );
  return (
    result ?? {
      ok: false,
      error: "The note could not be updated. Nothing was saved.",
    }
  );
}
