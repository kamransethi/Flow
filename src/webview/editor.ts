/**
 * Author: Flux Software
 *
 * Licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See LICENSE file in the project root for details.
 */

// Import CSS files (esbuild will bundle these). editor.vendor.css comes first:
// it declares the cascade layer order and holds the third-party CSS.
import "./editor.vendor.css";
import "./shared/fonts.css";
import "./editor.generated.css";
import { Editor } from "@tiptap/core";
import {
  createFloatingFormattingBar,
  createFormattingToolbar,
  updateToolbarStates,
} from "./BubbleMenuView";
import {
  getEditorMarkdownForSync,
  isMarkdownSerializationError,
} from "./utils/markdownSerialization";
import { toErrorMessage } from "../shared/errorUtils";
import "./features/index";
// Off-screen BPMN preview rendering for note cards (spec 125, P-20).
import "./bpmn-panel/previewLoader";
import "./dmn-panel/previewLoader";
import { featureRegistry } from "./core/featureRegistry";
import { initFloatingScrollbars } from "./core/floatingScrollbar";
import { openSettingsOverlay } from "./settingsOverlay";
import {
  callImageDropHandler,
  callImagePasteHandler,
} from "./utils/imageEventBridge";
import {
  scheduleSpellCheck,
  getSpellSuggestions,
} from "./extensions/spellCheck";
import type { SpellCheckContext, TocPaneAnchor } from "./core/controllerTypes";
import {
  buildEditorExtensions,
  setMarkdownContentWithoutHistory,
} from "./core/editorExtensions";
import { common, createLowlight } from "lowlight";
import {
  getCurrentTableMatrix,
  serializeTableMatrix,
} from "./utils/tableClipboard";
import { scrollToHeading } from "./utils/scrollToHeading";
import { devLog } from "./utils/devLog";
import { escapeHtml } from "./utils/escapeHtml";
import { collectDocumentPayload } from "./utils/exportContent";
import { prepareTableContextSelection } from "./utils/tableContextSelection";
import { applyWebviewSettings } from "./webviewSettings";
import { initFlowTheme } from "./shared/flowTheme";
import { MessageType, postTypedMessage } from "../shared/messageTypes";
import { PRODUCT } from "../shared/productIdentity";
import {
  createEditorSync,
  restoreFrontmatter,
  type EditorSync,
} from "./core/editorSync";
import { createExternalUpdateQueue } from "./core/externalUpdateQueue";
import { createExternalChangeBar } from "./core/externalChangeBar";
import { installAgentReview } from "./core/agentReviewController";
import { setupMessageHandler } from "./core/messageHandler";
import { installBlankEditorRecovery } from "./core/blankEditorRecovery";
import { rafThrottle, debounce } from "./utils/debounce";
import { highlightSnippet } from "./utils/searchSnippet";
import {
  scrollToBlock,
  formatLastUpdated,
  calculateReadingTime,
  hashString,
  createRequestId,
} from "./core/editorUtils";
import { showCategoryDropdown } from "./utils/categoryStyles";
import { ensureEditorPaper, renderEditorMetaBar } from "./utils/editorMeta";
import { mountEditorChrome } from "./chrome/mountEditorChrome";

// VS Code API type definitions
type VsCodeApi = {
  postMessage: (message: unknown) => void;
  getState: () => unknown;
  setState: (state: unknown) => void;
};

import {
  createEditorState,
  type EditorState,
  type UIRefs,
  type NavigationState,
} from "./core/editorState";
import { getVscodeApi } from "./utils/vscodeApi";
import { applyFrontmatterPropertyChange } from "./core/frontmatterService";
import { emitExtensionEvent, onExtensionEvent } from "./core/extensionEventBus";
const vscode = getVscodeApi() as VsCodeApi;

// Make vscode API available globally for toolbar buttons
window.vscode = vscode;

/**
 * Mirror webview diagnostics into extension-host logs for easier alpha troubleshooting.
 */
function reportWebviewIssue(
  level: "error" | "warn" | "info",
  message: string,
  details?: unknown,
) {
  try {
    postTypedMessage(MessageType.WEBVIEW_LOG, {
      level,
      message,
      details,
    });
  } catch (error) {
    console.error(
      "[Flow] Failed to forward webview issue to extension host:",
      error,
    );
  }
}

const userErrorCooldownMs = 5000;
const lastUserErrorAt = new Map<string, number>();

function isDeveloperModeEnabled(): boolean {
  return state.settings.developerMode !== false;
}

function showRuntimeErrorToUser(
  code: string,
  baseMessage: string,
  error?: unknown,
) {
  const now = Date.now();
  const last = lastUserErrorAt.get(code) ?? 0;
  if (now - last < userErrorCooldownMs) {
    return;
  }
  lastUserErrorAt.set(code, now);

  const errorText =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : String(error ?? "");
  const message =
    isDeveloperModeEnabled() && errorText
      ? `${baseMessage} (${errorText})`
      : baseMessage;

  postTypedMessage(MessageType.SHOW_ERROR, { message });
}

const state: EditorState = createEditorState();

// Sync API — wired after reportWebviewIssue and showRuntimeErrorToUser are in scope.
// Those are function declarations so they hoist; createEditorSync must run after vscode is ready.
const sync: EditorSync = createEditorSync(state, {
  vscode,
  reportIssue: reportWebviewIssue,
  showError: showRuntimeErrorToUser,
  log: devLog,
  onContentSent: (content) => externalUpdates.noteSynced(content),
});

/** The editor's document as it would be sent to the host (with frontmatter). */
function getEditorDocumentForSync(): string {
  if (!state.editor) return "";
  return restoreFrontmatter(
    getEditorMarkdownForSync(state.editor, {
      compressTables: state.compressTables,
      trimBlankLines: state.trimBlankLines,
    }),
    state.frontmatterService.getRawYaml(),
    state.frontmatterService.getBodySeparator(),
  );
}

