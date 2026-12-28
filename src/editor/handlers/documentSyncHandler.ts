/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * Document synchronization between VS Code TextDocument and webview.
 * Owns edit queuing, feedback-loop prevention.
 */

import * as path from "path";
import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import { reviewSourceName } from "../../services/hostAgent";
import { postToWebview } from "../messageRouter";
import { logError } from "../../core/logger";
import { enqueueDocumentEdit } from "../../core/documentEditQueue";
import { toErrorMessage } from "../../shared/errorUtils";
import { computeMinimalTextEdit } from "../../shared/minimalTextEdit";
import {
  hasPendingImagePlaceholder,
  removePendingImagePlaceholder,
  replacePendingImagePlaceholder,
} from "../../shared/pendingImage";

/**
 * The settings snapshot sent alongside document content on the initial
 * webview load. Deliberately a loose index signature (rather than
 * `SettingsUpdatePayload` directly) so tests can pass a minimal stub —
 * the real caller (`MarkdownEditorProvider.getWebviewSettings`) is typed
 * as `SettingsUpdatePayload` at its own declaration, which is where the
 * SETTINGS_UPDATE payload shape is actually enforced (spec 105).
 */
export interface WebviewSettings {
  [key: string]: unknown;
}

/**
 * Manages document sync state between the VS Code host and the webview editor.
 *
 * Owns two pieces of per-document state:
 * - `pendingEdits` — timestamp of last webview-originated edit (feedback-loop guard)
 * - `lastWebviewContent` — last content sent to/from webview (redundancy guard)
 * - `editQueue` — promise queue per document (serialise overlapping edits)
 */
export class DocumentSync {
  private pendingEdits = new Map<string, number>();
  private lastWebviewContent = new Map<string, string>();
  /** placeholderId -> final relative path, or null when the upload failed. */
  private pendingImageResults = new Map<string, string | null>();

  constructor(private readonly getWebviewSettings: () => WebviewSettings) {}

  /** Remember the outcome of SAVE_IMAGE so late/hidden edits reconcile. */
  recordPendingImageResult(
    placeholderId: string,
    finalSrc: string | null,
  ): void {
    this.pendingImageResults.set(placeholderId, finalSrc);
  }

  private reconcilePendingImages(content: string): string {
    let out = content;
    for (const [id, result] of this.pendingImageResults) {
      if (!hasPendingImagePlaceholder(out, id)) continue;
      out =
        result === null
          ? removePendingImagePlaceholder(out, id)
          : replacePendingImagePlaceholder(out, id, result);
    }
    return out;
  }

  /**
   * Send document content to webview.
   * Skips update if it's from a recent webview edit (avoid feedback loop).
   *
   * Sends the full original content as-is to TipTap, which handles YAML frontmatter
   * natively via its Markdown extension. Webview displays frontmatter in a separate panel.
   */
  async updateWebview(
    document: vscode.TextDocument,
    webview: vscode.Webview,
    force = false,
  ): Promise<void> {
    const docUri = document.uri.toString();
    const lastEditTime = this.pendingEdits.get(docUri);
    const currentContent = document.getText();

    // Skip update if content matches what we already sent from the webview
    const lastSentContent = this.lastWebviewContent.get(docUri);
    if (
      !force &&
      lastSentContent !== undefined &&
      lastSentContent === currentContent
    ) {
      return;
    }

    // Skip update if this change came from webview within last 100ms
    // This prevents feedback loops while allowing external Git changes to sync
    if (!force && lastEditTime && Date.now() - lastEditTime < 100) {
      return;
    }

    this.lastWebviewContent.set(docUri, currentContent);

    // Get skip warning setting
    const settings = this.getWebviewSettings();

    // Get file modification time if this is a real file on disk
    let fileModifiedTime = 0;
    if (document.uri.scheme === "file") {
      try {
        const stat = await vscode.workspace.fs.stat(document.uri);
        fileModifiedTime = stat.mtime;
      } catch {
        // If we can't stat the file, just use 0
      }
    }

    // Say who changed the file before the update lands, so the conflict and
    // review bars never show a name cached from an earlier change (spec 153 B1).
    if (document.uri.scheme === "file") {
      await postToWebview(webview, MessageType.REVIEW_SOURCE, {
        agentName: await reviewSourceName(document.uri.fsPath),
      });
    }

    const fsPath =
      document.uri.scheme === "file" && document.uri.fsPath
        ? document.uri.fsPath
        : "";
    const documentName =
      (fsPath ? path.basename(fsPath) : "") ||
      document.uri.path?.split("/").filter(Boolean).pop() ||
      "Untitled";
    const folder =
      vscode.workspace.getWorkspaceFolder(document.uri) ??
      vscode.workspace.workspaceFolders?.[0];
    let documentSubtitle = "";
    if (folder) {
      const workspacePath = folder.uri?.fsPath ?? "";
      const workspaceName =
        folder.name || (workspacePath ? path.basename(workspacePath) : "");
      const relative =
        fsPath && workspacePath
          ? path.relative(workspacePath, fsPath).split(path.sep).join("/")
          : "";
      const dir = relative ? path.posix.dirname(relative) : "";
      documentSubtitle = [workspaceName, dir && dir !== "." ? dir : ""]
        .filter(Boolean)
        .join(" / ");
    }

    webview.postMessage({
      type: MessageType.UPDATE,
      content: currentContent,
      fileModifiedTime,
      documentFsPath: fsPath || undefined,
      documentName,
      documentSubtitle,
      ...settings,
    });
  }

