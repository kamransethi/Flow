/**
 * EXPORT_EMBED_FILE: the embed card's Export ▾ "Save as SVG…" / "Save as
 * CSV…" (UX review 6.9). The webview cannot write files, so it sends the
 * exported data here; the host shows a save dialog next to the document and
 * writes the chosen file.
 */

import * as vscode from "vscode";
import { MessageType, type EmbedExportFormat } from "../../shared/messageTypes";
import { toErrorMessage } from "../../shared/errorUtils";
import { logWarn } from "../../core/logger";
import type { HandlerContext, MessageRouter } from "../messageRouter";
import type { HostPlugin } from "../hostPlugin";
import { pathStyleFor } from "../../core/graph/pathStyle";

const FORMATS: Record<
  EmbedExportFormat,
  { filter: string; encoding: "utf8" | "base64" }
> = {
  svg: { filter: "SVG", encoding: "utf8" },
  png: { filter: "PNG", encoding: "base64" },
  csv: { filter: "CSV", encoding: "utf8" },
  form: { filter: "Flow Form", encoding: "utf8" },
};

const SAVED_STATUS_MS = 3000;

function isFormat(value: unknown): value is EmbedExportFormat {
  return typeof value === "string" && Object.hasOwn(FORMATS, value);
}

/** A bare file name with the format's extension; never a path. */
function exportFileName(suggested: unknown, format: EmbedExportFormat): string {
  const base =
    typeof suggested === "string"
      ? pathStyleFor(suggested).basename(suggested.trim())
      : "";
  const stem = base.replace(new RegExp(`\\.${format}$`, "i"), "") || "embed";
  return `${stem}.${format}`;
}

async function handleExportEmbedFile(
  message: Record<string, unknown>,
  ctx: HandlerContext,
): Promise<void> {
  const { format, data, suggestedName } = message;
  if (!isFormat(format) || typeof data !== "string") return;
  const spec = FORMATS[format];
  const name = exportFileName(suggestedName, format);
  const p = pathStyleFor(ctx.document.uri.fsPath);
  const documentDir = p.dirname(ctx.document.uri.fsPath);
  const target = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file(p.join(documentDir, name)),
    filters: { [spec.filter]: [format] },
    saveLabel: `Save ${spec.filter}`,
  });
  if (!target) return;
  try {
    await vscode.workspace.fs.writeFile(
      target,
      Buffer.from(data, spec.encoding),
    );
    vscode.window.setStatusBarMessage(
      `Saved ${pathStyleFor(target.fsPath).basename(target.fsPath)}`,
      SAVED_STATUS_MS,
    );
  } catch (err) {
    const reason = toErrorMessage(err);
    logWarn("[Embed export]", `Could not save ${target.fsPath}: ${reason}`);
    void vscode.window.showErrorMessage(
      `Could not save ${pathStyleFor(target.fsPath).basename(target.fsPath)}: ${reason}`,
    );
  }
}

export function registerEmbedExportHandler(router: MessageRouter): void {
  router.register(MessageType.EXPORT_EMBED_FILE, handleExportEmbedFile);
}

export const plugin: HostPlugin = {
  register(router) {
    registerEmbedExportHandler(router);
  },
};