/** Record the editor's current document as in sync with the host. */
function noteEditorSynced(hostContent?: string): void {
  try {
    externalUpdates.noteSynced(getEditorDocumentForSync(), hostContent);
  } catch (error) {
    reportWebviewIssue("warn", "[SYNC] Could not record sync baseline", {
      error: toErrorMessage(error),
    });
  }
}

// External changes (git pull, another editor, an AI agent) that arrive while the
// user is typing are queued, then applied once idle or surfaced as a conflict (T-10).
// Applied external changes open the agent edit review (spec 142, ADR 0016).
const agentReview = installAgentReview({
  getEditor: () => state.editor,
  anchor: () => document.getElementById("editor"),
  save: () => saveDocument(),
});
const externalChangeBar = createExternalChangeBar({
  anchor: () => document.getElementById("editor"),
  onReload: () => externalUpdates.reload(),
  onKeepMine: () => externalUpdates.keepMine(),
  onReviewMerge: () => externalUpdates.reviewMerge(),
});
const externalUpdates = createExternalUpdateQueue<number>({
  now: () => Date.now(),
  setTimer: (fn, ms) => window.setTimeout(fn, ms),
  clearTimer: (handle) => window.clearTimeout(handle),
  // A document that cannot be serialized reads as "changed", so a reload
  // from disk can still replace it.
  getCurrent: () => {
    try {
      return getEditorDocumentForSync();
    } catch (error) {
      if (!isMarkdownSerializationError(error)) throw error;
      return "";
    }
  },
  getLastEditTime: () => state.lastUserEditTime,
  apply: (markdown, { baseline }) => {
    applyExternalContent(markdown);
    agentReview.onExternalApplied(markdown, baseline);
  },
  showConflict: () =>
    externalChangeBar.show({
      source: agentReview.getAgentName() ? "agent" : "unknown",
    }),
  hideConflict: () => externalChangeBar.hide(),
  reviewMerge: (versions) => agentReview.reviewMerge(versions),
});

let _pendingFrontmatterYaml = "";
const _scheduleFrontmatterSync = debounce(() => {
  if (!state.editor) return;
  const yaml = _pendingFrontmatterYaml;
  let markdown: string;
  try {
    markdown = getEditorMarkdownForSync(state.editor, {
      compressTables: state.compressTables,
      trimBlankLines: state.trimBlankLines,
    });
  } catch (error) {
    if (!isMarkdownSerializationError(error)) throw error;
    sync.reportBlockSerializationError("[FRONTMATTER]", error);
    return;
  }
  const withFrontmatter = restoreFrontmatter(
    markdown,
    yaml || null,
    state.frontmatterService.getBodySeparator(),
  );
  postTypedMessage(MessageType.EDIT, { content: withFrontmatter });
  trackSentContent(withFrontmatter);
  setDocDirty(true);
}, 300);

state.frontmatterService.onChanged((yaml) => {
  updateFrontmatterPanel(yaml);
  _pendingFrontmatterYaml = yaml ?? "";
  _scheduleFrontmatterSync();
});

function getActiveTocHeadingId(anchors: TocPaneAnchor[]): string | null {
  if (anchors.length === 0) {
    return null;
  }

  // Keep marker below the sticky top toolbar for expected active heading behavior.
  const toolbar = document.querySelector(".formatting-toolbar");
  const toolbarOffset = toolbar
    ? toolbar.getBoundingClientRect().height + 24
    : 72;
  const scrollMarker = window.scrollY + toolbarOffset;
  let activeId: string | null = null;

  for (const anchor of anchors) {
    const headingElement = document.getElementById(anchor.id);
    if (!headingElement) {
      continue;
    }

    if (headingElement.offsetTop <= scrollMarker) {
      activeId = anchor.id;
    } else {
      break;
    }
  }

  return activeId ?? anchors[0].id;
}

function refreshTocPaneSelection() {
  if (!state.ui.tocPaneController) {
    return;
  }

  const filtered = state.ui.tocAnchors.filter(
    (a) => a.level <= state.nav.tocMaxDepth,
  );
  const activeId = getActiveTocHeadingId(filtered);
  state.ui.tocPaneController.update(
    filtered.map((anchor) => ({
      ...anchor,
      isActive: activeId !== null && anchor.id === activeId,
    })),
  );
}

function applyNavigationPayloadToPane() {
  if (!state.ui.tocPaneController) {
    return;
  }

  state.ui.tocPaneController.setReferences(
    state.nav.pendingNavigationReferences,
  );
  state.ui.tocPaneController.setSearchResults(
    state.nav.pendingNavigationSearchResults,
  );
  state.ui.tocPaneController.setStatusMessage(
    state.nav.pendingNavigationStatusMessage,
  );
  if (state.editor) {
    state.ui.editorStatusbar?.updateFromEditor(state.editor, state);
  }
}

function buildSearchSnippets(
  matches: Array<{ from: number; to: number }>,
): Array<{
  resultId: string;
  blockId: string;
  snippet: string;
  pos: number;
  matchIndex: number;
}> {
  if (!state.editor || matches.length === 0) return [];
  const CONTEXT = 40;
  const doc = state.editor.state.doc;

  return matches.map((r, i) => {
    const start = Math.max(0, r.from - CONTEXT);
    const end = Math.min(doc.content.size, r.to + CONTEXT);
    const text = doc.textBetween(start, end, " ");
    const matchStart = r.from - start;
    const matchEnd = matchStart + (r.to - r.from);
    const snippet = highlightSnippet(text, matchStart, matchEnd);
    return {
      resultId: `search-${i}`,
      blockId: `result-${i}`,
      snippet,
      pos: r.from,
      matchIndex: i,
    };
  });
}

