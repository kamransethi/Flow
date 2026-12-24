/**
 * Apply matrix for the Link Integrity Pipeline (spec 202 FR-003): routes one
 * planned edit to the authoritative copy of a file — atomic disk write for
 * closed or clean files, a serialized `WorkspaceEdit` for a dirty
 * `TextDocument`, the Flow webview seam for a registered host — and skips
 * divergent or stale buffers.
 */

import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { logError } from "../../../core/logger";
import { enqueueDocumentEdit } from "../../../core/documentEditQueue";
import { toErrorMessage } from "../../../shared/errorUtils";
import { getFlowDocumentHostsForPath } from "../../../editor/flowDocumentHosts";

const SCOPE = "[LinkIntegrity]";

export type EditOutcome =
  | "applied-disk"
  | "applied-buffer"
  | "applied-webview"
  | "skipped-divergent"
  | "skipped-stale"
  | "failed";

export function isAppliedOutcome(outcome: EditOutcome | undefined): boolean {
  return outcome !== undefined && outcome.startsWith("applied-");
}

export function pathKey(fsPath: string): string {
  const resolved = path.resolve(fsPath);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

export function relFromWorkspace(
  absPath: string,
  workspacePath: string,
): string {
  return path.relative(workspacePath, absPath).split(path.sep).join("/");
}

/** Writes text atomically: sibling temp file, then rename over the target. */
async function writeFileAtomic(fsPath: string, content: string): Promise<void> {
  const tmp = path.join(
    path.dirname(fsPath),
    `.${path.basename(fsPath)}.flowfix-${crypto.randomBytes(6).toString("hex")}.tmp`,
  );
  fs.writeFileSync(tmp, content, "utf8");
  try {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await fs.promises.rename(tmp, fsPath);
        return;
      } catch (err) {
        lastError = err;
        const code = (err as NodeJS.ErrnoException).code;
        if (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES") {
          break;
        }
        await new Promise<void>((resolve) =>
          setTimeout(resolve, 25 * (attempt + 1)),
        );
      }
    }
    throw lastError;
  } finally {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {
      /* best-effort cleanup */
    }
  }
}

export async function applyIntegrityEdit(
  edit: { fsPath: string; newContent: string; workspacePath: string },
  plannedText: string | undefined,
  output: vscode.OutputChannel,
): Promise<EditOutcome> {
  const key = pathKey(edit.fsPath);
  const dirtyDocs = (vscode.workspace.textDocuments ?? []).filter(
    (doc) =>
      doc.uri?.scheme === "file" &&
      pathKey(doc.uri.fsPath) === key &&
      doc.isDirty,
  );
  if (dirtyDocs.length > 1) {
    const contents = new Set(dirtyDocs.map((doc) => doc.getText()));
    if (contents.size > 1) {
      output.appendLine(
        `  skipped ${relFromWorkspace(edit.fsPath, edit.workspacePath)}: diverging unsaved buffers`,
      );
      return "skipped-divergent";
    }
  }
  if (dirtyDocs.length > 0) {
    const doc = dirtyDocs[0];
    const rel = relFromWorkspace(edit.fsPath, edit.workspacePath);
    const changedDuringRepair = (): boolean =>
      plannedText !== undefined && doc.getText() !== plannedText;
    if (changedDuringRepair()) {
      output.appendLine(`  skipped ${rel}: buffer changed during repair`);
      return "skipped-stale";
    }
    const host = getFlowDocumentHostsForPath(edit.fsPath)[0];
    if (host) {
      try {
        const ok = await host.deliverBufferEdit(edit.newContent, plannedText);
        if (ok) return "applied-webview";
      } catch (err) {
        logError(
          SCOPE,
          `Webview delivery failed for ${rel}: ${toErrorMessage(err)}`,
          { toast: false },
        );
      }
      if (changedDuringRepair()) {
        output.appendLine(`  skipped ${rel}: buffer changed during repair`);
        return "skipped-stale";
      }
      output.appendLine(`  failed ${rel}: webview buffer not updated`);
      return "failed";
    }
    // Serialized on the shared per-document queue so a webview save or
    // another in-flight fix for the same document cannot interleave.
    const outcome = await enqueueDocumentEdit<EditOutcome>(
      doc.uri.toString(),
      async () => {
        if (changedDuringRepair()) {
          output.appendLine(`  skipped ${rel}: buffer changed during repair`);
          return "skipped-stale";
        }
        if (!doc.isDirty) {
          // The user saved or closed the buffer while the fix waited: disk is
          // authoritative again, so route to the atomic disk write.
          try {
            await writeFileAtomic(edit.fsPath, edit.newContent);
            return "applied-disk";
          } catch (err) {
            logError(
              SCOPE,
              `Disk write failed for ${rel} (file may be locked): ${toErrorMessage(err)}`,
              { toast: false },
            );
            return "failed";
          }
        }
        const docEdit = new vscode.WorkspaceEdit();
        const range = new vscode.Range(
          doc.positionAt(0),
          doc.positionAt(doc.getText().length),
        );
        docEdit.replace(doc.uri, range, edit.newContent);
        const ok = await vscode.workspace.applyEdit(docEdit);
        if (!ok) {
          output.appendLine(`  failed ${rel}: buffer edit rejected`);
          return "failed";
        }
        return "applied-buffer";
      },
    );
    if (outcome === undefined) {
      output.appendLine(`  failed ${rel}: buffer edit failed`);
      return "failed";
    }
    return outcome;
  }
  try {
    await writeFileAtomic(edit.fsPath, edit.newContent);
    return "applied-disk";
  } catch (err) {
    logError(
      SCOPE,
      `Disk write failed for ${relFromWorkspace(edit.fsPath, edit.workspacePath)} (file may be locked): ${toErrorMessage(err)}`,
      { toast: false },
    );
    return "failed";
  }
}
