/**
 * messageHandler.ts — Extension-to-webview message dispatcher.
 *
 * Extracted from the monolithic editor.ts to isolate message handling logic.
 * Call `setupMessageHandler(deps)` once during editor boot; it registers the
 * `window.addEventListener('message', ...)` listener and returns a cleanup fn.
 *
 * All external state is accessed via the `MessageHandlerDeps` interface so
 * this module has no module-level mutable state of its own.
 */

import type { Editor } from "@tiptap/core";
import { MessageType } from "../../shared/messageTypes";
import type {
  GitCommit,
  NavigationContextResultPayload,
  NavigationSearchResultPayload,
  NavigationStatusPayload,
  TocPaneController,
} from "./controllerTypes";
import { devLog } from "../utils/devLog";
import { dispatchHostMessage } from "./hostMessageRouter";
import "./paletteCommandReceiver";
import { fileCache, type CachedFile } from "../utils/fileCache";
import { resolveFileUrlRequest } from "../utils/fileUrl";
import {
  getEditorMarkdownForSync,
  isMarkdownSerializationError,
} from "../utils/markdownSerialization";
import { blockSerializationErrorMessage } from "./editorSync";
import { scrollToHeading, scrollEditorToSlug } from "../utils/scrollToHeading";
import { setDocumentIdentity } from "./documentIdentity";

type VsCodeApi = {
  postMessage: (message: unknown) => void;
  getState: () => unknown;
  setState: (state: unknown) => void;
};

/** Dependencies injected from editor.ts via closures over module-level state. */
export interface MessageHandlerDeps {
  /** Called when an UPDATE arrives (answers an outstanding resync request). */
  onUpdateReceived?(): void;
  /** Returns the current TipTap editor instance, or null if not initialized. */
  getEditor(): Editor | null;
  /** Returns true if the DOM is ready for editor initialization. */
  isDomReady(): boolean;
  /** VS Code postMessage API. */
  vscode: VsCodeApi;
  /** Apply extension settings payload from UPDATE / SETTINGS_UPDATE messages. */
  applyWebviewSettings(message: unknown): void;
  /** Initialize the TipTap editor with the given initial markdown content. */
  initializeEditor(content: string): void;
  /** Push a content update from the extension into the running editor. */
  updateEditorContent(content: string): void;
  /** Mark / unmark the document as having unsaved changes. */
  setDocDirty(dirty: boolean): void;
  /** Store the file's last-modified time received from the extension. */
  setFileModifiedTime(t: number): void;
  /** Buffer content to initialize the editor once the DOM is ready. */
  setPendingInitialContent(content: string): void;
  /** Current value of the compressTables setting. */
  getCompressTables(): boolean;
  /** Current value of the trimBlankLines setting. */
  getTrimBlankLines(): boolean;
  /** Returns the current raw YAML frontmatter string, or null if none. */
  getCurrentFrontmatter(): string | null;
  /** TOC pane controller reference, or null if not yet created. */
  getTocPaneController(): TocPaneController | null;
  /** Store the pending navigation references payload. */
  setPendingNavigationReferences(
    refs: NavigationContextResultPayload["references"],
  ): void;
  /** Store the pending navigation search results payload. */
  setPendingNavigationSearchResults(
    results: NavigationSearchResultPayload["results"],
  ): void;
  /** Store the pending navigation status message. */
  setPendingNavigationStatusMessage(msg: string | null): void;
  /** Flush all pending navigation state to the TOC pane. */
  applyNavigationPayloadToPane(): void;
  /** Register a git commit so it can be looked up for diff overlays. */
  addKnownCommit(hash: string, commit: GitCommit): void;
  /** Retrieve a previously registered git commit by hash. */
  getKnownCommit(hash: string): GitCommit | undefined;
}