  /**
   * Apply edits from webview to TextDocument.
   * Marks the edit with a timestamp to prevent feedback loops.
   *
   * @param content - Full markdown content from webview (with YAML frontmatter if present)
   * @param document - Target VS Code document to update
   * @returns Promise resolving to true if edit succeeded, false otherwise
   * @throws Never - errors are caught and shown to user
   */
  async applyEdit(
    content: string,
    document: vscode.TextDocument,
  ): Promise<boolean> {
    const docUri = document.uri.toString();
    const oldText = document.getText();
    content = this.reconcilePendingImages(content);
    const eol = document.eol === vscode.EndOfLine.CRLF ? "\r\n" : "\n";

    // Spec 146: replace only the changed range (common prefix and suffix
    // trimmed, EOL-aware), so untouched text is never rewritten and editor
    // undo, markers and scroll stay put. Null means equal once LF-normalised.
    const change = computeMinimalTextEdit(oldText, content, eol);
    if (!change) return true;

    // Mark this edit to prevent feedback loop; only record the predicted text
    // once the edit has actually been applied.
    this.pendingEdits.set(docUri, Date.now());
    const nextText =
      oldText.slice(0, change.start) + change.text + oldText.slice(change.end);

    const edit = new vscode.WorkspaceEdit();
    edit.replace(
      document.uri,
      new vscode.Range(
        document.positionAt(change.start),
        document.positionAt(change.end),
      ),
      change.text,
    );

    try {
      const success = await vscode.workspace.applyEdit(edit);
      if (!success) {
        const errorMsg =
          "Failed to save changes. The file may be read-only or locked.";
        vscode.window.showErrorMessage(errorMsg);
        logError("documentSync", `applyEdit failed: ${docUri}`, {
          toast: false,
        });
      } else {
        this.lastWebviewContent.set(docUri, nextText);
      }
      return success;
    } catch (error) {
      const errorMsg =
        error instanceof Error
          ? `Failed to save changes: ${error.message}`
          : "Failed to save changes: Unknown error";
      vscode.window.showErrorMessage(errorMsg);
      logError("documentSync", `applyEdit exception: ${error}`, {
        toast: false,
      });
      return false;
    }
  }

  /**
   * Marks `document` dirty without changing its text, so closing the tab
   * prompts to save. Used when the webview could not serialize its edits
   * (spec 135 AC6): the file stays as it was, but the user is not allowed to
   * lose the unsaved edits silently. VS Code has no "set dirty" API; an
   * insert followed by its removal leaves the text unchanged and the version
   * past the saved one. No-op when the document is already dirty.
   *
   * @returns true when the document is dirty afterwards
   */
  async markDirty(document: vscode.TextDocument): Promise<boolean> {
    if (document.isDirty) return true;
    const docUri = document.uri.toString();
    const text = document.getText();
    const end = document.positionAt(text.length);
    // The webview already shows this content: don't echo either step back.
    this.lastWebviewContent.set(docUri, text);
    try {
      this.pendingEdits.set(docUri, Date.now());
      const insert = new vscode.WorkspaceEdit();
      insert.replace(document.uri, new vscode.Range(end, end), " ");
      if (!(await vscode.workspace.applyEdit(insert))) return false;
      this.pendingEdits.set(docUri, Date.now());
      const remove = new vscode.WorkspaceEdit();
      remove.replace(
        document.uri,
        new vscode.Range(end, document.positionAt(text.length + 1)),
        "",
      );
      if (!(await vscode.workspace.applyEdit(remove))) return false;
    } catch (error) {
      logError(
        "documentSync",
        `Could not mark the document as unsaved: ${toErrorMessage(error)}`,
        { toast: false },
      );
      return false;
    }
    return document.isDirty;
  }

  /**
   * Helper to enqueue an operation for a specific document URI.
   * Ensures edits are processed sequentially to avoid conflicts (shared with
   * the Link Integrity Pipeline's in-memory fixes through the core queue).
   */
  async enqueueEdit(docUri: string, editFn: () => Promise<any>): Promise<any> {
    return enqueueDocumentEdit(docUri, editFn);
  }

  /**
   * Clean up tracking state for a disposed document.
   */
  cleanup(docUri: string) {
    this.pendingEdits.delete(docUri);
    this.lastWebviewContent.delete(docUri);
  }

  // Tip: frontmatter is handled natively by the Markdown/TipTap stack now.
}
