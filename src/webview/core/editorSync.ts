/**
 * editorSync.ts — Document save, edit, and sync functions extracted from editor.ts.
 *
 * All functions receive the shared EditorState object so they can be tested and
 * reused without closing over module-level globals.
 *
 * Usage:
 *   const sync = createEditorSync(state, deps);
 *   sync.saveDocument();
 *   sync.debouncedUpdate();
 */

import type { Editor } from "@tiptap/core";
import type { EditorState } from "./editorState";
import {
  MessageType,
  type WebviewToHostPayloadMap,
} from "../../shared/messageTypes";
import {
  getEditorMarkdownForSync,
  isMarkdownSerializationError,
  type MarkdownSerializationError,
} from "../utils/markdownSerialization";
import { buildOutlineFromEditor } from "../utils/outline";
import { debounce } from "../utils/debounce";
import { toErrorMessage } from "../../shared/errorUtils";
import { hashString, createRequestId } from "./editorUtils";
import {
  hasPendingImageSaves,
  getPendingImageCount,
} from "../utils/imageUploadState";
import {
  flushAllPending,
  saveAllExternalDrafts,
} from "./pendingExternalWrites";

/** Minimal VS Code webview API surface needed by sync functions. */
export type SyncVscodeApi = {
  postMessage(msg: Record<string, unknown>): void;
};

/** Side-effect injections so editorSync.ts stays testable without globals. */
export type EditorSyncDeps = {
  vscode: SyncVscodeApi;
  reportIssue: (
    level: "error" | "warn" | "info",
    message: string,
    details?: unknown,
  ) => void;
  showError: (code: string, message: string, error?: unknown) => void;
  log: (...args: unknown[]) => void;
  /** Called with every full document (with frontmatter) sent to the host. */
  onContentSent?: (content: string) => void;
};

export type EditorSync = ReturnType<typeof createEditorSync>;

/** Shared code so a save and the auto-sync after it raise one error, not two. */
const BLOCK_SERIALIZATION_ERROR_CODE = "save-block-serialization";

/** User-facing text when a block could not be serialized (spec 135 AC6). */
export function blockSerializationErrorMessage(
  error: MarkdownSerializationError,
): string {
  return `Save blocked: a ${error.blockType} block could not be converted to Markdown, so the file was not changed. Your edits are still in the editor.`;
}

/**
 * Re-attaches the frontmatter `FrontmatterService.loadFromDocument` split off
 * on load, with the blank lines that separated it from the body
 * (`getBodySeparator`). Exported so the save path's load/save pairing can be
 * tested.
 */
export function restoreFrontmatter(
  markdown: string,
  rawYaml: string | null,
  separator = "",
): string {
  if (rawYaml === null) return markdown;
  const body = markdown.replace(/^\n+/, "");
  const yaml = rawYaml.length > 0 ? `${rawYaml}\n` : "";
  return `---\n${yaml}---\n${separator}${body}`;
}

/**
 * Create the editor sync API bound to a specific state object.
 * Call once during editor initialisation.
 */