/**
 * Mark or unmark broken-link CSS classes on editor DOM elements using
 * the authoritative broken status from NAVIGATION_CONTEXT_RESULT.
 *
 * Markdown links are matched by exact href string equality against rawHref.
 * Wikilink nodes are matched by their data-wikilink-id attribute.
 * No client-side path resolution is performed.
 */
function applyBrokenLinkClasses(
  entries: Array<{
    rawHref: string;
    fragment?: string | null;
    linkType: "wikilink" | "markdown";
    broken: boolean;
  }>,
): void {
  const brokenMarkdownHrefs = new Set<string>();
  const validMarkdownHrefs = new Set<string>();
  const brokenWikilinkIds = new Set<string>();
  const validWikilinkIds = new Set<string>();

  for (const entry of entries) {
    if (entry.linkType === "markdown") {
      (entry.broken ? brokenMarkdownHrefs : validMarkdownHrefs).add(
        entry.rawHref,
      );
    } else {
      const id = entry.fragment
        ? `${entry.rawHref}#${entry.fragment}`
        : entry.rawHref;
      (entry.broken ? brokenWikilinkIds : validWikilinkIds).add(
        id.toLowerCase(),
      );
    }
  }

  for (const el of document.querySelectorAll<HTMLElement>(".markdown-link")) {
    const href = el.getAttribute("href");
    if (!href) continue;
    if (brokenMarkdownHrefs.has(href)) {
      el.classList.add("markdown-link-broken");
    } else if (validMarkdownHrefs.has(href)) {
      el.classList.remove("markdown-link-broken");
    }
  }

  for (const el of document.querySelectorAll<HTMLElement>("[data-wikilink]")) {
    const id = (el.getAttribute("data-wikilink-id") ?? "").toLowerCase();
    const [stem, ...rest] = id.split("#");
    const fullId = rest.length ? `${stem}#${rest.join("#")}` : stem;
    // rawTarget stores the basename for path-form wikilinks (e.g. [[notes/MyNote]] → "mynote")
    const basename = stem.split("/").pop() ?? stem;
    const isBroken =
      brokenWikilinkIds.has(fullId) ||
      brokenWikilinkIds.has(stem) ||
      brokenWikilinkIds.has(basename);
    const isValid =
      validWikilinkIds.has(fullId) ||
      (!rest.length &&
        (validWikilinkIds.has(stem) || validWikilinkIds.has(basename)));
    if (isBroken) {
      el.classList.add("wikilink-broken");
      el.setAttribute("data-wikilink-state", "broken");
    } else if (isValid) {
      el.classList.remove("wikilink-broken");
      el.setAttribute("data-wikilink-state", "valid");
    }
  }
}

/**
 * Register the extension→webview message listener.
 * Returns a cleanup function that removes the listener (call on editor destroy).
 */
