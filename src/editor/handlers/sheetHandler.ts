/**
 * Flow Sheets panel host controller (spec 231): snapshot, mapped-cell
 * writeback with mtime conflicts and undo, note opening and snapshot export.
 * Every webview payload is validated as untrusted input.
 */
import * as path from "path";
import * as vscode from "vscode";
import { getExtensionConfig } from "../../config/extensionConfig";
import { logWarn } from "../../core/logger";
import { postToWebview } from "../../core/postToWebview";
import type { GraphDatabase } from "../../core/graph/database";
import {
  restoreSheetBytes,
  SHEET_CONFLICT_REASON,
  writeSheetProperty,
} from "../../core/graph/sheetWrite";
import type { GraphPropertyValue } from "../../shared/propertyTypes";
import type {
  SheetApplyResult,
  SheetCellChange,
  SheetCellResult,
  SheetColumn,
  SheetExportPayload,
  SheetExportResult,
  SheetSnapshot,
  SheetSummary,
  SheetUndoResult,
} from "../../shared/payloads/sheetPayloads";
import { MessageType } from "../../shared/messageTypes";
import { buildSheetColumns } from "../../shared/sheetModel";
import {
  buildSheetSnapshotFromGraph,
  readSheetRows,
} from "../xlsx/sheetSnapshot";

export interface SheetPanelDeps {
  webview: { postMessage(message: unknown): Thenable<boolean> };
  workspacePath: string;
  getDb: () => GraphDatabase | null;
  getIdentity?: () => string;
  openNote?: (relPath: string) => Promise<void> | void;
  refreshNotes?: (relPaths: string[]) => Promise<void> | void;
  saveExport?: (payload: SheetExportPayload) => Promise<SheetExportResult>;
}

interface UndoFile {
  file: string;
  previousContent: string;
  afterMtimeMs: number;
}

interface UndoBatch {
  files: UndoFile[];
}

export interface SheetPanelController {
  handleMessage(message: {
    type?: string;
    [key: string]: unknown;
  }): Promise<void>;
}

function isConflictError(result: { conflict?: boolean }): boolean {
  return result.conflict === true;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function sheetSummaryMessage(
  summary: Omit<SheetSummary, "message">,
): string {
  return (
    [
      `${plural(summary.notesChanged, "note", "notes")} changed`,
      `${plural(summary.cellsUpdated, "cell", "cells")} updated`,
      `${plural(summary.invalidValuesReverted, "invalid value", "invalid values")} reverted`,
      `${plural(summary.conflictsStopped, "conflict", "conflicts")} stopped`,
      plural(summary.errors, "error", "errors"),
    ].join(", ") + "."
  );
}

function isJsonValue(value: unknown): value is GraphPropertyValue {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return true;
  }
  if (Array.isArray(value)) return value.every((entry) => isJsonValue(entry));
  if (typeof value === "object") {
    return Object.values(value as Record<string, unknown>).every((entry) =>
      isJsonValue(entry),
    );
  }
  return false;
}

function parseChanges(raw: unknown): SheetCellChange[] {
  if (!Array.isArray(raw)) return [];
  const changes: SheetCellChange[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.notePath !== "string" || typeof rec.key !== "string")
      continue;
    if (!rec.notePath.trim() || !rec.key.trim()) continue;
    if (!isJsonValue(rec.value)) continue;
    const expected = rec.expectedMtime;
    changes.push({
      notePath: rec.notePath.trim(),
      key: rec.key.trim().toLowerCase(),
      value: rec.value,
      expectedMtime:
        typeof expected === "number" && Number.isFinite(expected)
          ? expected
          : 0,
    });
  }
  return changes;
}

