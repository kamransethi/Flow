/**
 * Note-body writes shared by the CLI and MCP adapter (spec 216): replace or
 * append a note's raw content with an optional mtime conflict guard and an
 * atomic temp-file + rename write. Paths resolve inside the workspace and
 * never touch non-Markdown files. vscode-free (lint:arch core-graph-boundary).
 */

import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import {
  WriteToolError,
  resolveNoteInsideWorkspace,
  type WriteToolOptions,
  type WriteToolResult,
} from "./writeTools";

export interface NoteContentResult extends WriteToolResult {
  changed: boolean;
  mtimeMs?: number;
}

function contentText(input: Record<string, unknown>): string {
  if (typeof input.content !== "string" || input.content.length === 0) {
    throw new WriteToolError("content must be a non-empty string.");
  }
  return input.content;
}

function expectedMtime(input: Record<string, unknown>): number | undefined {
  if (input.expected_mtime === undefined || input.expected_mtime === null) {
    return undefined;
  }
  const value =
    typeof input.expected_mtime === "number"
      ? input.expected_mtime
      : Number(input.expected_mtime);
  if (!Number.isFinite(value) || value < 0) {
    throw new WriteToolError("expected_mtime must be a non-negative number.");
  }
  return value;
}

function relativeTo(workspacePath: string, abs: string): string {
  let root = path.resolve(workspacePath);
  try {
    root = fs.realpathSync(root);
  } catch {
    // keep the resolved root when it cannot be canonicalised
  }
  return path.relative(root, abs).split(path.sep).join("/");
}

function readNote(abs: string, rel: string): string {
  try {
    return fs.readFileSync(abs, "utf8");
  } catch {
    throw new WriteToolError(`${rel} does not exist or cannot be read.`);
  }
}

function writeAtomic(
  abs: string,
  content: string,
  verify: () => void,
  keepMode: boolean,
): number {
  let mode: number | undefined;
  if (keepMode) {
    try {
      mode = fs.statSync(abs).mode & 0o777;
    } catch {
      mode = undefined;
    }
  }
  const tmp = path.join(
    path.dirname(abs),
    `.${path.basename(abs)}.flow-${crypto.randomBytes(6).toString("hex")}.tmp`,
  );
  fs.writeFileSync(tmp, content, "utf8");
  try {
    if (mode !== undefined) fs.chmodSync(tmp, mode);
    // Re-check the mtime guard as late as possible before the rename.
    verify();
    fs.renameSync(tmp, abs);
  } catch (err) {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // best-effort cleanup
    }
    throw err;
  }
  return fs.statSync(abs).mtimeMs;
}

function checkMtime(
  abs: string,
  rel: string,
  input: Record<string, unknown>,
): number {
  let mtimeMs: number;
  try {
    mtimeMs = fs.statSync(abs).mtimeMs;
  } catch {
    throw new WriteToolError(`${rel} does not exist or cannot be read.`);
  }
  const expected = expectedMtime(input);
  if (expected !== undefined && mtimeMs !== expected) {
    throw new WriteToolError(
      `${rel} changed on disk (expected_mtime ${expected}, on-disk mtimeMs ${mtimeMs}); read the note again and retry.`,
    );
  }
  return mtimeMs;
}

/** Replace a note's full content, atomically, with an optional mtime guard. */
export function updateNoteContent(
  workspacePath: string,
  input: Record<string, unknown>,
  options: WriteToolOptions = {},
): NoteContentResult {
  const abs = resolveNoteInsideWorkspace(workspacePath, input.file, "file");
  const rel = relativeTo(workspacePath, abs);
  const content = contentText(input);
  const source = readNote(abs, rel);
  const mtimeMs = checkMtime(abs, rel, input);
  if (source === content) {
    return {
      file: rel,
      summary: `${rel} already has this content; nothing changed.`,
      changed: false,
      mtimeMs,
    };
  }
  if (options.dryRun) {
    return {
      file: rel,
      summary: `Would update ${rel}.`,
      dryRun: true,
      preview: content,
      changed: true,
    };
  }
  const nextMtime = writeAtomic(
    abs,
    content,
    () => {
      checkMtime(abs, rel, input);
    },
    true,
  );
  return {
    file: rel,
    summary: `Updated ${rel}.`,
    changed: true,
    mtimeMs: nextMtime,
  };
}

/** Append markdown verbatim to a note, atomically, with an optional mtime guard. */
export function appendNoteContent(
  workspacePath: string,
  input: Record<string, unknown>,
  options: WriteToolOptions = {},
): NoteContentResult {
  const abs = resolveNoteInsideWorkspace(workspacePath, input.file, "file");
  const rel = relativeTo(workspacePath, abs);
  const content = contentText(input);
  const source = readNote(abs, rel);
  checkMtime(abs, rel, input);
  const next = `${source}${content}`;
  if (options.dryRun) {
    return {
      file: rel,
      summary: `Would append to ${rel}.`,
      dryRun: true,
      preview: next,
      changed: true,
    };
  }
  const mtimeMs = writeAtomic(
    abs,
    next,
    () => {
      checkMtime(abs, rel, input);
    },
    true,
  );
  return {
    file: rel,
    summary: `Appended to ${rel}.`,
    changed: true,
    mtimeMs,
  };
}