function updateEditorMetaBar(currentEditor: Editor | null) {
  if (!state.ui.editorMetaBar || !currentEditor) {
    return;
  }

  const words = currentEditor.storage.characterCount?.words?.() ?? 0;
  renderEditorMetaBar(state.ui.editorMetaBar, {
    frontmatter: state.frontmatterService.getParsed(),
    words,
    readingTime: calculateReadingTime(words),
    updatedLabel: formatLastUpdated(state.lastUserEditTime),
    onCategoryClick: (anchor, _category) => {
      showCategoryDropdown(anchor, (name: string) => {
        emitExtensionEvent("flowPropertyChange", {
          key: "category",
          value: name,
        });
      });
    },
  });
  state.ui.editorStatusbar?.updateFromEditor(currentEditor, state);
}

const scheduleTocPaneSelectionRefresh = rafThrottle(refreshTocPaneSelection);
const scheduleMetaBarUpdate = rafThrottle(() =>
  updateEditorMetaBar(state.editor),
);

const scheduleSelectionChange = rafThrottle(() => {
  if (!state.editor) return;
  state.ui.editorStatusbar?.updateFromEditor(state.editor, state);
  try {
    const { from, to, empty } = state.editor.state.selection;
    const selectedText = empty
      ? ""
      : state.editor.state.doc.textBetween(from, to, "\n\n", "\n");
    postTypedMessage(MessageType.SELECTION_CHANGE, {
      pos: from,
      from,
      to,
      selectedText,
    });
  } catch (error) {
    console.warn("[Flow] Selection update failed:", error);
  }
});

function setDocDirty(dirty: boolean) {
  state.docDirty = dirty;
  window.__docDirty = dirty;
  emitExtensionEvent("documentDirtyChange", { dirty });
  updateToolbarStates();
}

/**
 * Update the VIEW FRONTMATTER button in the editor meta bar.
 * Shows as a tiny link in the upper right when frontmatter is present.
 */
function updateFrontmatterViewButton(frontmatter: string | null): void {
  const metaBar = state.ui.editorMetaBar as HTMLElement | null;
  if (!metaBar) {
    console.log("[Flow] updateFrontmatterViewButton: editorMetaBar not found");
    return;
  }

  // Remove any existing frontmatter button
  const existing = metaBar.querySelector(".frontmatter-view-btn");
  if (existing) {
    existing.remove();
  }

  // Only show button if frontmatter exists
  if (!frontmatter || !frontmatter.trim()) {
    console.log("[Flow] updateFrontmatterViewButton: no frontmatter to show");
    return;
  }

  console.log(
    "[Flow] updateFrontmatterViewButton: creating button for frontmatter",
  );

  // Create the button
  const button = document.createElement("button");
  button.className = "frontmatter-view-btn";
  button.textContent = "Properties";
  button.title = "Click to edit document front matter";
  button.type = "button";

  // Wire click handler
  button.addEventListener("click", async (e) => {
    e.preventDefault();
    e.stopPropagation();
    await openFrontmatterEditor();
  });

  // Add to meta bar
  metaBar.appendChild(button);
  console.log("[Flow] updateFrontmatterViewButton: button added to meta bar", {
    metaBar,
    button,
    buttonText: button.textContent,
  });
}

/**
 * Update the frontmatter panel above the editor with key-value badges.
 * Panel is always hidden — metadata is edited via the View menu instead.
 * @deprecated Frontmatter panel is no longer displayed. Use View > Display > Edit Document Metadata instead.
 */
function updateFrontmatterPanel(frontmatter: string | null): void {
  const panel = document.getElementById("frontmatter-panel");
  if (!panel) return;
  const inner = panel.querySelector(
    ".frontmatter-panel-inner",
  ) as HTMLElement | null;
  if (!inner) return;

  // Always keep the panel hidden — frontmatter is now accessed via View menu
  panel.style.display = "none";
  inner.innerHTML = "";

  // Update the VIEW FRONTMATTER button
  updateFrontmatterViewButton(frontmatter);

  // Refresh meta bar chips (icon + status)
  updateEditorMetaBar(state.editor);

  // Sync Properties panel in toc pane
  state.ui.tocPaneController?.setFrontmatter(frontmatter);
}

const signalReady = () => {
  if (state.hasSentReadySignal) return;
  postTypedMessage(MessageType.READY, {});
  state.hasSentReadySignal = true;
};

function isEditorDomBlank(): boolean {
  const root = document.querySelector("#editor") as HTMLElement | null;
  if (!root) return true;
  if (!root.querySelector(".ProseMirror")) return true;
  if (state.editor && state.editor.state.doc.content.size > 0) return false;
  const proseMirrorText = root.textContent?.trim() || "";
  return proseMirrorText.length === 0;
}

// Recovery: a visible tab whose editor is blank asks the host to resync,
// rate-limited so loading tabs don't re-request large documents.
const blankRecovery = installBlankEditorRecovery({
  editorCreated: () => state.editor !== null,
  isDomBlank: isEditorDomBlank,
  requestResync: (reason) => {
    console.warn("[Flow][RECOVERY] Requesting host resync:", reason);
    postTypedMessage(MessageType.READY, {});
  },
});

// ── Sync delegates — implementations live in core/editorSync.ts ───────────────

const trackSentContent = (content: string) => sync.trackSentContent(content);
const scheduleOutlineUpdate = () => sync.scheduleOutlineUpdate();
const scheduleWikilinkDiff = () => sync.scheduleWikilinkDiff();
function immediateUpdate() {
  sync.immediateUpdate();
}
function saveDocument() {
  sync.saveDocument();
}

// Expose saveDocument globally for toolbar button
window.saveDocument = saveDocument;

/**
 * Show the document's frontmatter: the outline pane's Properties tab.
 * Called by the "VIEW FRONTMATTER" button in the editor meta bar and by
 * toolbar buttons. (It used to toggle an inline `.frontmatter-block` node the
 * editor never registers, so the button did nothing.)
 */
function openFrontmatterEditor(): void {
  const pane = state.ui.tocPaneController;
  if (!pane) return;
  pane.setVisible(true);
  pane.setActiveTab("properties");
}