async function defaultSaveExport(
  payload: SheetExportPayload,
  workspacePath: string,
): Promise<SheetExportResult> {
  const folder = workspacePath ? vscode.Uri.file(workspacePath) : undefined;
  const target = await vscode.window.showSaveDialog({
    title: "Export sheet snapshot",
    saveLabel: "Export snapshot",
    filters: { "CSV snapshot": ["csv"] },
    ...(folder
      ? { defaultUri: vscode.Uri.joinPath(folder, payload.filename) }
      : {}),
  });
  if (!target) return { saved: false };
  try {
    await vscode.workspace.fs.writeFile(
      target,
      Buffer.from(payload.csv, "utf8"),
    );
    return { saved: true, path: target.fsPath || target.path };
  } catch (err) {
    return {
      saved: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function columnForKey(
  columns: readonly SheetColumn[],
  key: string,
): SheetColumn | undefined {
  const wanted = key.toLowerCase();
  return columns.find((column) => column.key.toLowerCase() === wanted);
}

export function createSheetPanelController(
  deps: SheetPanelDeps,
): SheetPanelController {
  const undoStack: UndoBatch[] = [];
  const getIdentity =
    deps.getIdentity ?? (() => getExtensionConfig().sheetIdentity);

  function buildSnapshot(): SheetSnapshot {
    try {
      return buildSheetSnapshotFromGraph(
        deps.getDb(),
        deps.workspacePath,
        getIdentity(),
      );
    } catch (err) {
      return {
        columns: buildSheetColumns([]),
        rows: [],
        me: null,
        generatedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async function postSnapshot(): Promise<void> {
    await postToWebview(
      deps.webview,
      MessageType.SHEET_SNAPSHOT,
      buildSnapshot(),
    );
  }

  async function refresh(relPaths: string[]): Promise<void> {
    const unique = [...new Set(relPaths)];
    if (unique.length === 0) return;
    try {
      await deps.refreshNotes?.(unique);
    } catch (err) {
      logWarn(
        "[Flow][Sheet]",
        `Could not refresh the index after write: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async function handleApply(message: {
    [key: string]: unknown;
  }): Promise<void> {
    const changes = parseChanges(message.changes);
    const db = deps.getDb();
    const columns = db
      ? buildSheetColumns(readSheetRows(db, deps.workspacePath, false))
      : [];
    const results: SheetCellResult[] = [];
    const currentExpected = new Map<string, number>();
    const conflictedNotes = new Set<string>();
    const written = new Map<string, UndoFile>();
    const touchedFiles: string[] = [];

    for (const change of changes) {
      const column = columnForKey(columns, change.key);
      if (!column || !column.editable) {
        results.push({
          notePath: change.notePath,
          key: change.key,
          ok: false,
          invalid: true,
          reason: column?.derived
            ? `${column.label} is a read-only column.`
            : "That column cannot be edited.",
        });
        continue;
      }
      if (conflictedNotes.has(change.notePath)) {
        results.push({
          notePath: change.notePath,
          key: change.key,
          ok: false,
          conflict: true,
          reason: SHEET_CONFLICT_REASON,
        });
        continue;
      }
      const expectedMtime = currentExpected.has(change.notePath)
        ? currentExpected.get(change.notePath)
        : change.expectedMtime > 0
          ? change.expectedMtime
          : undefined;
      const outcome = writeSheetProperty(deps.workspacePath, {
        notePath: change.notePath,
        key: column.key,
        value: change.value,
        kind: column.kind,
        options: column.options,
        expectedMtime,
      });
      if (outcome.ok) {
        if (outcome.changed) {
          if (!written.has(change.notePath)) {
            written.set(change.notePath, {
              file: change.notePath,
              previousContent: outcome.previousContent ?? "",
              afterMtimeMs: outcome.mtimeMs ?? 0,
            });
            touchedFiles.push(change.notePath);
          } else {
            const entry = written.get(change.notePath)!;
            entry.afterMtimeMs = outcome.mtimeMs ?? entry.afterMtimeMs;
          }
          if (outcome.mtimeMs !== undefined) {
            currentExpected.set(change.notePath, outcome.mtimeMs);
          }
        }
        results.push({
          notePath: change.notePath,
          key: change.key,
          ok: true,
          ...(outcome.mtimeMs !== undefined
            ? { mtimeMs: outcome.mtimeMs }
            : {}),
        });
        continue;
      }
      if (isConflictError(outcome)) {
        conflictedNotes.add(change.notePath);
        results.push({
          notePath: change.notePath,
          key: change.key,
          ok: false,
          conflict: true,
          reason: outcome.reason ?? SHEET_CONFLICT_REASON,
        });
        continue;
      }
      if (outcome.invalid) {
        results.push({
          notePath: change.notePath,
          key: change.key,
          ok: false,
          invalid: true,
          reason:
            outcome.reason ?? "That value is not allowed for this column.",
        });
        continue;
      }
      results.push({
        notePath: change.notePath,
        key: change.key,
        ok: false,
        error: outcome.error ?? "Could not write that cell.",
      });
    }

    if (written.size > 0) {
      undoStack.push({ files: [...written.values()] });
    }
    const counts = {
      notesChanged: written.size,
      cellsUpdated: results.filter((r) => r.ok).length,
      invalidValuesReverted: results.filter((r) => r.invalid).length,
      conflictsStopped: results.filter((r) => r.conflict).length,
      errors: results.filter((r) => r.error).length,
    };
    const summary: SheetSummary = {
      ...counts,
      message: sheetSummaryMessage(counts),
    };
    const payload: SheetApplyResult = {
      results,
      summary,
      canUndo: undoStack.length > 0,
    };
    await postToWebview(deps.webview, MessageType.SHEET_APPLY_RESULT, payload);
    await refresh(touchedFiles);
    await postSnapshot();
  }

  async function handleUndo(): Promise<void> {
    const batch = undoStack[undoStack.length - 1];
    if (!batch) {
      const payload: SheetUndoResult = {
        ok: false,
        message: "Nothing to undo.",
        canUndo: false,
      };
      await postToWebview(deps.webview, MessageType.SHEET_UNDO_RESULT, payload);
      return;
    }
    const restored: string[] = [];
    const remaining: UndoFile[] = [];
    let conflict = false;
    let error: string | undefined;
    for (const entry of batch.files) {
      const result = restoreSheetBytes(
        deps.workspacePath,
        entry.file,
        entry.previousContent,
        entry.afterMtimeMs,
      );
      if (result.ok) {
        restored.push(entry.file);
      } else {
        if (result.conflict) conflict = true;
        error = result.reason ?? result.error ?? error;
        remaining.push(entry);
      }
    }
    if (remaining.length === 0) undoStack.pop();
    else undoStack[undoStack.length - 1] = { files: remaining };
    await refresh(restored);
    const payload: SheetUndoResult = {
      ok: remaining.length === 0,
      ...(conflict ? { conflict: true } : {}),
      message:
        remaining.length === 0
          ? "Undid the last sheet change."
          : conflict
            ? SHEET_CONFLICT_REASON
            : (error ?? "Could not restore the previous note contents."),
      canUndo: undoStack.length > 0,
    };
    await postToWebview(deps.webview, MessageType.SHEET_UNDO_RESULT, payload);
    if (restored.length > 0) await postSnapshot();
  }

  async function handleOpenNote(message: {
    [key: string]: unknown;
  }): Promise<void> {
    const relPath = typeof message.path === "string" ? message.path.trim() : "";
    if (!relPath || !deps.openNote) return;
    try {
      await deps.openNote(relPath);
    } catch (err) {
      logWarn(
        "[Flow][Sheet]",
        `Could not open note: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async function handleExport(message: {
    [key: string]: unknown;
  }): Promise<void> {
    const csv = typeof message.csv === "string" ? message.csv : "";
    const rawName =
      typeof message.filename === "string"
        ? message.filename
        : "flow-sheet-snapshot.csv";
    const filename =
      path
        .basename(rawName)
        .replace(/[^\w.-]+/g, "-")
        .slice(0, 120) || "flow-sheet-snapshot.csv";
    if (!csv) {
      await postToWebview(deps.webview, MessageType.SHEET_EXPORT_RESULT, {
        saved: false,
        error: "The snapshot is empty.",
      });
      return;
    }
    const payload: SheetExportPayload = { csv, filename };
    const save =
      deps.saveExport ?? ((p) => defaultSaveExport(p, deps.workspacePath));
    try {
      const result = await save(payload);
      await postToWebview(
        deps.webview,
        MessageType.SHEET_EXPORT_RESULT,
        result,
      );
    } catch (err) {
      await postToWebview(deps.webview, MessageType.SHEET_EXPORT_RESULT, {
        saved: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    async handleMessage(message) {
      if (!message || typeof message.type !== "string") return;
      switch (message.type) {
        case MessageType.SHEET_READY:
        case MessageType.SHEET_RELOAD:
          await postSnapshot();
          return;
        case MessageType.SHEET_APPLY:
          await handleApply(message);
          return;
        case MessageType.SHEET_UNDO:
          await handleUndo();
          return;
        case MessageType.SHEET_OPEN_NOTE:
          await handleOpenNote(message);
          return;
        case MessageType.SHEET_EXPORT_SNAPSHOT:
          await handleExport(message);
          return;
        default:
          return;
      }
    },
  };
}
