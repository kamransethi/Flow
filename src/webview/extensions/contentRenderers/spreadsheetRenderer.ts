// src/webview/extensions/contentRenderers/spreadsheetRenderer.ts
//
// ContentRenderer implementation for spreadsheet blocks. New blocks store
// their data in an .xlsx sidecar so cell formatting is preserved; .csv
// sidecars (the previous default) still open and save exactly as before,
// they just cannot carry formatting — that is a CSV limitation, which is
// why .xlsx is now the default.
//
// Both formats render inside the shared embed card (rendererCard.ts): same
// hover toolbar (Open editor, Copy, Export), same save badge, same states.
// One rule decides what is editable in place (UX review P-25): an embed is
// edited in place only when the in-place editor is lossless for its file
// format; everything else previews and is edited in the editor panel.
//   - .xlsx: lossless in IronCalc, so the card holds a live, editable grid
//     (see ironCalcEmbed.tsx). The file crosses the postMessage boundary as
//     IronCalc's own binary format, identified by the linked file extension,
//     so the grid shows real fills, fonts, borders, column widths and
//     merges. Edits are staged as an external draft and written when the
//     document is saved; the card's badge shows that draft's state.
//   - .csv: cannot hold the formatting a grid would let the user add, so the
//     card shows a read-only table with a "Read-only preview" hint; Open
//     editor opens the spreadsheet panel.
// `meta` is always null here; parseContent only ever sees raw content.

import { MessageType } from "../../../shared/messageTypes";
import { emitExtensionEvent } from "../../core/extensionEventBus";
import {
  registerPendingFlush,
  stageExternalDraft,
  unregisterPendingFlush,
  type ExternalDraftPayload,
} from "../../core/pendingExternalWrites";
import { createChip, createSpinner } from "../../core/uiDomButtons";
import { disposeEmbedCards } from "../../core/uiDomEmbedCard";
import { copyToClipboard } from "../../utils/clipboardUtils";
import { parseCsvRows } from "../../utils/sheetCsv";
import { serializeTableMatrixAsMarkdown } from "../../utils/tableClipboard";
import { mountIronCalcEmbed } from "./ironCalcEmbed";
import { registerRenderer } from "./index";
import {
  createRendererCard,
  openEditorLabel,
  requestOpenEditor,
} from "./rendererCard";
import { embedExportName, saveEmbedFileAction } from "../../core/embedExport";
import type { ContentRenderer, ExternalRenderContext } from "./types";

const PLACEHOLDER_CSV = "Column A,Column B,Column C\n,,";

interface SpreadsheetContent {
  csvBody: string;
  meta: Record<string, unknown> | null;
  rows: string[][];
  /** Base64 IronCalc ic bytes, set only for an .xlsx-backed block. */
  icBase64?: string;
}

function isXlsxFilePath(filePath: string | null | undefined): boolean {
  return !!filePath && /\.xlsx$/i.test(filePath);
}