// Expose globally for toolbar buttons
window.openFrontmatterEditor = openFrontmatterEditor;
window.toggleFrontmatterBlock = openFrontmatterEditor;

/**
 * Debounced update sending edits to VS Code — delegates to editorSync.ts.
 * This ensures the VS Code TextDocument is marked dirty and can be saved naturally
 */
function debouncedUpdate(_unused?: string) {
  sync.debouncedUpdate(_unused);
}

/**
 * Initialize TipTap editor with error handling
 */
function initializeEditor(initialContent: string) {
  try {
    if (state.editor) {
      console.warn("[Flow] Editor already initialized, skipping re-init");
      return;
    }

    const editorElement = document.querySelector("#editor") as HTMLElement;
    if (!editorElement) {
      console.error("[Flow] Editor element not found");
      return;
    }

    const body = document.body;
    let layout = body.querySelector(".editor-layout") as HTMLElement | null;
    if (!layout) {
      layout = document.createElement("div");
      layout.className = "editor-layout";

      const tocMount = document.createElement("div");
      tocMount.className = "toc-pane-mount";

      const editorSurface = document.createElement("div");
      editorSurface.className = "editor-surface";

      body.appendChild(layout);
      layout.appendChild(tocMount);
      layout.appendChild(editorSurface);

      state.ui.editorMetaBar = document.createElement("div");
      state.ui.editorMetaBar.className = "editor-meta-bar";
      editorSurface.appendChild(state.ui.editorMetaBar);

      editorSurface.appendChild(editorElement);
    } else if (!state.ui.editorMetaBar) {
      state.ui.editorMetaBar = layout.querySelector(
        ".editor-meta-bar",
      ) as HTMLElement | null;
      if (!state.ui.editorMetaBar) {
        const editorSurface = layout.querySelector(
          ".editor-surface",
        ) as HTMLElement | null;
        if (editorSurface) {
          state.ui.editorMetaBar = document.createElement("div");
          state.ui.editorMetaBar.className = "editor-meta-bar";
          editorSurface.appendChild(state.ui.editorMetaBar);
        }
      }
    }

    if (state.ui.editorMetaBar) {
      ensureEditorPaper(editorElement, state.ui.editorMetaBar);
    }

    const tocMount = layout.querySelector(".toc-pane-mount") as HTMLElement;

    if (!state.ui.floatingBarController) {
      state.ui.floatingBarController = createFloatingFormattingBar();
      state.ui.floatingFormattingBar = state.ui.floatingBarController.element;
      // Start hidden — the BubbleMenu plugin will show it when shouldShow returns true
      state.ui.floatingFormattingBar.style.visibility = "hidden";
      state.ui.floatingFormattingBar.style.opacity = "0";
    }

    devLog("[Flow] Initializing state.editor...");

    const extensions = buildEditorExtensions({
      state,
      scheduleTocPaneSelectionRefresh,
      lowlight: createLowlight(common),
    });

    const editorInstance = new Editor({
      element: editorElement,
      extensions,
      // Don't pass content here - we'll set it after init with contentType: 'markdown'
      editorProps: {
        attributes: {
          class: "markdown-editor",
          spellcheck: "false",
        },
        // Route file/image drops and pastes through the image drop handler (FR-004).
        // Returns true when the handler owns the event (prevents ProseMirror default).
        handleDrop: (view, event, slice, moved) =>
          callImageDropHandler(view, event, slice, moved),
        handlePaste: (view, event, slice) =>
          callImagePasteHandler(view, event, slice),
      },
      onUpdate: ({ editor: _editor }) => {
        if (state.isUpdating) return;

        try {
          // Track when user last edited
          state.lastUserEditTime = Date.now();

          // Mark document dirty (don't auto-send to extension)
          if (!state.docDirty) {
            setDocDirty(true);
          }

          scheduleOutlineUpdate();
          scheduleMetaBarUpdate();

          // Sync front matter from the inline details block (if the user edited it)

          debouncedUpdate();
          scheduleWikilinkDiff();
        } catch (error) {
          console.error("[Flow] Error in onUpdate:", error);
          showRuntimeErrorToUser(
            "on-update-error",
            "Editor sync error — your changes may not be saved.",
            error,
          );
        }
      },
      onSelectionUpdate: () => {
        scheduleSelectionChange();
      },
      onFocus: () => {
        // Signal focus to enable focus-requiring toolbar buttons
        emitExtensionEvent("editorFocusChange", { focused: true });
      },
      onBlur: () => {
        // Focus change is handled via relatedTarget in editorDom listener to allow toolbar interaction
      },
      onCreate: ({ editor }) => {
        devLog("[Flow] Editor created successfully");
        updateEditorMetaBar(editor);
      },
      onDestroy: () => {
        devLog("[Flow] Editor destroyed");
      },
    });

    state.editor = editorInstance;
    // Build the floating bar's real toolbar buttons now that the editor
    // instance exists — it was created empty above so the BubbleMenu
    // extension had a stable element reference before the editor did.
    state.ui.floatingBarController?.attach(editorInstance);
    state.ui.floatingBarController?.refresh();
    updateEditorMetaBar(editorInstance);

    const featureCleanups = featureRegistry.initAll(editorInstance, {
      vscode,
      setState: (update) => {
        const { ui, nav, ...rest } = update as {
          ui?: Partial<UIRefs>;
          nav?: Partial<NavigationState>;
          [k: string]: unknown;
        };
        if (ui) Object.assign(state.ui, ui);
        if (nav) Object.assign(state.nav, nav);
        if (Object.keys(rest).length) Object.assign(state, rest);
      },
      getEditor: () => state.editor,
      immediateUpdate,
      tocPaneOptions: {
        mount: tocMount,
        onNavigate: (anchor) => {
          if (anchor.level === 0) {
            scrollToBlock(editorInstance, anchor.pos);
          } else {
            scrollToHeading(editorInstance, anchor.pos);
          }
          scheduleTocPaneSelectionRefresh();
          editorInstance.commands.focus();
        },
        onSearch: (query) => {
          if (!editorInstance) return;
          editorInstance.commands.setSearchTerm(query);
          const results = query.trim()
            ? buildSearchSnippets(editorInstance.storage.findAndReplace.results)
            : [];
          state.ui.tocPaneController?.setSearchResults(results);
        },
        onSearchOptions: ({ regex }) => {
          if (!editorInstance) return;
          editorInstance.commands.setUseRegex(regex);
          const q = state.ui.tocPaneController?.getFilterQuery() ?? "";
          if (q.trim()) {
            const results = buildSearchSnippets(
              editorInstance.storage.findAndReplace.results,
            );
            state.ui.tocPaneController?.setSearchResults(results);
          }
        },
        onSearchResultSelect: (matchIndex: number) => {
          const { currentIndex, results } =
            editorInstance.storage.findAndReplace;
          if (results.length === 0) return;
          const start = currentIndex ?? -1;
          const steps = (matchIndex - start + results.length) % results.length;
          for (let index = 0; index < steps; index += 1) {
            editorInstance.commands.goToNextResult();
          }
        },
        onGitHistoryRequest: () => {
          postTypedMessage(MessageType.GET_GIT_HISTORY, {});
        },
        onGitDiffRequest: (commitHash: string) => {
          postTypedMessage(MessageType.GET_GIT_DIFF, { commitHash });
        },
        onWorkingDiffRequest: () => {
          postTypedMessage(MessageType.GET_WORKING_DIFF, {});
        },
      },
    });

    // Request initial references context
    postTypedMessage(MessageType.NAVIGATION_CONTEXT_REQUEST, {
      requestId: createRequestId("nav"),
    });
    // Restore outline pane visibility from persisted state (default: visible)
    const savedOutlineVisible = localStorage.getItem("flowOutlinePaneVisible");
    state.ui.tocPaneController?.setVisible(savedOutlineVisible !== "false");
    applyNavigationPayloadToPane();

    const onWindowScroll = () => {
      scheduleTocPaneSelectionRefresh();
    };

    const onWindowResize = () => {
      scheduleTocPaneSelectionRefresh();
    };

    window.addEventListener("scroll", onWindowScroll, { passive: true });
    window.addEventListener("resize", onWindowResize);

    // Set initial content as markdown (Tiptap v3 requires explicit contentType)
    if (initialContent) {
      // Track full incoming content as ground truth before any extraction
      state.lastFullDocumentContent = initialContent;

      // Extract and store frontmatter before passing to TipTap.
      // TipTap would interpret `key: value\n---` as a setext H2 heading otherwise.
      const content = state.frontmatterService.loadFromDocument(initialContent);
      updateFrontmatterPanel(state.frontmatterService.getRawYaml());

      // Seed the "Updated" timestamp with the file's modification time (or now if not available)
      state.lastUserEditTime = state.fileModifiedTime || Date.now();

      // Prevent onUpdate from firing during initialization
      state.isUpdating = true;
      // Not undoable: Undo straight after open must not empty the document.
      setMarkdownContentWithoutHistory(state.editor, content);
      // Inject front matter as a collapsible atom block at the top

      state.isUpdating = false;
      noteEditorSynced(initialContent);

      // Spell-check the initial content. onUpdate is suppressed above via
      // isUpdating, so we trigger explicitly after the content settles.
      scheduleSpellCheck();

      // Refresh meta bar now that we have both the timestamp and correct word count
      updateEditorMetaBar(editorInstance);
    }

    // Create and insert the shell titlebar, formatting toolbar and status strip.
    state.ui.formattingToolbar = createFormattingToolbar(editorInstance);
    const editorContainer = document.querySelector(
      ".editor-layout",
    ) as HTMLElement;
    mountEditorChrome(state, editorContainer, editorInstance);

    const floatingScrollbarController = initFloatingScrollbars();

    // ── Toolbar height tracking ──────────────────────────────────────────────
    // The TOC/navigation pane sticks at `top: var(--toolbar-height)`. The toolbar
    // wraps (flex-wrap) so its height is dynamic — a single startup measurement
    // goes stale on font load, window resize, or content changes, leaving a gap
    // (or overlap) between the toolbar and the pane. A ResizeObserver keeps the
    // variable continuously in sync with the real toolbar height.
    const syncToolbarHeight = () => {
      const toolbar = state.ui.formattingToolbar;
      if (!toolbar) return;
      const primaryToolbar = (toolbar as any).__primaryToolbar ?? toolbar;
      const h = primaryToolbar.getBoundingClientRect().height;
      if (h > 0) {
        document.documentElement.style.setProperty(
          "--toolbar-height",
          `${h}px`,
        );
      }
    };

    const toolbarResizeObserver = new ResizeObserver(() => syncToolbarHeight());
    const observeToolbar = () => {
      toolbarResizeObserver.disconnect();
      const toolbar = state.ui.formattingToolbar;
      if (!toolbar) return;
      const primaryToolbar = (toolbar as any).__primaryToolbar ?? toolbar;
      toolbarResizeObserver.observe(primaryToolbar);
      syncToolbarHeight();
    };

    observeToolbar();

    onExtensionEvent("aiPromptsLoaded", () => {
      if (
        state.ui.formattingToolbar &&
        state.ui.formattingToolbar.parentElement
      ) {
        const next = createFormattingToolbar(editorInstance);
        state.ui.formattingToolbar.parentElement.replaceChild(
          next,
          state.ui.formattingToolbar,
        );
        state.ui.formattingToolbar = next;
        // Re-observe the replacement toolbar and measure its actual height.
        observeToolbar();
      }
    });

    // Track editor focus state for toolbar and keep toolbar enabled while interacting with it
    const editorDom = editorInstance.view.dom;
    editorDom.addEventListener("focus", () => {
      emitExtensionEvent("editorFocusChange", { focused: true });
    });
    editorDom.addEventListener("blur", (event: FocusEvent) => {
      const relatedTarget = event.relatedTarget as HTMLElement | null;
      const stayingInToolbar = Boolean(
        relatedTarget &&
        (relatedTarget === editorDom ||
          state.ui.formattingToolbar?.contains(relatedTarget) ||
          relatedTarget.closest(".emoji-picker-overlay") ||
          relatedTarget.closest(".toolbar-color-menu")),
      );

      if (stayingInToolbar) {
        return;
      }

      // relatedTarget can be null; wait a tick to see where focus actually lands
      setTimeout(() => {
        const activeElement = document.activeElement as HTMLElement | null;
        if (
          activeElement &&
          (activeElement === editorDom ||
            state.ui.formattingToolbar?.contains(activeElement) ||
            activeElement.closest(".emoji-picker-overlay") ||
            activeElement.closest(".toolbar-color-menu"))
        ) {
          return;
        }
        emitExtensionEvent("editorFocusChange", { focused: false });
      }, 0);
    });

    // Initial outline push
    sync.pushOutlineUpdate();
    try {
      const { from } = editorInstance.state.selection;
      postTypedMessage(MessageType.SELECTION_CHANGE, {
        pos: from,
        from,
        to: from,
      });
    } catch (error) {
      console.warn("[Flow] Initial selection sync failed:", error);
    }

    // Store handler references for cleanup on editor destroy
    const contextMenuHandler = (e: MouseEvent) => {
      try {
        const target = e.target as HTMLElement;
        const imageEl = target.closest(
          "img.markdown-image",
        ) as HTMLImageElement | null;
        const tableCell = target.closest("td, th");

        // Detect spell-error click and build context for the section
        const spellErrorEl = target.closest(
          ".spell-error",
        ) as HTMLElement | null;
        let spellCtx: SpellCheckContext | null = null;
        if (spellErrorEl && target.closest(".ProseMirror")) {
          const word = spellErrorEl.getAttribute("data-spell-word") ?? "";
          if (word) {
            const from = editorInstance.view.posAtDOM(spellErrorEl, 0);
            spellCtx = {
              word,
              from,
              to: from + word.length,
              suggestions: getSpellSuggestions(word),
            };
          }
        }

        // Hide both menus first
        state.ui.textContextMenuCtrl?.hide();
        state.ui.tableContextMenuCtrl?.hide();
        state.ui.imageContextMenuCtrl?.hide();

        if (imageEl && target.closest(".ProseMirror")) {
          e.preventDefault();
          const pos = editorInstance.view.posAtDOM(imageEl, 0);
          const imagePath =
            imageEl.getAttribute("data-markdown-src") ||
            imageEl.getAttribute("src") ||
            "";
          const isExternal =
            imagePath.startsWith("http://") ||
            imagePath.startsWith("https://") ||
            imagePath.startsWith("data:");
          state.ui.imageContextMenuCtrl?.show(
            e.clientX,
            e.clientY,
            imageEl,
            pos,
            isExternal,
          );
        } else if (tableCell && editorInstance.view.dom.contains(tableCell)) {
          e.preventDefault();
          // Right-click does not reliably update ProseMirror's selection.
          // Preserve a selected cell range when clicked inside it; otherwise
          // retarget table commands to the clicked cell.
          prepareTableContextSelection(editorInstance, tableCell);
          state.ui.tableContextMenuCtrl?.updateSpellContext(spellCtx);
          state.ui.tableContextMenuCtrl?.show(e.clientX, e.clientY);
        } else if (target.closest(".ProseMirror")) {
          e.preventDefault();
          state.ui.textContextMenuCtrl?.updateSpellContext(spellCtx);
          state.ui.textContextMenuCtrl?.show(e.clientX, e.clientY);
        }
      } catch (error) {
        console.error("[Flow] Error in context menu:", error);
      }
    };

    const documentClickHandler = () => {
      state.ui.textContextMenuCtrl?.hide();
      state.ui.tableContextMenuCtrl?.hide();
      state.ui.imageContextMenuCtrl?.hide();
    };

    // Register context menu and click handlers (these route to controllers set by featureRegistry)
    document.addEventListener("contextmenu", contextMenuHandler);
    document.addEventListener("click", documentClickHandler);

    // Clean up listeners when editor is destroyed to prevent memory leaks
    editorInstance.on("destroy", () => {
      document.removeEventListener("contextmenu", contextMenuHandler);
      document.removeEventListener("click", documentClickHandler);
      featureCleanups.forEach((cleanup) => cleanup());
      window.removeEventListener("scroll", onWindowScroll);
      window.removeEventListener("resize", onWindowResize);
      floatingScrollbarController.destroy();
      scheduleTocPaneSelectionRefresh.cancel();
      scheduleSelectionChange.cancel();
      scheduleMetaBarUpdate.cancel();
      sync.scheduleOutlineUpdate.cancel?.();
      state.ui.tocAnchors = [];
      state.ui.floatingBarController?.destroy();
      state.ui.floatingFormattingBar?.remove();
      state.ui.floatingBarController = null;
      state.ui.floatingFormattingBar = null;
      state.ui.textContextMenuCtrl = null;
      state.ui.tableContextMenuCtrl = null;
      state.ui.imageContextMenuCtrl = null;
      state.ui.tocPaneController = null;
      // Clean up custom event listeners registered at module scope
      for (const off of customEventCleanup) {
        off();
      }
      devLog("[Flow] Editor destroyed, global listeners cleaned up");
    });

    devLog("[Flow] Editor initialization complete");
    // Allow floating bar to show after init settles (prevents flash on open)
    setTimeout(() => {
      state.editorFullyInitialized = true;
      // Request bulk file list for slash command cache
      postTypedMessage(MessageType.GET_WORKSPACE_FILES, {});
    }, 400);
  } catch (error) {
    console.error("[Flow] Fatal error initializing editor:", error);
    showRuntimeErrorToUser(
      "editor-init-fatal",
      "Editor failed to initialize.",
      error,
    );
    const editorElement = document.querySelector("#editor") as HTMLElement;
    if (editorElement) {
      editorElement.innerHTML = `
        <div style="color: red; padding: 20px; font-family: monospace;">
          <h3>Error Loading Editor</h3>
          <p>${escapeHtml(error instanceof Error ? error.message : "Unknown error")}</p>
          <p>Please check the Debug Console for details.</p>
        </div>
      `;
    }
  }
}