export function createEditorSync(state: EditorState, deps: EditorSyncDeps) {
  const { vscode, reportIssue, showError, log, onContentSent } = deps;
  let saveInFlight: Promise<void> | null = null;
  /** A block failed to serialize since the last content was sent. */
  let saveBlocked = false;

  // ── Content deduplication ──────────────────────────────────────────────────

  function trackSentContent(content: string): void {
    saveBlocked = false;
    state.lastSentContentHash = hashString(content);
    state.lastSentTimestamp = Date.now();
    onContentSent?.(content);
  }

  // ── Outline update ─────────────────────────────────────────────────────────

  function pushOutlineUpdate(): void {
    if (!state.editor) return;
    try {
      const outline = buildOutlineFromEditor(state.editor);
      vscode.postMessage({ type: MessageType.OUTLINE_UPDATED, outline });
      vscode.postMessage({
        type: MessageType.NAVIGATION_CONTEXT_REQUEST,
        requestId: createRequestId("nav"),
      });
    } catch (error) {
      console.warn("[Flow] Failed to build outline:", error);
    }
  }

  const scheduleOutlineUpdate = debounce(pushOutlineUpdate, 250);

  // ── Incremental wikilink diff ──────────────────────────────────────────────

  function extractWikilinksFromDoc(editorInstance: Editor): Set<string> {
    const result = new Set<string>();
    const json = editorInstance.getJSON();
    function walk(node: {
      type?: string;
      attrs?: Record<string, unknown>;
      content?: unknown[];
    }) {
      if (
        node.type === "wikilink" &&
        typeof node.attrs?.identifier === "string"
      ) {
        result.add(node.attrs.identifier as string);
      }
      (node.content ?? []).forEach((child) =>
        walk(
          child as {
            type?: string;
            attrs?: Record<string, unknown>;
            content?: unknown[];
          },
        ),
      );
    }
    walk(json);
    return result;
  }

  function diffAndSendWikilinkChange(editorInstance: Editor): void {
    const current = extractWikilinksFromDoc(editorInstance);
    const added = [...current].filter((id) => !state.prevWikilinks.has(id));
    const removed = [...state.prevWikilinks].filter((id) => !current.has(id));
    state.prevWikilinks = current;
    if (added.length > 0 || removed.length > 0) {
      vscode.postMessage({ type: MessageType.WIKILINK_DIFF, added, removed });
    }
  }

  const scheduleWikilinkDiff = debounce(() => {
    if (state.editor) diffAndSendWikilinkChange(state.editor);
  }, 300);

  // ── Save / edit ────────────────────────────────────────────────────────────

  function saveDocument(): Promise<void> {
    if (saveInFlight) return saveInFlight;
    saveInFlight = performSave().finally(() => {
      saveInFlight = null;
    });
    return saveInFlight;
  }

  async function performSave(): Promise<void> {
    if (!state.editor) return;
    await flushAllPending();
    const externalResult = await saveAllExternalDrafts();
    try {
      if (state.updateTimeout) {
        clearTimeout(state.updateTimeout);
        state.updateTimeout = null;
      }

      const markdown = getEditorMarkdownForSync(state.editor, {
        compressTables: state.compressTables,
        trimBlankLines: state.trimBlankLines,
      });
      const plainTextLength = state.editor.getText().trim().length;
      const saveRequestId = createRequestId("save");
      const contentHash = hashString(markdown);

      if (markdown.length === 0 && plainTextLength > 0) {
        const details = {
          requestId: saveRequestId,
          plainTextLength,
          docSize: state.editor.state.doc.content.size,
        };
        console.error(
          "[Flow] Serialization produced empty markdown for non-empty document",
          details,
        );
        reportIssue(
          "error",
          "[SAVE] Serialization produced empty markdown for non-empty document; save blocked to prevent data loss",
          details,
        );
        showError(
          "save-serialization-empty",
          "Save blocked: serialization returned empty output for a non-empty document. Please share editor logs with support.",
        );
        return;
      }

      const withFrontmatter = restoreFrontmatter(
        markdown,
        state.frontmatterService.getRawYaml(),
        state.frontmatterService.getBodySeparator(),
      );
      trackSentContent(withFrontmatter);

      log(
        `[Flow][SAVE][${saveRequestId}] Dispatching saveAndEdit (len=${markdown.length}, hash=${contentHash})`,
      );

      vscode.postMessage({
        type: MessageType.SAVE_AND_EDIT,
        content: withFrontmatter,
        requestId: saveRequestId,
      });
      if (externalResult.failed.length > 0) {
        vscode.postMessage({
          type: MessageType.SHOW_ERROR,
          message: `Saved the Markdown file, but could not save: ${externalResult.failed.join(
            ", ",
          )}. Use Save again or the container save button to retry.`,
        });
      }
    } catch (error) {
      if (isMarkdownSerializationError(error)) {
        reportBlockSerializationError("[SAVE]", error, true);
        return;
      }
      console.error("[Flow] Error saving document:", error);
      reportIssue("error", "[SAVE] Exception while preparing save payload", {
        error: toErrorMessage(error),
      });
      showError(
        "save-exception",
        "Save failed while preparing document content.",
        error,
      );
    }
  }

  /**
   * Every failure posts SAVE_BLOCKED, so the host keeps the document dirty
   * and closing the tab still prompts (spec 135 AC6); the host ignores it
   * while the document is already dirty. One failure episode (until content
   * is sent again) raises one error, however many debounced syncs fail; an
   * explicit save (`userSave`) always reports, so the keypress gets feedback.
   */
  function reportBlockSerializationError(
    scope: string,
    error: MarkdownSerializationError,
    userSave = false,
  ): void {
    const blocked: WebviewToHostPayloadMap[typeof MessageType.SAVE_BLOCKED] = {
      blockType: error.blockType,
    };
    vscode.postMessage({ type: MessageType.SAVE_BLOCKED, ...blocked });
    const firstInEpisode = !saveBlocked;
    saveBlocked = true;
    if (!firstInEpisode && !userSave) return;
    reportIssue(
      "error",
      `${scope} A block serializer failed; nothing was sent to the host`,
      { blockType: error.blockType, error: error.message },
    );
    showError(
      BLOCK_SERIALIZATION_ERROR_CODE,
      blockSerializationErrorMessage(error),
      error,
    );
  }

  function immediateUpdate(): void {
    if (!state.editor) return;
    void saveDocument();
  }

  function sendPendingEdit(force = false): void {
    try {
      if (!state.editor) return;

      const markdown = getEditorMarkdownForSync(state.editor, {
        compressTables: state.compressTables,
        trimBlankLines: state.trimBlankLines,
      });
      log(`[Flow] debouncedUpdate firing (len=${markdown.length})...`);

      if (markdown.length === 0 && state.editor.getText().trim().length > 0) {
        const details = {
          plainTextLength: state.editor.getText().trim().length,
          docSize: state.editor.state.doc.content.size,
        };
        console.error(
          "[Flow] Debounced sync produced empty markdown for non-empty document",
          details,
        );
        reportIssue(
          "error",
          "[SYNC] Debounced sync produced empty markdown for non-empty document; sync skipped",
          details,
        );
        showError(
          "sync-serialization-empty",
          "Auto-sync skipped because serialization returned empty output for non-empty content.",
        );
        state.updateTimeout = null;
        return;
      }

      if (hasPendingImageSaves() && !force) {
        const count = getPendingImageCount();
        log(
          `[Flow] Delaying document sync - ${count} image(s) still being saved`,
        );
        debouncedUpdate();
        return;
      }
      // On hide (force) send the current document even with image saves in
      // flight: retain-off destroys the webview, and losing the whole edit is
      // worse than persisting the image node until IMAGE_SAVED replaces it.

      const withFrontmatter = restoreFrontmatter(
        markdown,
        state.frontmatterService.getRawYaml(),
        state.frontmatterService.getBodySeparator(),
      );
      vscode.postMessage({
        type: MessageType.EDIT,
        content: withFrontmatter,
      });
      state.updateTimeout = null;
      trackSentContent(withFrontmatter);
    } catch (error) {
      state.updateTimeout = null;
      if (isMarkdownSerializationError(error)) {
        reportBlockSerializationError("[SYNC]", error);
        return;
      }
      console.error("[Flow] Error in debounced update:", error);
    }
  }

  function debouncedUpdate(_unused?: string): void {
    if (state.updateTimeout) {
      clearTimeout(state.updateTimeout);
    }

    state.updateTimeout = window.setTimeout(() => sendPendingEdit(), 300);
  }

  /** Flush a queued EDIT now (hide/pagehide) so retain-off keeps recent keys. */
  function flushPendingEdit(): void {
    if (state.updateTimeout === null) return;
    clearTimeout(state.updateTimeout);
    state.updateTimeout = null;
    sendPendingEdit(true);
  }

  return {
    reportBlockSerializationError,
    trackSentContent,
    pushOutlineUpdate,
    scheduleOutlineUpdate,
    extractWikilinksFromDoc,
    diffAndSendWikilinkChange,
    scheduleWikilinkDiff,
    saveDocument,
    immediateUpdate,
    debouncedUpdate,
    flushPendingEdit,
  };
}
