/**
 * EditorState — single object holding all runtime state for the editor webview.
 *
 * Module-level `let` variables in editor.ts are migrated here so extracted
 * modules (editorSync, messageHandler, frontmatter) can receive a typed
 * reference instead of closing over mutable globals.
 *
 * New extracted modules MUST accept EditorState as a parameter.
 */

import type { Editor } from "@tiptap/core";
import {
  createFrontmatterService,
  type FrontmatterService,
} from "./frontmatterService";
import { LruMap } from "../../shared/lruMap";

import type {
  FloatingBarController,
  ContextMenuController,
  TableContextMenuController,
  ImageContextMenuController,
  TocPaneController,
  TocPaneAnchor,
  GitCommit,
  NavigationContextResultPayload,
  NavigationSearchResultPayload,
} from "./controllerTypes";

/** UI component references — all DOM handles and controller instances. */
export interface UIRefs {
  formattingToolbar: HTMLElement | null;
  editorTitlebar: { el: HTMLElement; destroy(): void } | null;
  editorStatusbar: {
    el: HTMLElement;
    updateFromEditor(editor: Editor, state: EditorState): void;
  } | null;
  editorMetaBar: HTMLElement | null;
  floatingFormattingBar: HTMLElement | null;
  floatingBarController: FloatingBarController | null;
  textContextMenuCtrl: ContextMenuController | null;
  tableContextMenuCtrl: TableContextMenuController | null;
  imageContextMenuCtrl: ImageContextMenuController | null;
  tocPaneController: TocPaneController | null;
  tocAnchors: TocPaneAnchor[];
}

/** Navigation and TOC state. */
export interface NavigationState {
  pendingNavigationReferences: NavigationContextResultPayload["references"];
  pendingNavigationSearchResults: NavigationSearchResultPayload["results"];
  pendingNavigationStatusMessage: string | null;
  tocMaxDepth: number;
}

/**
 * Settings mirrored from the extension host that used to live as `window.*`
 * globals (spec 105 — webview-architecture-consolidation, User Story 4).
 * `applyWebviewSettings` in `webviewSettings.ts` writes these; feature
 * modules read them via the shared `EditorState` reference instead of
 * `(window as any).<name>`.
 */
export interface MirroredSettings {
  imagePath: string | undefined;
  mediaPath: string | undefined;
  mediaPathBase: string | undefined;
  imagePathBase: string | undefined;
  skipResizeWarning: boolean;
  developerMode: boolean;
  knowledgeGraphEnabled: boolean;
  aiModelDisplayName: string | undefined;
  aiImageModelDisplayName: string | undefined;
  reviewCommentAuthor: string;
}

/** All mutable runtime state for the editor webview. */
export interface EditorState {
  // ── TipTap editor instance ───────────────────────────────────────────────
  editor: Editor | null;
  isUpdating: boolean;

  // ── UI component references (grouped) ───────────────────────────────────
  ui: UIRefs;

  // ── TOC / navigation state (grouped) ────────────────────────────────────
  nav: NavigationState;

  // ── Settings (mirrored from extension) ──────────────────────────────────
  showSelectionToolbar: boolean;
  compressTables: boolean;
  trimBlankLines: boolean;
  spellCheckEnabled: boolean;

  // ── Settings formerly on window.* (grouped, spec 105 US4) ───────────────
  settings: MirroredSettings;

  // ── Document dirty / sync state ──────────────────────────────────────────
  docDirty: boolean;
  lastFullDocumentContent: string | null;
  editorFullyInitialized: boolean;

  // ── Debounce / timing ────────────────────────────────────────────────────
  updateTimeout: number | null;
  lastUserEditTime: number;
  fileModifiedTime: number;

  // ── Lifecycle flags ──────────────────────────────────────────────────────
  pendingInitialContent: string | null;
  hasSentReadySignal: boolean;
  isDomReady: boolean;

  // ── Content deduplication ────────────────────────────────────────────────
  lastSentContentHash: string | null;
  lastSentTimestamp: number;

  // ── Frontmatter ──────────────────────────────────────────────────────────
  frontmatterService: FrontmatterService;

  // ── Git history ──────────────────────────────────────────────────────────
  knownCommitsByHash: LruMap<string, GitCommit>;

  // ── Wikilink diff tracking ───────────────────────────────────────────────
  prevWikilinks: Set<string>;
}

/**
 * Create the initial (zero) editor state.
 * Called once at webview startup before the TipTap editor is mounted.
 */
export function createEditorState(): EditorState {
  return {
    editor: null,
    isUpdating: false,

    ui: {
      formattingToolbar: null,
      editorTitlebar: null,
      editorStatusbar: null,
      editorMetaBar: null,
      floatingFormattingBar: null,
      floatingBarController: null,
      textContextMenuCtrl: null,
      tableContextMenuCtrl: null,
      imageContextMenuCtrl: null,
      tocPaneController: null,
      tocAnchors: [],
    },

    nav: {
      pendingNavigationReferences: { outgoing: [], backlinks: [] },
      pendingNavigationSearchResults: [],
      pendingNavigationStatusMessage: null,
      tocMaxDepth: 3,
    },

    showSelectionToolbar: true,
    compressTables: false,
    trimBlankLines: false,
    spellCheckEnabled: true,

    settings: {
      imagePath: undefined,
      mediaPath: undefined,
      mediaPathBase: undefined,
      imagePathBase: undefined,
      skipResizeWarning: false,
      developerMode: false,
      knowledgeGraphEnabled: false,
      aiModelDisplayName: undefined,
      aiImageModelDisplayName: undefined,
      reviewCommentAuthor: "",
    },

    docDirty: false,
    lastFullDocumentContent: null,
    editorFullyInitialized: false,

    updateTimeout: null,
    lastUserEditTime: 0,
    fileModifiedTime: 0,

    pendingInitialContent: null,
    hasSentReadySignal: false,
    isDomReady: document.readyState !== "loading",

    lastSentContentHash: null,
    lastSentTimestamp: 0,

    frontmatterService: createFrontmatterService(),

    knownCommitsByHash: new LruMap(200),

    prevWikilinks: new Set<string>(),
  };
}