// Bind applyWebviewSettings to current state and deps (lives in webviewSettings.ts)
const _applySettings = (message: unknown) =>
  applyWebviewSettings(
    message as Parameters<typeof applyWebviewSettings>[0],
    state,
    { scheduleTocPaneSelectionRefresh },
  );

setupMessageHandler({
  onUpdateReceived: () => blankRecovery.noteUpdateReceived(),
  getEditor: () => state.editor,
  isDomReady: () => state.isDomReady,
  vscode,
  applyWebviewSettings: _applySettings,
  initializeEditor,
  updateEditorContent,
  setDocDirty,
  setFileModifiedTime: (t) => {
    state.fileModifiedTime = t;
  },
  setPendingInitialContent: (c) => {
    state.pendingInitialContent = c;
  },
  getCompressTables: () => state.compressTables,
  getTrimBlankLines: () => state.trimBlankLines,
  getCurrentFrontmatter: () => state.frontmatterService.getRawYaml(),
  getTocPaneController: () => state.ui.tocPaneController,
  setPendingNavigationReferences: (refs) => {
    state.nav.pendingNavigationReferences = refs;
  },
  setPendingNavigationSearchResults: (results) => {
    state.nav.pendingNavigationSearchResults = results;
  },
  setPendingNavigationStatusMessage: (msg) => {
    state.nav.pendingNavigationStatusMessage = msg;
  },
  applyNavigationPayloadToPane,
  addKnownCommit: (hash, commit) => {
    state.knownCommitsByHash.set(hash, commit);
  },
  getKnownCommit: (hash) => state.knownCommitsByHash.get(hash),
});

