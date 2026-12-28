/**
 * Flow Sheets panel — ephemeral IronCalc view of the Knowledge Graph index.
 * The grid is read-only; mapped editable cells use a Flow-owned overlay editor.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IronCalc, type Model } from "@ironcalc/workbook";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import type {
  SheetApplyResult,
  SheetCellResult,
  SheetColumn,
  SheetExportResult,
  SheetPresetId,
  SheetRow,
  SheetSnapshot,
  SheetSummary,
  SheetUndoResult,
} from "../../shared/payloads/sheetPayloads";
import {
  buildSheetColumns,
  buildSheetSnapshotCsv,
  filterSheetRows,
  SHEET_PRESETS,
  SHEET_SORT_OPTIONS,
  parseSheetInput,
  sheetCellEditText,
  sortSheetRows,
} from "../../shared/sheetModel";
import { Button } from "../components/Button";
import { Dialog } from "../components/Dialog";
import { IconButton } from "../components/IconButton";
import { InlineError } from "../components/InlineError";
import { PanelShell } from "../components/PanelShell";
import { PanelStatus } from "../components/PanelStatus";
import { resolveSheetColors } from "./sheetModelBuilder";
import { useSheetModel } from "./useSheetModel";

interface Props {
  wasmUri: string;
  theme: string;
  title: string;
}

interface CellRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface SheetTestHooks {
  FLOW_SHEET_HARNESS?: boolean;
  __flowSheetModel?: Model | null;
  __flowSheetBuildMs?: number;
}

function normaliseSnapshot(data: Record<string, unknown>): SheetSnapshot {
  const rows = Array.isArray(data.rows) ? (data.rows as SheetRow[]) : [];
  const columns = Array.isArray(data.columns)
    ? (data.columns as SheetColumn[])
    : buildSheetColumns(rows);
  return {
    columns,
    rows,
    me: typeof data.me === "string" && data.me ? data.me : null,
    generatedAt: typeof data.generatedAt === "string" ? data.generatedAt : "",
    ...(typeof data.error === "string" ? { error: data.error } : {}),
  };
}

function sameRect(a: CellRect | null, b: CellRect): boolean {
  if (!a) return false;
  return (
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 &&
    Math.abs(a.height - b.height) < 0.5
  );
}

export function SheetApp({ wasmUri, theme }: Props) {
  const [snapshot, setSnapshot] = useState<SheetSnapshot | null>(null);
  const [preset, setPreset] = useState<SheetPresetId>("team");
  const [sortKey, setSortKey] = useState("title");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [summary, setSummary] = useState<SheetSummary | null>(null);
  const [applyResults, setApplyResults] = useState<SheetCellResult[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [applying, setApplying] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [selected, setSelected] = useState<{
    row: number;
    column: number;
  } | null>(null);
  const [cellRect, setCellRect] = useState<CellRect | null>(null);
  const [gridSize, setGridSize] = useState({ width: 0, height: 0 });
  const [editValue, setEditValue] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const gridWrapRef = useRef<HTMLDivElement>(null);
  const selectionIdentityRef = useRef<{ path: string; key: string } | null>(
    null,
  );

  const columns = useMemo(() => (snapshot ? snapshot.columns : []), [snapshot]);
  const filteredRows = useMemo(
    () =>
      snapshot
        ? filterSheetRows(snapshot.rows, preset, snapshot.me, new Date())
        : [],
    [snapshot, preset],
  );
  const rows = useMemo(
    () => sortSheetRows(filteredRows, sortKey, sortDir, columns),
    [filteredRows, sortKey, sortDir, columns],
  );
  const colors = useMemo(
    () => resolveSheetColors(document.documentElement),
    [theme],
  );

  const {
    model,
    error: modelError,
    buildMs,
    retry,
  } = useSheetModel(
    rows,
    columns,
    colors,
    wasmUri,
    !!snapshot && !snapshot.error,
  );

  const selectedColumn =
    selected && selected.column >= 1 ? columns[selected.column - 1] : undefined;
  const selectedRow =
    selected && selected.row >= 2 ? rows[selected.row - 2] : undefined;
  const selectedEditable = !!(selectedColumn?.editable && selectedRow);
  const selectionKey =
    selectedEditable && selectedColumn && selectedRow
      ? `${selectedRow.path}\u0000${selectedColumn.key}`
      : "";

  useEffect(() => {
    postTypedMessage(MessageType.SHEET_READY, {});
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as
        ({ type?: string } & Record<string, unknown>) | null;
      if (!data || typeof data.type !== "string") return;
      switch (data.type) {
        case MessageType.SHEET_SNAPSHOT:
          setSnapshot(normaliseSnapshot(data));
          setApplying(false);
          return;
        case MessageType.SHEET_APPLY_RESULT: {
          const result = data as unknown as SheetApplyResult;
          setSummary(result.summary ?? null);
          setNotice(null);
          setApplyResults(Array.isArray(result.results) ? result.results : []);
          setCanUndo(!!result.canUndo);
          setApplying(false);
          const failed = (result.results ?? []).find((r) => !r.ok);
          if (failed) {
            setEditError(
              failed.reason ?? failed.error ?? "That change was not applied.",
            );
          }
          return;
        }
        case MessageType.SHEET_UNDO_RESULT: {
          const result = data as unknown as SheetUndoResult;
          setNotice(result.message);
          setCanUndo(!!result.canUndo);
          setSummary(null);
          setApplyResults([]);
          setApplying(false);
          return;
        }
        case MessageType.SHEET_EXPORT_RESULT: {
          const result = data as unknown as SheetExportResult;
          setNotice(
            result.saved
              ? result.path
                ? `Snapshot exported to ${result.path}.`
                : "Snapshot exported. It is a copy, not the source of truth."
              : (result.error ?? "The snapshot was not saved."),
          );
          return;
        }
        default:
          return;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    const hooks = window as unknown as SheetTestHooks;
    if (hooks.FLOW_SHEET_HARNESS) {
      hooks.__flowSheetModel = model;
      hooks.__flowSheetBuildMs = buildMs;
    }
  }, [model, buildMs]);

  useEffect(() => {
    if (!model) {
      setSelected(null);
      setCellRect(null);
      return;
    }
    let frame = 0;
    let lastSelection = "";
    const tick = () => {
      try {
        const view = model.getSelectedView();
        const key = `${view.row}:${view.column}`;
        if (key !== lastSelection) {
          lastSelection = key;
          setSelected({ row: view.row, column: view.column });
        }
        const wrap = gridWrapRef.current;
        const outline = wrap?.querySelector(
          ".ic-worksheet-cell-outline",
        ) as HTMLElement | null;
        if (wrap && outline) {
          const o = outline.getBoundingClientRect();
          const w = wrap.getBoundingClientRect();
          const next: CellRect = {
            left: o.left - w.left,
            top: o.top - w.top,
            width: o.width,
            height: o.height,
          };
          setCellRect((prev) => (sameRect(prev, next) ? prev : next));
          setGridSize((prev) =>
            Math.abs(prev.width - w.width) < 0.5 &&
            Math.abs(prev.height - w.height) < 0.5
              ? prev
              : { width: w.width, height: w.height },
          );
        }
      } catch {
        // The workbook may be between model swaps; retry next frame.
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [model]);

  useEffect(() => {
    if (selectedRow && selectedColumn) {
      selectionIdentityRef.current = {
        path: selectedRow.path,
        key: selectedColumn.key,
      };
    }
  }, [selectedRow, selectedColumn]);

  useEffect(() => {
    if (!model) return;
    const identity = selectionIdentityRef.current;
    if (!identity) return;
    const rowIndex = rows.findIndex((row) => row.path === identity.path);
    const colIndex = columns.findIndex((column) => column.key === identity.key);
    if (rowIndex < 0 || colIndex < 0) return;
    try {
      model.setSelectedCell(rowIndex + 2, colIndex + 1);
    } catch {
      // An old model may already be freed while a new one mounts.
    }
  }, [model, rows, columns]);

  useEffect(() => {
    setEditError(null);
  }, [selectionKey]);

  useEffect(() => {
    if (!selectedEditable || !selectedColumn || !selectedRow) {
      setEditValue("");
      return;
    }
    setEditValue(sheetCellEditText(selectedColumn, selectedRow));
  }, [selectionKey, selectedColumn, selectedRow, snapshot, selectedEditable]);

  const openNoteAtSelection = useCallback(() => {
    if (!model) return;
    const view = model.getSelectedView();
    if (view.row < 2 || view.column < 1) return;
    const row = rows[view.row - 2];
    const column = columns[view.column - 1];
    if (!row || !column) return;
    if (column.key === "title") {
      postTypedMessage(MessageType.SHEET_OPEN_NOTE, { path: row.path });
    }
  }, [model, rows, columns]);

  useEffect(() => {
    const wrap = gridWrapRef.current;
    if (!wrap || !model) return;
    const onPointerUp = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target) return;
      if (target.closest("[data-sheet-cell-editor]")) return;
      if (!target.closest(".ic-worksheet-sheet-container")) return;
      openNoteAtSelection();
    };
    wrap.addEventListener("pointerup", onPointerUp);
    return () => wrap.removeEventListener("pointerup", onPointerUp);
  }, [model, openNoteAtSelection]);

  useEffect(() => {
    if (!model) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest?.("[data-sheet-cell-editor]")) return;
      if (
        target?.closest?.("button, select, input, textarea, a, [role='button']")
      ) {
        return;
      }
      const view = model.getSelectedView();
      if (view.row < 2 || view.column < 1) return;
      const row = rows[view.row - 2];
      const column = columns[view.column - 1];
      if (!row || !column) return;
      if (column.key === "title" && event.key === "Enter") {
        event.preventDefault();
        postTypedMessage(MessageType.SHEET_OPEN_NOTE, { path: row.path });
        return;
      }
      if (column.editable && (event.key === "Enter" || event.key === "F2")) {
        const input = gridWrapRef.current?.querySelector<HTMLElement>(
          "[data-sheet-cell-editor] input, [data-sheet-cell-editor] select",
        );
        if (input) {
          event.preventDefault();
          input.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [model, rows, columns]);

  const applyEdit = useCallback(() => {
    if (!selectedColumn || !selectedRow || applying) return;
    const value = parseSheetInput(editValue, selectedColumn);
    setApplying(true);
    setEditError(null);
    postTypedMessage(MessageType.SHEET_APPLY, {
      changes: [
        {
          notePath: selectedRow.path,
          key: selectedColumn.key,
          value,
          expectedMtime: selectedRow.mtimeMs,
        },
      ],
    });
  }, [selectedColumn, selectedRow, applying, editValue]);

  const reload = useCallback(() => {
    setNotice(null);
    setEditError(null);
    setApplying(false);
    postTypedMessage(MessageType.SHEET_RELOAD, {});
  }, []);

  const undo = useCallback(() => {
    if (!canUndo || applying) return;
    setApplying(true);
    setEditError(null);
    postTypedMessage(MessageType.SHEET_UNDO, {});
  }, [canUndo, applying]);

  const exportSnapshot = useCallback(() => {
    if (!snapshot) return;
    const built = buildSheetSnapshotCsv(snapshot, rows, columns);
    setNotice(null);
    postTypedMessage(MessageType.SHEET_EXPORT_SNAPSHOT, built);
  }, [snapshot, rows, columns]);

  const hasUnresolvedIdentity = !snapshot?.me;
  const mineUnresolved =
    hasUnresolvedIdentity &&
    (preset === "mine" || preset === "needs-my-decision");
  const emptyTitle = mineUnresolved
    ? preset === "mine"
      ? "Mine needs your sheet identity"
      : "Needs my decision needs your sheet identity"
    : "No notes in this view";
  const emptyDescription = mineUnresolved
    ? "Set your sheet identity in Flow settings (Flow Sheets → Sheet identity), or switch to Team. Flow never guesses who you are."
    : "Try another preset, or reload after notes are indexed.";

  const failedResults = applyResults.filter((result) => !result.ok);
  const editorMinWidth =
    gridSize.width > 0
      ? Math.min(
          Math.max(cellRect?.width ?? 0, 190),
          Math.max(120, gridSize.width - 8),
        )
      : 190;
  const editorLeft =
    gridSize.width > 0
      ? Math.max(
          0,
          Math.min(cellRect?.left ?? 0, gridSize.width - editorMinWidth - 4),
        )
      : Math.max(0, cellRect?.left ?? 0);
  const editorTop =
    gridSize.height > 0
      ? Math.max(0, Math.min(cellRect?.top ?? 0, gridSize.height - 52))
      : Math.max(0, cellRect?.top ?? 0);

  return (
    <>
      <PanelShell
        title="Flow Sheets"
        mark="file-xls"
        tag="Ephemeral view"
        label="Flow Sheets"
        help={
          <IconButton
            icon="question"
            label="About Flow Sheets"
            onClick={() => setShowHelp(true)}
          />
        }
      >
        <div
          className="sheet-panel-body"
          data-sheet-preset={preset}
          data-sheet-row-count={rows.length}
        >
          <div
            className="sheet-toolbar"
            role="toolbar"
            aria-label="Sheet controls"
          >
            <div className="sheet-presets" role="group" aria-label="Presets">
              {SHEET_PRESETS.map((item) => (
                <Button
                  key={item.id}
                  size="sm"
                  variant={preset === item.id ? "secondary" : "ghost"}
                  pressed={preset === item.id}
                  onClick={() => {
                    setPreset(item.id);
                    setNotice(null);
                  }}
                >
                  {item.label}
                </Button>
              ))}
            </div>
            <div className="sheet-toolbar-end">
              <label className="sheet-sort-label" htmlFor="sheet-sort">
                Sort by
              </label>
              <select
                id="sheet-sort"
                className="ui-select sheet-sort-select"
                value={sortKey}
                onChange={(event) => setSortKey(event.target.value)}
              >
                {SHEET_SORT_OPTIONS.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant="ghost"
                aria-label={
                  sortDir === "asc" ? "Sort descending" : "Sort ascending"
                }
                onClick={() =>
                  setSortDir((dir) => (dir === "asc" ? "desc" : "asc"))
                }
              >
                {sortDir === "asc" ? "Ascending" : "Descending"}
              </Button>
              <Button size="sm" variant="secondary" onClick={reload}>
                Reload
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={undo}
                disabled={!canUndo || applying}
                disabledReason="No sheet change to undo"
              >
                Undo
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={exportSnapshot}
                disabled={!snapshot || rows.length === 0}
                disabledReason="There are no rows to export"
              >
                Export snapshot
              </Button>
            </div>
          </div>
          {notice ? (
            <div className="sheet-notice" role="status">
              {notice}
            </div>
          ) : null}
          {summary ? (
            <div className="sheet-summary" role="status" data-sheet-summary>
              <span>{summary.message}</span>
              {summary.conflictsStopped > 0 ? (
                <Button size="sm" variant="secondary" onClick={reload}>
                  Reload sheet
                </Button>
              ) : null}
            </div>
          ) : null}
          {failedResults.length > 0 ? (
            <ul className="sheet-issues" role="alert">
              {failedResults.map((result, index) => (
                <li key={`${result.notePath}-${result.key}-${index}`}>
                  {result.notePath} · {result.key}:{" "}
                  {result.reason ?? result.error ?? "Not applied."}
                </li>
              ))}
            </ul>
          ) : null}
          {snapshot?.error ? (
            <div className="sheet-status-overlay">
              <InlineError
                message="Flow Sheets could not load"
                reason={snapshot.error}
                hint="Open a workspace folder with the knowledge-graph index, then reload."
                onRetry={reload}
              />
            </div>
          ) : null}
          {!snapshot ? (
            <PanelStatus state="loading" title="Loading Flow Sheets…" />
          ) : null}
          {snapshot && !snapshot.error && rows.length === 0 ? (
            <PanelStatus
              state="empty"
              title={emptyTitle}
              description={emptyDescription}
              action={
                mineUnresolved
                  ? { label: "Show Team", onClick: () => setPreset("team") }
                  : { label: "Reload sheet", onClick: reload }
              }
            />
          ) : null}
          {snapshot && !snapshot.error && rows.length > 0 ? (
            <div
              className="sheet-grid-wrap"
              ref={gridWrapRef}
              data-sheet-grid
              data-sheet-preset={preset}
              data-sheet-row-count={rows.length}
              data-sheet-model-ready={model ? "true" : "false"}
            >
              {model ? (
                <IronCalc model={model} canEdit={false} />
              ) : modelError ? (
                <InlineError
                  message="The sheet could not be generated"
                  reason={modelError}
                  hint="Check the Flow installation, then retry."
                  onRetry={retry}
                />
              ) : (
                <PanelStatus state="loading" title="Generating sheet…" />
              )}
              {selectedEditable && selectedColumn && selectedRow ? (
                <div
                  className="sheet-cell-editor"
                  data-sheet-cell-editor
                  role="group"
                  aria-label={`Edit ${selectedColumn.label} for ${selectedRow.title}`}
                  style={{
                    left: `${editorLeft}px`,
                    top: `${editorTop}px`,
                    minWidth: `${editorMinWidth}px`,
                    maxWidth: `${Math.max(120, gridSize.width - 8)}px`,
                  }}
                >
                  <label
                    className="sheet-visually-hidden"
                    htmlFor="sheet-cell-input"
                  >
                    {selectedColumn.label} for {selectedRow.title}
                  </label>
                  {selectedColumn.options ? (
                    <select
                      id="sheet-cell-input"
                      className="ui-select sheet-cell-input"
                      value={editValue}
                      disabled={applying}
                      onChange={(event) => setEditValue(event.target.value)}
                    >
                      {selectedColumn.options.some(
                        (option) =>
                          option.toLowerCase() === editValue.toLowerCase(),
                      ) ? null : editValue ? (
                        <option value={editValue}>{editValue} (current)</option>
                      ) : (
                        <option value="">Choose…</option>
                      )}
                      {selectedColumn.options.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id="sheet-cell-input"
                      className="ui-input sheet-cell-input"
                      value={editValue}
                      disabled={applying}
                      onChange={(event) => setEditValue(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          applyEdit();
                        } else if (event.key === "Escape") {
                          setEditValue(
                            sheetCellEditText(selectedColumn, selectedRow),
                          );
                          setEditError(null);
                        }
                      }}
                    />
                  )}
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={applyEdit}
                    loading={applying}
                    disabled={applying}
                    disabledReason="Applying the previous change"
                  >
                    Apply
                  </Button>
                  {editError ? (
                    <span className="sheet-cell-error" role="alert">
                      {editError}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </PanelShell>

      <Dialog
        open={showHelp}
        title="About Flow Sheets"
        size="md"
        cancelLabel="Close"
        onCancel={() => setShowHelp(false)}
      >
        <div className="sheet-help">
          <p>
            Flow Sheets is an ephemeral sheet generated from the knowledge-graph
            index. Notes and their frontmatter remain the source of truth; no
            workbook file is saved.
          </p>
          <p>
            Use the preset bar to filter, and Sort by to regenerate the sheet in
            the chosen order. Filtering is not access control.
          </p>
          <p>
            Only mapped cells are editable, through the Flow editor that opens
            over the selected cell. Title opens the note (it never renames a
            file); derived Links and formula cells are read-only; deleting rows
            is disabled.
          </p>
          <p>
            Invalid values revert with a plain-word reason. If a note changed on
            disk, that write stops and the external edit is kept. Undo restores
            the exact previous file bytes for the last sheet change.
          </p>
          <p>
            Export snapshot downloads a clearly labelled CSV copy. It never
            writes to notes and is never loaded back as the source of truth.
          </p>
          <p>
            Mine matches your sheet identity against owner and assignee; Needs
            my decision matches decision owner. Set your identity in Flow
            settings or leave it empty to open on Team. Last-committed-by is
            activity only and never means ownership.
          </p>
        </div>
      </Dialog>
    </>
  );
}