function buildTableElement(rows: string[][]): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = "sheet-renderer-preview";

  const [headerRow = [], ...dataRows] = rows;
  const tableWrapper = document.createElement("div");
  tableWrapper.className = "tableWrapper";
  const table = document.createElement("table");
  table.className = "sheet-preview-table";
  const thead = document.createElement("thead");
  const headTr = document.createElement("tr");
  for (const h of headerRow) {
    const th = document.createElement("th");
    th.textContent = h;
    headTr.appendChild(th);
  }
  thead.appendChild(headTr);
  const tbody = document.createElement("tbody");
  for (const row of dataRows) {
    const tr = document.createElement("tr");
    headerRow.forEach((_, i) => {
      const td = document.createElement("td");
      td.textContent = row[i] ?? "";
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  }
  table.append(thead, tbody);
  tableWrapper.appendChild(table);

  const rowCount = rows.length;
  const colCount = headerRow.length;
  const size = document.createElement("div");
  size.className = "sheet-preview-badge";
  size.textContent = `${rowCount} row${rowCount !== 1 ? "s" : ""} × ${colCount} col${colCount !== 1 ? "s" : ""}`;

  wrapper.append(tableWrapper, size);
  return wrapper;
}

function buildReadOnlyHint(): HTMLElement {
  const hint = document.createElement("div");
  hint.className = "ui-embed-card-hint";
  hint.appendChild(
    createChip({
      label: "Read-only preview · open the editor to change it",
      variant: "neutral",
      size: "sm",
    }),
  );
  return hint;
}

/**
 * Live grids own a wasm model and a poll timer, so the NodeView has to be
 * able to dispose them. Keyed by the element the renderer returned, since
 * that is all the shared NodeView holds on to. A regular Map (not a
 * WeakMap) so `flushLiveGrids()` below can iterate every currently-mounted
 * grid on demand — entries are removed explicitly in
 * `disposeIronCalcEmbeds()`, so this never outlives its DOM element.
 */
const ironCalcHandles = new Map<
  HTMLElement,
  { flush(): void; destroy(): void; draftId: string }
>();

/** Disposes any live IronCalc grid inside `element`, flushing pending edits. */
export function disposeIronCalcEmbeds(element: HTMLElement): void {
  const grids = element.matches("[data-ironcalc-embed]")
    ? [element]
    : Array.from(
        element.querySelectorAll<HTMLElement>("[data-ironcalc-embed]"),
      );
  for (const grid of grids) {
    const entry = ironCalcHandles.get(grid);
    entry?.destroy();
    if (entry) unregisterPendingFlush(entry.draftId);
    ironCalcHandles.delete(grid);
  }
}

/**
 * Captures every currently-mounted grid's pending edits, if any. The
 * embedded grid never autosaves on its own (see ironCalcEmbed.tsx) — the
 * document's own explicit save is the only trigger. The draft registry then
 * performs and awaits the acknowledged sidecar write before Markdown saves.
 */
export function flushLiveGrids(): void {
  for (const handle of ironCalcHandles.values()) handle.flush();
}

/**
 * Container for the live grid. The embed mounts asynchronously (wasm init),
 * so this returns immediately with a loading state; `data-ironcalc-embed`
 * is how LinkedContentNode finds the grid to keep ProseMirror's key handling
 * off it, and how the NodeView tears it down.
 */
function buildLiveGridElement(
  icBase64: string,
  filePath: string,
  externalContext: ExternalRenderContext,
): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = "sheet-live-grid";
  wrapper.setAttribute("data-ironcalc-embed", "");

  // mountIronCalcEmbed hands its target straight to React's createRoot(),
  // which owns everything inside it, so React gets its own nested host. The
  // save status lives on the embed card's shared badge, outside the grid.
  const gridHost = document.createElement("div");
  gridHost.className = "sheet-live-grid-host";
  const loading = document.createElement("div");
  loading.className = "ui-embed-card-loading";
  loading.setAttribute("role", "status");
  loading.append(createSpinner({ size: "sm" }), "Loading spreadsheet…");
  gridHost.appendChild(loading);
  wrapper.appendChild(gridHost);

  const stage = (updated: string) => {
    stageExternalDraft(externalContext.draftId, {
      filePath,
      payload: { kind: "binary", base64: updated },
      revision: externalContext.revision,
    });
  };
  const handle = mountIronCalcEmbed(gridHost, {
    icBase64,
    onDirty: stage,
    onSave: stage,
  });
  ironCalcHandles.set(wrapper, {
    flush: () => handle.flush(),
    destroy: () => handle.destroy(),
    draftId: externalContext.draftId,
  });
  registerPendingFlush(externalContext.draftId, () => handle.flush());

  return wrapper;
}

function parseTsvRows(raw: string): string[][] {
  return raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => line.split("\t"));
}

