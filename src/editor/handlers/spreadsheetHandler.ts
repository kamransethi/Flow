/**
 * Spreadsheet Handler
 *
 * Opens a full-screen VS Code WebviewPanel when the user asks for the
 * full-window editor from a spreadsheet block in the TipTap editor (the block
 * itself already hosts a live, editable IronCalc grid inline). The panel loads
 * the React-based IronCalc spreadsheet app (dist/spreadsheet-panel.js).
 * On save it posts SPREADSHEET_SAVED back to the main editor webview.
 *
 * Two source formats share this same panel:
 *   - .csv:  the webview already read the file as text through the generic
 *            linked-file pipeline (LinkedContentNode.ts) and hands it to us
 *            as `csv` on the OPEN_SPREADSHEET_EDITOR message. Save round-trips
 *            the same way.
 *   - .xlsx: a binary format the webview cannot decode, so we load it from
 *            disk here as IronCalc ic bytes. Panel Save returns those bytes
 *            to the owning container as an in-memory draft; only the
 *            container/main Save writes through the acknowledged linked-file
 *            path.
 */

import * as path from "path";
import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import { type HandlerContext, type MessageRouter } from "../messageRouter";
import { panelSaveCancelHandler } from "../panelDispatcher";
import { openFlowPanel } from "../flowPanel";
import { getExtensionConfig } from "../../config/extensionConfig";
import { resolveLinkedFilePath } from "./linkedContentHandler";
import { readXlsxAsIcBase64 } from "../xlsx/xlsxHost";
import { reportXlsxError } from "../xlsx/xlsxErrors";
import { buildSpreadsheetPanelHtml } from "../xlsx/spreadsheetPanelHtml";

type SpreadsheetSourceFormat = "csv" | "xlsx";

export function registerSpreadsheetHandlers(
  router: MessageRouter,
  context: vscode.ExtensionContext,
): void {
  router.register(MessageType.OPEN_SPREADSHEET_EDITOR, (message, ctx) =>
    handleOpenSpreadsheetEditor(message, ctx, context),
  );
}

async function handleOpenSpreadsheetEditor(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
  context: vscode.ExtensionContext,
): Promise<void> {
  const requestId = message.requestId as string;
  const linkedFilePath = (message.filePath as string | undefined) ?? null;
  const requestedFormat = message.format as string | undefined;

  const ext = linkedFilePath ? path.extname(linkedFilePath).toLowerCase() : "";
  const format: SpreadsheetSourceFormat =
    ext === ".xlsx" || requestedFormat === "xlsx" ? "xlsx" : "csv";

  let csv = (message.csv as string) ?? "";
  let meta = (message.meta as Record<string, unknown> | null) ?? null;
  let icBase64: string | null = null;

  if (format === "xlsx" && linkedFilePath) {
    const absoluteXlsxPath = resolveLinkedFilePath(
      ctx.document.uri.fsPath,
      linkedFilePath.replace(/^\.\//, ""),
    );
    try {
      icBase64 = readXlsxAsIcBase64(absoluteXlsxPath);
    } catch (err) {
      reportXlsxError(context, err, "open this Excel file");
      return;
    }
    // The webview never had usable text for a binary file.
    csv = "";
    meta = null;
  }

  const theme = getExtensionConfig().theme;
  const themePreset = getExtensionConfig().themePreset;
  const fontCode = ctx.getConfig<string>("fontCode", "IBM Plex Mono");

  const panel = openFlowPanel(
    "flowSpreadsheet",
    `Spreadsheet — ${path.basename(ctx.document.uri.fsPath)}`,
    // Beside keeps the note webview alive to receive SPREADSHEET_SAVED.
    vscode.ViewColumn.Beside,
    context.extensionUri,
    {
      document: ctx.document,
      onMessage: panelSaveCancelHandler<{
        type: string;
        csv?: string;
        meta?: Record<string, unknown> | null;
        icBase64?: string | null;
        requestId?: string;
      }>({
        saveType: MessageType.SPREADSHEET_PANEL_SAVE,
        cancelType: MessageType.SPREADSHEET_PANEL_CANCEL,
        onSave: (msg) => {
          ctx.webview.postMessage({
            type: MessageType.SPREADSHEET_SAVED,
            requestId: msg.requestId ?? requestId,
            csv: msg.csv ?? "",
            meta: msg.meta ?? null,
            format,
            icBase64: msg.icBase64 ?? undefined,
          });
          panel.dispose();
        },
        onCancel: () => panel.dispose(),
      }),
    },
  );
  panel.webview.html = buildSpreadsheetPanelHtml(
    panel.webview,
    context.extensionUri,
    {
      csv,
      meta,
      format,
      icBase64,
      requestId,
      standalone: false,
      title: `Spreadsheet — ${path.basename(ctx.document.uri.fsPath)}`,
    },
    theme,
    fontCode,
    themePreset,
  );
}

// HostPlugin manifest — delegates to the existing register function above.
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router, ctx) {
    registerSpreadsheetHandlers(router, ctx.extensionContext);
  },
};