// ── Property change from toc-pane ─────────────────────────────────────────────

onExtensionEvent("flowPropertyChange", (change) => {
  applyFrontmatterPropertyChange(state.frontmatterService, change);
  // onChanged handler fires automatically and sends the EDIT message
});

/**
 * Update editor content from document with cursor preservation
 */
function updateEditorContent(markdown: string) {
  if (!state.editor) {
    console.error("[Flow] Editor not initialized");
    return;
  }

  // Always record the latest server content before any dedup check —
  // this is the authoritative source for raw-mode fallback.
  state.lastFullDocumentContent = markdown;

  try {
    // Hash-based deduplication: skip if this is content we just sent
    const incomingHash = hashString(markdown);
    if (incomingHash === state.lastSentContentHash) {
      // Also check timestamp to allow legitimate identical content after a delay
      const timeSinceLastSend = Date.now() - state.lastSentTimestamp;
      if (timeSinceLastSend < 2000) {
        devLog("[Flow] Ignoring update (matches content we just sent)");
        return;
      }
    }

    // Applied now, after the user goes idle, or surfaced as a conflict.
    externalUpdates.receive(markdown);
  } catch (error) {
    reportWebviewIssue("error", "[SYNC] Failed to queue external content", {
      error: toErrorMessage(error),
    });
  }
}