export const spreadsheetRenderer: ContentRenderer = {
  format: "spreadsheet",

  fileExtension: ".xlsx",

  fileExtensions: [".csv", ".tsv"],

  requiresExternal: true,

  contentType: "table",

  label: "Spreadsheet",

  // The shared container's own DOM (click/dblclick/stopEvent) must not steal
  // focus or selection from the live IronCalc grid's interior.
  liveRegionSelector: "[data-ironcalc-embed]",

  buildDraftPayload(content: string, filePath: string): ExternalDraftPayload {
    if (isXlsxFilePath(filePath)) {
      // .xlsx content crosses this boundary as opaque base64 IronCalc ic
      // bytes already — never route it through parseContent/serializeContent,
      // which assume CSV text.
      return { kind: "binary", base64: content };
    }
    // .csv: serializeContent(parseContent(content)) is the identity for CSV
    // (csvBody === raw), so this is equivalent to the shared container's
    // default text behavior — spelled out explicitly since this renderer
    // must supply buildDraftPayload for the .xlsx branch above.
    return { kind: "text", content };
  },

  parseContent(raw: string): SpreadsheetContent {
    const rows = raw.trim() ? parseCsvRows(raw) : [];
    return { csvBody: raw, meta: null, rows };
  },

  renderPreview(
    content: unknown,
    filePath?: string | null,
    externalContext?: ExternalRenderContext,
  ): HTMLElement {
    const { csvBody = "", rows: parsedRows = [] } =
      (content as Partial<SpreadsheetContent> | null) ?? {};
    // .tsv sidecars use tabs; everything else parses as CSV. CSV copy/export
    // of a .tsv file converts the tab-separated rows to comma-separated text.
    const isTsv = Boolean(filePath && /\.tsv$/i.test(filePath));
    const rows = isTsv ? parseTsvRows(csvBody) : parsedRows;
    const tableCsv = isTsv
      ? rows.map((row) => row.join(",")).join("\n")
      : csvBody;
    // The host sends .xlsx content as bare base64 IronCalc bytes. The
    // extension already knows the linked file's extension, so a separate
    // marker would only add runtime code under src/shared/, which is
    // deliberately types-only.
    const live = Boolean(
      filePath && externalContext && isXlsxFilePath(filePath) && csvBody,
    );

    const card = createRendererCard({
      type: "spreadsheet",
      label: "Spreadsheet",
      openEditorLabel: openEditorLabel("spreadsheet editor"),
      context: externalContext,
      copy: {
        label: "Copy as CSV",
        getText: () => (!live && tableCsv.trim() ? tableCsv : null),
        disabledReason: live
          ? "Select cells in the grid to copy from an .xlsx workbook"
          : "The spreadsheet is empty",
      },
      exportActions: () =>
        live || rows.length === 0
          ? []
          : [
              {
                id: "copy-markdown-table",
                label: "Copy as Markdown table",
                icon: "table",
                onSelect: () =>
                  void copyToClipboard(serializeTableMatrixAsMarkdown(rows)),
              },
              saveEmbedFileAction({
                format: "csv",
                data: tableCsv.trim() ? tableCsv : null,
                name:
                  externalContext?.exportName ??
                  embedExportName(filePath, "spreadsheet"),
                disabledReason: "The spreadsheet is empty",
              }),
            ],
    });
    const openEditor = () => requestOpenEditor(card.root, externalContext);

    try {
      if (live && filePath && externalContext) {
        card.showPreview(
          buildLiveGridElement(csvBody, filePath, externalContext),
        );
      } else if (rows.length === 0) {
        card.showEmpty({
          icon: "table",
          title: "Empty spreadsheet",
          description: "Open the editor to add data.",
          action: { label: "Open editor", onClick: openEditor },
        });
      } else {
        const body = document.createElement("div");
        body.append(buildReadOnlyHint(), buildTableElement(rows));
        card.showPreview(body);
      }
    } catch {
      card.showError({
        message: "Spreadsheet preview unavailable",
        reason: "The linked file could not be shown here.",
        actions: [
          { label: "Open editor", onClick: openEditor, variant: "secondary" },
        ],
      });
    }
    return card.root;
  },

  disposePreview(element: HTMLElement): void {
    disposeIronCalcEmbeds(element);
    disposeEmbedCards(element);
  },

  openEditor(
    content: unknown,
    requestId: string,
    filePath?: string | null,
  ): void {
    const { csvBody, meta } = content as SpreadsheetContent;
    const isXlsx = isXlsxFilePath(filePath);
    emitExtensionEvent("diagram:open-spreadsheet", {
      requestId,
      // For .xlsx the host re-reads the file from disk via xlsxHost.ts
      // rather than trusting text the webview cannot decode, so an empty
      // string is fine here.
      csv: isXlsx ? "" : csvBody || PLACEHOLDER_CSV,
      meta: meta ?? null,
      format: isXlsx ? "xlsx" : "csv",
      filePath: filePath ?? null,
    });
  },

  onSaved: MessageType.SPREADSHEET_SAVED,

  extractSavedContent(msg: Record<string, unknown>): string {
    // An .xlsx save round-trips as bare ic bytes: the panel's CSV rendering
    // would silently flatten away every style the user just came back to keep.
    const icBase64 = msg.icBase64 as string | undefined;
    if (icBase64) return icBase64;
    return (msg.csv as string | undefined) ?? "";
  },

  serializeContent(data: unknown): string {
    if (typeof data === "string") return data;
    return (data as SpreadsheetContent).csvBody;
  },

  defaultFilename(docName: string, index: number): string {
    return `${docName}-spreadsheet-${index}.xlsx`;
  },

  stub: PLACEHOLDER_CSV,
};

registerRenderer(spreadsheetRenderer);