export function setupMessageHandler(deps: MessageHandlerDeps): () => void {
  const handler = (event: MessageEvent) => {
    try {
      const message = event.data;

      switch (message.type) {
        case MessageType.UPDATE: {
          // First content arrived: drop the "Loading…" placeholder (spec 172).
          document.getElementById("editor-loading")?.remove();
          deps.onUpdateReceived?.();
          deps.applyWebviewSettings(message);

          if (message.fileModifiedTime) {
            deps.setFileModifiedTime(message.fileModifiedTime as number);
          }

          if (message.documentFsPath) {
            window.__editorDocumentFsPath = message.documentFsPath as string;
          }
          setDocumentIdentity(message);

          if (!deps.getEditor()) {
            if (deps.isDomReady()) {
              deps.initializeEditor(message.content as string);
            } else {
              deps.setPendingInitialContent(message.content as string);
            }
            return;
          }

          deps.updateEditorContent(message.content as string);
          break;
        }

        case MessageType.SETTINGS_UPDATE: {
          deps.applyWebviewSettings(message);
          break;
        }

        case MessageType.NAVIGATE_TO_HEADING: {
          const editor = deps.getEditor();
          if (!editor) return;
          scrollToHeading(editor, message.pos as number);
          break;
        }

        case MessageType.SCROLL_TO_ANCHOR: {
          const editor = deps.getEditor();
          if (!editor) return;
          scrollEditorToSlug(editor, message.slug as string);
          break;
        }

        // Note: FILE_SEARCH_RESULTS is not routed here — every
        // FileSearchPicker (the /File Link, /Image popups and the Insert
        // Link dialog's File mode) subscribes to it directly and filters by
        // its own in-flight requestId.

        // CLIPBOARD_TEXT is answered by the pending context-menu Paste in
        // contextMenuClipboard.ts, which listens for its own reply.
        case MessageType.CLIPBOARD_TEXT:
          break;

        case MessageType.FILE_HEADINGS_RESULT: {
          import("./linkDialog")
            .then(({ handleFileHeadingsResult }) => {
              handleFileHeadingsResult(
                message.headings as Array<{
                  text: string;
                  level: number;
                  slug: string;
                }>,
                message.requestId as number,
              );
            })
            .catch((err) => {
              console.error(
                "[Flow] Failed to handle file headings result:",
                err,
              );
              deps.vscode.postMessage({
                type: MessageType.SHOW_ERROR,
                message: "Heading lookup failed. Please try again.",
              });
            });
          break;
        }

        case MessageType.EXPORT_RESULT: {
          if (message.success) {
            deps.vscode.postMessage({
              type: MessageType.SHOW_INFO,
              message: "Document exported successfully!",
            });
          } else {
            deps.vscode.postMessage({
              type: MessageType.SHOW_ERROR,
              message: `Export failed: ${message.error}`,
            });
          }
          break;
        }

        case MessageType.SAVED: {
          if (typeof message.requestId === "string") {
            devLog(
              `[Flow][SAVE][${message.requestId}] Received "saved" signal from extension`,
            );
          } else {
            devLog('[Flow] Received "saved" signal from extension');
          }
          deps.setDocDirty(false);
          break;
        }

        case MessageType.AI_PROMPTS: {
          window.handleAiPromptsResult?.(message.prompts as unknown[]);
          break;
        }

        case MessageType.WORKSPACE_FILES_RESULT: {
          if (message.results) {
            fileCache.setFiles(message.results as CachedFile[]);
          }
          break;
        }

        case MessageType.INSERT_EMOJI: {
          const editor = deps.getEditor();
          if (editor && typeof message.emoji === "string") {
            editor.chain().focus().insertContent(message.emoji).run();
          }
          break;
        }

        case MessageType.SET_OUTLINE_VISIBLE: {
          const ctrl = deps.getTocPaneController();
          if (ctrl && typeof message.visible === "boolean") {
            const targetVisible = message.visible
              ? localStorage.getItem("flowOutlinePaneVisible") !== "false"
              : false;
            ctrl.setVisible(targetVisible);
          }
          break;
        }

        case MessageType.IMAGE_URI_RESOLVED:
          break;

        case MessageType.FRONTMATTER_VALIDATE:
          break;

        case MessageType.FRONTMATTER_SAVE_OVERRIDE: {
          if (message.override === "save-anyway") {
            const editor = deps.getEditor();
            if (editor) {
              let markdown: string;
              try {
                markdown = getEditorMarkdownForSync(editor, {
                  compressTables: deps.getCompressTables(),
                  trimBlankLines: deps.getTrimBlankLines(),
                });
              } catch (error) {
                if (!isMarkdownSerializationError(error)) throw error;
                deps.vscode.postMessage({
                  type: MessageType.SAVE_BLOCKED,
                  blockType: error.blockType,
                });
                deps.vscode.postMessage({
                  type: MessageType.SHOW_ERROR,
                  message: blockSerializationErrorMessage(error),
                });
                break;
              }
              // MessageType.UPDATE is host→webview only (HostToWebviewPayloadMap)
              // — the host has no incoming handler for it. This used to silently
              // do nothing: the "Save Anyway" button applied no edit at all.
              // MessageType.EDIT is the correct webview→host type for "apply
              // this content to the document" (handleEdit in editSaveHandler.ts).
              deps.vscode.postMessage({
                type: MessageType.EDIT,
                content: markdown,
              });
            }
          } else if (message.override === "return-to-fix") {
            deps.vscode.postMessage({ type: MessageType.READY });
          }
          break;
        }

        case MessageType.FRONTMATTER_ERROR: {
          devLog("[Flow] Front matter error:", message.error);
          break;
        }

        case MessageType.NAVIGATION_CONTEXT_RESULT: {
          const payload = message as NavigationContextResultPayload;
          deps.setPendingNavigationReferences(payload.references);
          deps.applyNavigationPayloadToPane();
          applyBrokenLinkClasses(payload.references.outgoing);
          break;
        }

        case MessageType.NAVIGATION_SEARCH_RESULT: {
          const payload = message as NavigationSearchResultPayload;
          deps.setPendingNavigationSearchResults(payload.results);
          deps.applyNavigationPayloadToPane();
          break;
        }

        case MessageType.NAVIGATION_STATUS: {
          const payload = message as NavigationStatusPayload;
          deps.setPendingNavigationStatusMessage(payload.message);
          deps.applyNavigationPayloadToPane();
          break;
        }

        case MessageType.FILE_URL_READY: {
          // A feature-specific caller (e.g. requestFileUrl()) already
          // consumed this reply — don't also run the toolbar's clipboard-copy
          // side effect below.
          if (
            resolveFileUrlRequest(
              message as { requestId?: string; url?: string; error?: string },
            )
          ) {
            break;
          }
          if (message.error) {
            deps.vscode.postMessage({
              type: MessageType.SHOW_ERROR,
              message: `Failed to copy file URL: ${message.error}`,
            });
          } else if (message.url) {
            const copyToClip = async () => {
              const { copyToClipboard } =
                await import("../utils/clipboardUtils");
              const success = await copyToClipboard(message.url as string);
              if (success) {
                deps.vscode.postMessage({
                  type: MessageType.SHOW_STATUS,
                  message: "$(check) File URL copied to clipboard",
                });
              } else {
                deps.vscode.postMessage({
                  type: MessageType.SHOW_ERROR,
                  message: "Failed to copy to clipboard",
                });
              }
            };
            void copyToClip();
          }
          break;
        }

        case MessageType.GIT_HISTORY_RESULT: {
          const commits = (message.commits as GitCommit[]) ?? [];
          commits.forEach((c) => deps.addKnownCommit(c.hash, c));
          deps.getTocPaneController()?.setGitHistory(commits);
          break;
        }

        case MessageType.GIT_DIFF_RESULT: {
          const hash = message.commitHash as string | undefined;
          if (hash) {
            const commit = deps.getKnownCommit(hash);
            const shortHash = hash.slice(0, 7);
            const label = commit
              ? `${shortHash} · ${commit.message}`
              : shortHash;
            deps
              .getTocPaneController()
              ?.showDiffOverlay(
                message.original as string,
                message.modified as string,
                label,
              );
          }
          break;
        }

        case MessageType.WORKING_DIFF_RESULT: {
          deps
            .getTocPaneController()
            ?.showDiffOverlay(
              message.original as string,
              message.modified as string,
              "Working tree changes",
            );
          break;
        }

        default:
          // Types owned by a feature/extension are registered with the
          // host-message router (core/hostMessageRouter.ts, ADR 0002).
          if (dispatchHostMessage(message, deps)) break;
          console.warn("[Flow] Unknown message type:", message.type);
      }
    } catch (error) {
      console.error("[Flow] Error handling message:", error);
    }
  };

  window.addEventListener("message", handler);
  return () => window.removeEventListener("message", handler);
}
