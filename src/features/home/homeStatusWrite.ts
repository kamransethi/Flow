/**
 * homeStatusWrite.ts — status pill writeback for the Docs mini sheet
 * (spec 267). Reuses the Flow Sheets mapped-property writer and its
 * mtime-guarded undo path so conflicts and messages match Flow Sheets.
 */

import * as fs from "fs";
import {
  restoreSheetBytes,
  SHEET_CONFLICT_REASON,
  writeSheetProperty,
} from "../../core/graph/sheetWrite";
import type { HomeStatusResult } from "../../shared/payloads/homePayloads";

interface UndoEntry {
  file: string;
  previousContent: string;
  afterMtimeMs: number;
}

export interface HomeStatusStore {
  write(
    notePath: string,
    value: string,
    expectedMtime: number,
  ): HomeStatusResult;
  undo(): HomeStatusResult;
}

export function createHomeStatusStore(workspacePath: string): HomeStatusStore {
  // The Sheets writer compares a realpath-resolved note with path.resolve(root);
  // canonicalise the root so symlinked workspaces (e.g. macOS /var) write cleanly.
  let root = workspacePath;
  try {
    root = fs.realpathSync(workspacePath);
  } catch {
    root = workspacePath;
  }
  const undoStack: UndoEntry[] = [];

  return {
    write(notePath, value, expectedMtime) {
      const canUndo = undoStack.length > 0;
      const trimmed = value.trim();
      if (!trimmed || trimmed.length > 120 || /[\r\n\t]/.test(trimmed)) {
        return {
          ok: false,
          kind: "error",
          message: "Enter a status value.",
          canUndo,
          notePath,
        };
      }
      const outcome = writeSheetProperty(root, {
        notePath,
        key: "status",
        value: trimmed,
        kind: "string",
        expectedMtime,
      });
      if (outcome.ok) {
        if (outcome.changed) {
          undoStack.push({
            file: notePath,
            previousContent: outcome.previousContent ?? "",
            afterMtimeMs: outcome.mtimeMs ?? 0,
          });
          return {
            ok: true,
            kind: "written",
            message: `Status updated in ${notePath}.`,
            canUndo: true,
            notePath,
          };
        }
        return {
          ok: true,
          kind: "unchanged",
          message: `Status is already set in ${notePath}.`,
          canUndo,
          notePath,
        };
      }
      if (outcome.conflict) {
        return {
          ok: false,
          kind: "conflict",
          message: outcome.reason ?? SHEET_CONFLICT_REASON,
          canUndo,
          notePath,
        };
      }
      if (outcome.invalid) {
        return {
          ok: false,
          kind: "error",
          message: outcome.reason ?? "That status could not be written.",
          canUndo,
          notePath,
        };
      }
      return {
        ok: false,
        kind: "error",
        message: outcome.error ?? "Could not write that status.",
        canUndo,
        notePath,
      };
    },

    undo() {
      const entry = undoStack[undoStack.length - 1];
      if (!entry) {
        return {
          ok: false,
          kind: "error",
          message: "Nothing to undo.",
          canUndo: false,
        };
      }
      const result = restoreSheetBytes(
        root,
        entry.file,
        entry.previousContent,
        entry.afterMtimeMs,
      );
      if (result.ok) {
        undoStack.pop();
        return {
          ok: true,
          kind: "undone",
          message: "Undid the status change.",
          canUndo: undoStack.length > 0,
          notePath: entry.file,
        };
      }
      return {
        ok: false,
        kind: result.conflict ? "conflict" : "error",
        message: result.conflict
          ? SHEET_CONFLICT_REASON
          : (result.error ??
            result.reason ??
            "Could not restore the previous note contents."),
        canUndo: undoStack.length > 0,
        notePath: entry.file,
      };
    },
  };
}
