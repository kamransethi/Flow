/**
 * Surgical typed mapped-property writer for Flow Sheets (spec 231 slice 3).
 * Edits only the target YAML line(s) through editFrontmatterField and writes
 * atomically through updateNoteContent with an expected-mtime guard.
 */
import * as fs from "fs";
import * as path from "path";
import { editFrontmatterField } from "../../shared/frontmatterUtils";
import type { SheetColumn } from "../../shared/payloads/sheetPayloads";
import type { GraphPropertyValue } from "../../shared/propertyTypes";
import { validateSheetValue } from "../../shared/sheetModel";
import { parseFrontmatterKeyLine } from "./frontmatterKeys";
import { updateNoteContent } from "./noteContent";
import { resolveNoteInsideWorkspace } from "./writeTools";

export interface SheetPropertyWriteInput {
  notePath: string;
  key: string;
  value: GraphPropertyValue;
  kind: SheetColumn["kind"];
  options?: readonly string[];
  expectedMtime: number;
}

export interface SheetPropertyWriteResult {
  ok: boolean;
  conflict?: boolean;
  invalid?: boolean;
  error?: string;
  reason?: string;
  previousContent?: string;
  previousMtimeMs?: number;
  mtimeMs?: number;
  changed?: boolean;
}

export const SHEET_CONFLICT_REASON =
  "This note changed on disk after the sheet loaded. Nothing was written; reload the sheet and try again.";

function isConflictMessage(message: string): boolean {
  return /changed on disk/i.test(message);
}

function relativePath(workspacePath: string, abs: string): string {
  return path
    .relative(path.resolve(workspacePath), abs)
    .split(path.sep)
    .join("/");
}

function splitBom(source: string): { bom: string; rest: string } {
  return source.startsWith("\uFEFF")
    ? { bom: "\uFEFF", rest: source.slice(1) }
    : { bom: "", rest: source };
}

/** Existing top-level key spelling, so capitalized frontmatter edits in place. */
function existingKeySpelling(source: string, key: string): string {
  const lines = source.split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return key;
  const wanted = key.toLowerCase();
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") break;
    const parsed = parseFrontmatterKeyLine(lines[i]);
    if (parsed && parsed.key === wanted) return parsed.rawKey;
  }
  return key;
}

export function writeSheetProperty(
  workspacePath: string,
  input: SheetPropertyWriteInput,
): SheetPropertyWriteResult {
  const validated = validateSheetValue(input.kind, input.options, input.value);
  if (!validated.ok) {
    return { ok: false, invalid: true, reason: validated.reason };
  }
  if (!Number.isFinite(input.expectedMtime) || input.expectedMtime <= 0) {
    return { ok: false, conflict: true, reason: SHEET_CONFLICT_REASON };
  }
  if (!input.key.trim() || /[:\r\n]/.test(input.key)) {
    return {
      ok: false,
      invalid: true,
      reason: "That column cannot be edited.",
    };
  }

  let abs: string;
  try {
    abs = resolveNoteInsideWorkspace(workspacePath, input.notePath, "notePath");
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  let source: string;
  let mtimeMs: number;
  try {
    source = fs.readFileSync(abs, "utf8");
    mtimeMs = fs.statSync(abs).mtimeMs;
  } catch {
    return {
      ok: false,
      error: "Could not read that note. It may have been moved or deleted.",
    };
  }

  if (mtimeMs !== input.expectedMtime) {
    return { ok: false, conflict: true, reason: SHEET_CONFLICT_REASON };
  }

  const { bom, rest } = splitBom(source);
  const targetKey = existingKeySpelling(rest, input.key);
  const edited = editFrontmatterField(rest, targetKey, validated.value);
  if (!edited.ok) {
    return {
      ok: false,
      invalid: true,
      reason: `Could not safely update ${input.key}: ${edited.reason}`,
    };
  }
  if (edited.content === rest) {
    return {
      ok: true,
      changed: false,
      previousContent: source,
      previousMtimeMs: mtimeMs,
      mtimeMs,
    };
  }

  try {
    const rel = relativePath(workspacePath, abs);
    const result = updateNoteContent(
      workspacePath,
      {
        file: rel,
        content: `${bom}${edited.content}`,
        expected_mtime: mtimeMs,
      },
      {},
    );
    return {
      ok: true,
      changed: result.changed,
      previousContent: source,
      previousMtimeMs: mtimeMs,
      mtimeMs: result.mtimeMs ?? mtimeMs,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (isConflictMessage(message)) {
      return { ok: false, conflict: true, reason: SHEET_CONFLICT_REASON };
    }
    return { ok: false, error: message };
  }
}

/** Restore exact bytes through the same mtime-guarded atomic writer. */
export function restoreSheetBytes(
  workspacePath: string,
  file: string,
  content: string,
  expectedMtime: number,
): SheetPropertyWriteResult {
  if (!Number.isFinite(expectedMtime) || expectedMtime <= 0) {
    return { ok: false, conflict: true, reason: SHEET_CONFLICT_REASON };
  }
  let abs: string;
  try {
    abs = resolveNoteInsideWorkspace(workspacePath, file, "notePath");
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
  try {
    const result = updateNoteContent(
      workspacePath,
      {
        file: relativePath(workspacePath, abs),
        content,
        expected_mtime: expectedMtime,
      },
      {},
    );
    return {
      ok: true,
      changed: result.changed,
      mtimeMs: result.mtimeMs ?? expectedMtime,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (isConflictMessage(message)) {
      return { ok: false, conflict: true, reason: SHEET_CONFLICT_REASON };
    }
    return { ok: false, error: message };
  }
}
