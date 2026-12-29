/** Workspace path safety and file IO shared by the flow write tools. */
import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";

export class WriteToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WriteToolError";
  }
}

export interface WriteToolOptions {
  /** Compute the result and preview without writing anything. */
  dryRun?: boolean;
}

export interface WriteToolResult {
  /** Workspace-relative path of the file that changed or was created. */
  file: string;
  summary: string;
  dryRun?: boolean;
  preview?: string;
}

export function dryRunResult(
  file: string,
  summary: string,
  preview: string,
): WriteToolResult {
  return { file, summary, dryRun: true, preview };
}

export function text(value: unknown, name: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new WriteToolError(`${name} must be a non-empty string.`);
  }
  return value.trim();
}

export function isInside(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

export function realOrSelf(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return p;
  }
}

/**
 * Absolute path of `p` (workspace-relative or absolute) when it lies inside
 * the workspace, symlinks resolved; otherwise a refusal.
 */
export function resolveInsideWorkspace(
  workspacePath: string,
  p: unknown,
  name = "path",
): string {
  const value = text(p, name);
  if (!workspacePath) {
    throw new WriteToolError(
      "No workspace. Pass the `workspace` argument (absolute path of the workspace root).",
    );
  }
  const root = realOrSelf(path.resolve(workspacePath));
  const abs = path.resolve(root, value);
  // Resolve symlinks of the deepest existing ancestor, so a link inside the
  // workspace that points out of it is refused too.
  let existing = abs;
  while (!fs.existsSync(existing) && existing !== path.dirname(existing)) {
    existing = path.dirname(existing);
  }
  const resolved = path.join(
    realOrSelf(existing),
    path.relative(existing, abs),
  );
  if (!isInside(root, resolved)) {
    throw new WriteToolError(
      `${value} is outside the workspace; refusing to write.`,
    );
  }
  return resolved;
}

export const NOTE_EXTENSIONS = new Set([".md", ".markdown"]);

/** A note is a Markdown file: the write tools never touch json, yml, sh or anything else. */
export function resolveNoteInsideWorkspace(
  workspacePath: string,
  p: unknown,
  name = "path",
): string {
  const abs = resolveInsideWorkspace(workspacePath, p, name);
  if (!NOTE_EXTENSIONS.has(path.extname(abs).toLowerCase())) {
    throw new WriteToolError(
      `${name} must be a Markdown note (.md or .markdown); refusing to write ${String(p).trim()}.`,
    );
  }
  return abs;
}

/**
 * The workspace a write tool may act on. An agent-supplied `workspace` is
 * honoured only when it is one of `allowed` (the open workspace folders,
 * FLOW_WORKSPACE_PATH, the server's indexed default); otherwise refused, so a
 * call cannot widen the boundary to `/`. Blank means the first allowed root.
 */
export function resolveWriteWorkspace(
  requested: unknown,
  allowed: ReadonlyArray<string | undefined>,
): string {
  const roots = allowed.filter((r): r is string => !!r && r.trim() !== "");
  if (roots.length === 0) {
    throw new WriteToolError(
      "No workspace is open. Open a workspace folder (or set FLOW_WORKSPACE_PATH) first.",
    );
  }
  const want = typeof requested === "string" ? requested.trim() : "";
  if (!want) return roots[0];
  const real = (p: string) => realOrSelf(path.resolve(p));
  const hit = roots.find((r) => real(r) === real(want));
  if (!hit) {
    throw new WriteToolError(
      "The workspace argument is not an open workspace; refusing to write.",
    );
  }
  return hit;
}

export function relativeTo(workspacePath: string, abs: string): string {
  const root = realOrSelf(path.resolve(workspacePath));
  return path.relative(root, abs).split(path.sep).join("/");
}
export function readNote(abs: string, shown: string): string {
  try {
    return fs.readFileSync(abs, "utf8");
  } catch {
    throw new WriteToolError(`${shown} does not exist or cannot be read.`);
  }
}
// Root bypasses mode bits, but a file marked read-only must still be refused.
export function isReadOnlyOnDisk(abs: string): boolean {
  if (process.platform === "win32") return false;
  try {
    return (fs.statSync(abs).mode & 0o222) === 0;
  } catch {
    return false;
  }
}
function removeFile(file: string): void {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    // best-effort cleanup
  }
}