/**
 * Apply host content to the editor with cursor preservation. Not undoable.
 * Called by the external update queue once it is safe to apply.
 */
function applyExternalContent(markdown: string) {
  if (!state.editor) return;
  try {
    state.isUpdating = true;

    const startTime = performance.now();
    const docSize = markdown.length;

    devLog(`[Flow] Updating content (${docSize} chars)...`);

    // Always extract frontmatter from incoming content — TipTap must never see it because
    // `key: value\n---` is interpreted as a setext H2 heading (markdown spec).
    const incomingBody = state.frontmatterService.loadFromDocument(markdown);
    updateFrontmatterPanel(state.frontmatterService.getRawYaml());

    // Compare body content only (both without frontmatter) to avoid spurious re-renders
    // caused by the frontmatter block that TipTap never serializes back.
    // A document that cannot be serialized never equals the incoming one, so
    // the reload still replaces it.
    let currentMarkdown: string | null = null;
    try {
      currentMarkdown = getEditorMarkdownForSync(state.editor, {
        compressTables: state.compressTables,
        trimBlankLines: state.trimBlankLines,
      });
    } catch (error) {
      if (!isMarkdownSerializationError(error)) throw error;
    }
    if (currentMarkdown === incomingBody) {
      devLog("[Flow] Update skipped (content unchanged)");
      return;
    }

    // Save cursor position
    const { from, to } = state.editor.state.selection;
    devLog(`[Flow] Saving cursor position: ${from}-${to}`);

    // Set content (without frontmatter, so TipTap doesn't render it as setext H2)
    // Not undoable: Undo after an external reload must not revert disk content.
    setMarkdownContentWithoutHistory(state.editor, incomingBody);
    // Restore outline pane visibility from persisted state (default: visible)
    const savedOutlineVisible = localStorage.getItem("flowOutlinePaneVisible");
    state.ui.tocPaneController?.setVisible(savedOutlineVisible !== "false");
    applyNavigationPayloadToPane();

    // Inject front matter as a collapsible atom block at the top

    // Restore cursor position
    try {
      state.editor.commands.setTextSelection({ from, to });
      devLog(`[Flow] Restored cursor position: ${from}-${to}`);
    } catch {
      devLog("[Flow] Could not restore cursor position (document too short)");
      // If exact position fails, move to end of document
      const endPos = state.editor.state.doc.content.size;
      state.editor.commands.setTextSelection(Math.min(from, endPos));
    }

    sync.pushOutlineUpdate();

    const duration = performance.now() - startTime;
    devLog(`[Flow] Content updated in ${duration.toFixed(2)}ms`);

    if (duration > 1000) {
      console.warn(
        `[Flow] Slow update: ${duration.toFixed(2)}ms for ${docSize} chars`,
      );
    }
  } catch (error) {
    console.error("[Flow] Error updating content:", error);
    console.error("[Flow] Document size:", markdown.length, "chars");
  } finally {
    state.isUpdating = false;
    // The editor now reflects the host: this is the new sync baseline.
    noteEditorSynced(markdown);
  }
}