function writeError(err: unknown, rel: string): WriteToolError {
  if (err instanceof WriteToolError) return err;
  const code = (err as NodeJS.ErrnoException).code;
  if (code === "EEXIST")
    return new WriteToolError(`${rel} already exists; it was not overwritten.`);
  if (code === "EPERM" || code === "EACCES" || code === "EROFS")
    return new WriteToolError(
      `Cannot write ${rel}: it is read-only, locked or permission denied.`,
    );
  const detail = err instanceof Error ? err.message : String(err);
  return new WriteToolError(`Could not write ${rel}: ${detail}`);
}

function writeTempFile(abs: string, content: string, rel: string): string {
  for (let attempt = 0; attempt < 5; attempt++) {
    const tmp = path.join(
      path.dirname(abs),
      `.${path.basename(abs)}.flow-${crypto.randomBytes(6).toString("hex")}.tmp`,
    );
    try {
      fs.writeFileSync(tmp, content, { encoding: "utf8", flag: "wx" });
      return tmp;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "EEXIST" && attempt < 4) continue;
      // A failed write can leave the freshly created temp file behind.
      if (code !== "EEXIST") removeFile(tmp);
      throw writeError(err, rel);
    }
  }
  throw new WriteToolError(
    `Could not write ${rel}: could not allocate a temporary file.`,
  );
}

/**
 * Replace a file through a same-directory temp file + rename, preserving its
 * mode and running `verify` just before the rename. Returns the new mtimeMs.
 */
export function writeAtomicReplace(
  abs: string,
  content: string,
  rel: string,
  verify?: () => void,
): number {
  if (isReadOnlyOnDisk(abs))
    throw new WriteToolError(
      `Cannot write ${rel}: it is read-only, locked or permission denied.`,
    );
  let mode: number | undefined;
  try {
    mode = fs.statSync(abs).mode & 0o777;
  } catch {
    mode = undefined;
  }
  const tmp = writeTempFile(abs, content, rel);
  try {
    if (mode !== undefined) fs.chmodSync(tmp, mode);
    verify?.();
    fs.renameSync(tmp, abs);
  } catch (err) {
    removeFile(tmp);
    throw writeError(err, rel);
  }
  return fs.statSync(abs).mtimeMs;
}

function writeExclusiveFallback(
  abs: string,
  content: string,
  rel: string,
): void {
  let fd: number | undefined;
  try {
    fd = fs.openSync(abs, "wx");
    fs.writeFileSync(fd, content, "utf8");
    fs.closeSync(fd);
    fd = undefined;
  } catch (err) {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close failure while cleaning up
      }
      removeFile(abs);
    }
    throw writeError(err, rel);
  }
}

export function writeAtomicCreate(
  abs: string,
  content: string,
  rel: string,
  linkFile: (existingPath: string, newPath: string) => void = fs.linkSync,
): number {
  if (isReadOnlyOnDisk(abs))
    throw new WriteToolError(
      `Cannot write ${rel}: it is read-only, locked or permission denied.`,
    );
  const tmp = writeTempFile(abs, content, rel);
  try {
    try {
      // Hard-link the complete temp file into place: atomic publish and EEXIST
      // if the target appeared after the caller's exists check.
      linkFile(tmp, abs);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      const noHardLinks =
        code === "ENOSYS" ||
        code === "ENOTSUP" ||
        code === "EOPNOTSUPP" ||
        code === "EXDEV" ||
        code === "EPERM" ||
        code === "EINVAL";
      if (!noHardLinks) throw err;
      // shortcut: filesystems without hard links use an exclusive fd write.
      writeExclusiveFallback(abs, content, rel);
    }
  } catch (err) {
    removeFile(tmp);
    throw writeError(err, rel);
  }
  removeFile(tmp);
  return fs.statSync(abs).mtimeMs;
}

export function writeNoteFile(
  abs: string,
  content: string,
  rel: string,
  flag?: "wx",
): number {
  if (flag === "wx") return writeAtomicCreate(abs, content, rel);
  return writeAtomicReplace(abs, content, rel);
}