// Initialize version footer with build date
function initializeVersionFooter() {
  const footer = document.getElementById("version-footer");
  if (footer) {
    const versionAttr =
      document.body.getAttribute("data-extension-version") || "unknown";
    footer.textContent = `${PRODUCT.shortName} v${versionAttr}`;
  }
}

// Initialize when DOM is ready and content is available
initFlowTheme(undefined);
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    initFlowTheme(undefined);
    state.isDomReady = true;
    initializeVersionFooter();
    signalReady();

    if (!state.editor && state.pendingInitialContent !== null) {
      initializeEditor(state.pendingInitialContent);
      state.pendingInitialContent = null;
    }
  });
} else {
  state.isDomReady = true;
  initializeVersionFooter();
  signalReady();
  if (!state.editor && state.pendingInitialContent !== null) {
    initializeEditor(state.pendingInitialContent);
    state.pendingInitialContent = null;
  }
}

// Handle custom event for TOC pane toggle from toolbar button
const handleToggleTocPane = () => {
  if (!state.editor || !state.ui.tocPaneController) {
    return;
  }
  state.ui.tocPaneController.toggle();
  localStorage.setItem(
    "flowOutlinePaneVisible",
    String(state.ui.tocPaneController.isVisible()),
  );
  updateToolbarStates();
};
const offToggleTocPane = onExtensionEvent("toggleTocPane", handleToggleTocPane);

const handleExportTableCsv = () => {
  if (!state.editor) {
    return;
  }

  const matrix = getCurrentTableMatrix(state.editor.state);
  if (!matrix) {
    postTypedMessage(MessageType.SHOW_ERROR, {
      message: "Place the cursor inside a table before exporting CSV.",
    });
    return;
  }

  postTypedMessage(MessageType.EXPORT_TABLE_CSV, {
    csv: serializeTableMatrix(matrix, ","),
  });
};
const offExportTableCsv = onExtensionEvent(
  "exportTableCsv",
  handleExportTableCsv,
);

// Handle settings button from toolbar -> open the in-editor settings overlay
// (layered on top of the editor). The standalone settings tab remains available
// via the "Open Settings" command for anyone who prefers a separate tab.
const handleOpenExtensionSettings = () => {
  void openSettingsOverlay();
};
const offOpenExtensionSettings = onExtensionEvent(
  "openExtensionSettings",
  handleOpenExtensionSettings,
);
const offOpenSettingsAt = onExtensionEvent("openSettingsAt", (target) => {
  void openSettingsOverlay(target);
});

// Handle setting updates from toolbar (e.g., zoom level persistence)
const offUpdateSetting = onExtensionEvent("updateSetting", (detail) => {
  if (detail?.key && detail?.value !== undefined) {
    postTypedMessage(MessageType.UPDATE_SETTING, {
      key: detail.key,
      value: detail.value,
    });
  }
});

// Handle export document from toolbar button (PDF/DOCX).
const handleExportDocument = async (detail: { format: "pdf" | "docx" }) => {
  if (!state.editor) return;

  const format = detail?.format || "pdf";

  devLog(`[Flow] Exporting document as ${format}...`);

  try {
    const sourceFilePath = window.__editorDocumentFsPath ?? "";
    const payload = await collectDocumentPayload(
      state.editor,
      format,
      sourceFilePath,
      state.frontmatterService.getRawYaml(),
    );

    // Send to extension for export
    postTypedMessage(MessageType.EXPORT_DOCUMENT, payload);
  } catch (error) {
    console.error("[Flow] Export failed:", error);
    postTypedMessage(MessageType.SHOW_ERROR, {
      message:
        "Failed to prepare document for export. See console for details.",
    });
  }
};
const offExportDocument = onExtensionEvent(
  "exportDocument",
  handleExportDocument,
);

/**
 * Collect all named custom-event listeners for cleanup on editor destroy.
 */
const customEventCleanup: Array<() => void> = [
  offToggleTocPane,
  offExportTableCsv,
  offOpenExtensionSettings,
  offOpenSettingsAt,
  offUpdateSetting,
  offExportDocument,
];

// Global error handler — forward to extension so uncaught errors surface in the
// VS Code Output channel even when the webview DevTools are not open.
window.addEventListener("error", (event) => {
  console.error("[Flow] Uncaught error:", event.error);
  reportWebviewIssue("error", "[GLOBAL] Uncaught error in webview", {
    message: event.message,
    filename: event.filename,
    lineno: event.lineno,
    colno: event.colno,
    error:
      event.error instanceof Error ? event.error.message : String(event.error),
  });
});

window.addEventListener("unhandledrejection", (event) => {
  console.error("[Flow] Unhandled promise rejection:", event.reason);
  reportWebviewIssue(
    "error",
    "[GLOBAL] Unhandled promise rejection in webview",
    {
      reason:
        event.reason instanceof Error
          ? event.reason.message
          : String(event.reason),
    },
  );
});

// Testing hooks (not used in production UI)
export const __testing = {
  setMockEditor(mockEditor: any) {
    state.editor = mockEditor;
  },
  updateEditorContentForTests(markdown: string) {
    return updateEditorContent(markdown);
  },
  trackSentContentForTests(content: string) {
    trackSentContent(content);
  },
  getLastSentContentHash() {
    return state.lastSentContentHash;
  },
  resetSyncState() {
    state.lastSentContentHash = null;
    state.lastSentTimestamp = 0;
  },
  resetFrontmatterForTests() {
    state.frontmatterService.setAll("");
  },
};
