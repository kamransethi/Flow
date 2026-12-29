/** Central message type constants for webview ↔ extension communication. */
import type { FlowThemePresetId, FlowThemeMode } from "./flowThemePresets";
import type { SettingsUpdatePayload } from "./payloads/settingsPayloads";
import type { LinkHealthDocumentReportPayload } from "./payloads/linkHealthPayloads";
import type { RunHostCommandPayload } from "./payloads/hostCommandPayloads";
import * as Panels from "./payloads/panelPayloads";
import type * as LinkPreview from "./payloads/linkPreviewPayloads";
import type * as FileLink from "./payloads/fileLinkPayloads";
import type {
  AuditCheckFileResultPayload,
  AuditPickFileResultPayload,
} from "./payloads/auditPayloads";
import type { IconPickerContext } from "./iconRef";
import type { IconPickerState, IconPickerView } from "./iconPickerState";
import type { WikilinkNote } from "./types/wikilink";
import type {
  SettingOverrideScope,
  SettingsPageId,
  SettingsTarget,
} from "./settingsPages";
import type { HostAgentKind } from "./aiConnection";
import type * as HtmlOutlineMsg from "./payloads/htmlOutlinePayloads";
import type * as OfficeMsg from "./payloads/officePayloads";
import type * as PdfMsg from "./payloads/pdfPayloads";
/** The last external change to a document (spec 142). Full text, with frontmatter. */
export interface AgentReviewSnapshotPayload {
  /** The editor's content right before the external change was applied. */
  snapshot: string;
  /** The external content as applied. */
  agentContent: string;
}

/** Webview to host: the active Flow editor's selection (throttled on the host). */
export interface EditorContextChangedPayload {
  /** Absolute path; the host fills it from the open document when omitted. */
  file?: string;
  headingPath: string[];
  cursorLine: number;
  selection?: { text: string; startLine: number; endLine: number };
  block?: string;
}

export const MessageType = {
  ...Panels.PANEL_MESSAGE_TYPES, // Skills Library, Flow Home; editor lifecycle:
  READY: "ready",
  UPDATE: "update",
  EDIT: "edit",
  SAVE: "save",
  SAVE_AND_EDIT: "saveAndEdit",
  /** The webview could not serialize its edits; keep the document dirty (spec 135). */
  SAVE_BLOCKED: "saveBlocked",
  SAVED: "saved",
  SELECTION_CHANGE: "selectionChange",
  // ── Git sync ──
  TRIGGER_GIT_SYNC: "triggerGitSync",
  OPEN_GIT_SYNC_DIALOG: "openGitSyncDialog",
  EDITOR_CONTEXT_CHANGED: "editorContextChanged",
  EDITOR_CONTEXT_CLEARED: "editorContextCleared",
  // ── Agent edit review (spec 142, ADR 0016) ──
  EXTERNAL_CHANGE_SNAPSHOT: "externalChangeSnapshot",
  GET_REVIEW_SOURCE: "getReviewSource",
  OPEN_AGENT_DIFF: "openAgentDiff",
  REVIEW_SOURCE: "reviewSource",
  REVERT_AGENT_CHANGE: "revertAgentChange",
  // ── Link Guardian ──
  OPEN_DELETE_IMPACT_DIALOG: "openDeleteImpactDialog",
  OPEN_FILES_IN_TABS: "openFilesInTabs",
  JUMP_TO_FILE_LOCATION: "jumpToFileLocation",

  // ── Settings & theme ──
  SETTINGS_UPDATE: "settingsUpdate",
  UPDATE_SETTING: "updateSetting",

  // ── Outline & TOC ──
  OUTLINE_UPDATED: "outlineUpdated",
  SET_OUTLINE_VISIBLE: "setOutlineVisible",
  NAVIGATE_TO_HEADING: "navigateToHeading",
  RUN_EDITOR_COMMAND: "runEditorCommand",
  SCROLL_TO_ANCHOR: "scrollToAnchor",
  TOGGLE_TOC_OUTLINE_VIEW: "toggleTocOutlineView",
  /** Host → webview: open the Properties panel on a tab (spec 125). */
  OPEN_PROPERTIES_TAB: "openPropertiesTab",
  /** Host → webview: start presentation mode (spec 125). */
  START_PRESENTATION: "startPresentation",
  NAVIGATION_CONTEXT_REQUEST: "navigationContextRequest",
  NAVIGATION_CONTEXT_RESULT: "navigationContextResult",
  NAVIGATION_SEARCH_REQUEST: "navigationSearchRequest",
  NAVIGATION_SEARCH_RESULT: "navigationSearchResult",
  NAVIGATE_TO_BLOCK: "navigateToBlock",
  NAVIGATION_STATUS: "navigationStatus",
  REFRESH_DOCUMENT_LINKS: "refreshDocumentLinks",
  /** Inspector local graph (spec 143): ask for the workspace link graph. */
  LOCAL_GRAPH_REQUEST: "localGraphRequest",
  LOCAL_GRAPH_RESULT: "localGraphResult",

  // ── Image operations ──
  SAVE_IMAGE: "saveImage",
  IMAGE_SAVED: "imageSaved",
  IMAGE_ERROR: "imageError",
  HANDLE_WORKSPACE_IMAGE: "handleWorkspaceImage",
  INSERT_WORKSPACE_IMAGE: "insertWorkspaceImage",
  RESOLVE_IMAGE_URI: "resolveImageUri",
  IMAGE_URI_RESOLVED: "imageUriResolved",
  CHECK_IMAGE_IN_WORKSPACE: "checkImageInWorkspace",
  IMAGE_WORKSPACE_CHECK: "imageWorkspaceCheck",
  COPY_LOCAL_IMAGE_TO_WORKSPACE: "copyLocalImageToWorkspace",
  LOCAL_IMAGE_COPIED: "localImageCopied",
  LOCAL_IMAGE_COPY_ERROR: "localImageCopyError",
  RENAME_IMAGE: "renameImage",
  IMAGE_RENAMED: "imageRenamed",
  CHECK_IMAGE_RENAME: "checkImageRename",
  IMAGE_RENAME_CHECK: "imageRenameCheck",
  GET_IMAGE_REFERENCES: "getImageReferences",
  IMAGE_REFERENCES: "imageReferences",
  GET_IMAGE_METADATA: "getImageMetadata",
  IMAGE_METADATA: "imageMetadata",
  REVEAL_IMAGE_IN_OS: "revealImageInOS",
  REVEAL_IMAGE_IN_EXPLORER: "revealImageInExplorer",

  // ── File operations ──
  SEARCH_FILES: "searchFiles",
  FILE_SEARCH_RESULTS: "fileSearchResults",
  RECORD_FILE_LINK_PICK: "recordFileLinkPick",
  GET_FILE_HEADINGS: "getFileHeadings",
  FILE_HEADINGS_RESULT: "fileHeadingsResult",
  GET_MARKDOWN_LINK_PREVIEW: "getMarkdownLinkPreview",
  GET_MARKDOWN_LINK_TITLE: "getMarkdownLinkTitle",
  MARKDOWN_LINK_TITLE: "markdownLinkTitle",
  GET_MARKDOWN_FILES: "getMarkdownFiles",
  MARKDOWN_FILES_RESULT: "markdownFilesResult",
  GET_WORKSPACE_FILES: "getWorkspaceFiles",
  CLIPBOARD_READ: "clipboardRead",
  CLIPBOARD_TEXT: "clipboardText",
  WORKSPACE_FILES_RESULT: "workspaceFilesResult",
  SAVE_AND_OPEN_FILE: "saveAndOpenFile",
  BROWSE_LOCAL_FILE: "browseLocalFile",
  LOCAL_FILE_SELECTED: "localFileSelected",
  INSERT_FILE_LINK: "insertFileLink",
  SAVE_FILES: "saveFiles",
  FILES_SAVED: "filesSaved",
  FILE_SAVE_ERROR: "fileSaveError",
  HANDLE_FILE_LINK_DROP: "handleFileLinkDrop",
  RESOLVE_DROPPED_FILE: "resolveDroppedFile",
  DROPPED_FILE_RESOLVED: "droppedFileResolved",
  RESOLVE_PASTED_PATHS: "resolvePastedPaths",
  PASTED_PATHS_RESOLVED: "pastedPathsResolved",
  OPEN_FILE_AT_LOCATION: "openFileAtLocation",
  OPEN_FILE_LINK: "openFileLink",
  OPEN_EXTERNAL_LINK: "openExternalLink",
  OPEN_IMAGE: "openImage",
  OPEN_IMAGE_PICKER: "openImagePicker",
  OPEN_DRAWIO_FILE: "openDrawioFile",
  OPEN_SYSTEM_IMAGE_VIEWER: "openSystemImageViewer",

  // ── UI commands ──
  OPEN_SOURCE_VIEW: "openSourceView",
  OPEN_IN_TEXT_EDITOR: "openInTextEditor",
  OPEN_COMMAND_PALETTE: "openCommandPalette",
  OPEN_EXTENSION_SETTINGS: "openExtensionSettings",
  OPEN_ATTACHMENTS_FOLDER: "openAttachmentsFolder",
  SHOW_EMOJI_PICKER: "showEmojiPicker",
  INSERT_EMOJI: "insertEmoji",
  GET_FILE_URL: "getFileUrl",
  FILE_URL_READY: "fileUrlReady",

  // ── Export ──
  EXPORT_DOCUMENT: "exportDocument",
  EXPORT_RESULT: "exportResult",
  EXPORT_TABLE_CSV: "exportTableCsv",

  // ── Icon picker state: recents + remembered view per caller (spec 121 C5) ──
  GET_ICON_PICKER_STATE: "getIconPickerState",
  RECORD_ICON_PICK: "recordIconPick",
  ICON_PICKER_STATE: "iconPickerState",

  // ── Errors & logging ──
  SHOW_ERROR: "showError",
  SHOW_INFO: "showInfo",
  SHOW_STATUS: "showStatus",
  WEBVIEW_LOG: "webviewLog",

  // ── AI ──
  AI_REFINE: "aiRefine",
  AI_REFINE_RESULT: "aiRefineResult",
  AI_REFINE_CANCEL: "aiRefineCancel",
  AI_EXPLAIN: "aiExplain",
  AI_EXPLAIN_RESULT: "aiExplainResult",
  AI_EXPLAIN_CHUNK: "aiExplainChunk",
  AI_EXPLAIN_DONE: "aiExplainDone",
  AI_EXPLAIN_STOP: "aiExplainStop",
  AI_EXPLAIN_FOLLOWUP: "aiExplainFollowup",
  GET_AI_PROMPTS: "getAiPrompts",
  AI_PROMPTS: "aiPrompts",

  // ── Quick Prompts ──
  QUICK_PROMPTS_GET: "quickPrompts.getAll",
  QUICK_PROMPTS_DATA: "quickPrompts.data",
  QUICK_PROMPTS_SAVE: "quickPrompts.save",
  QUICK_PROMPTS_SAVED: "quickPrompts.saved",
  QUICK_PROMPTS_RESULT: "quickPrompts.result",
  QUICK_PROMPTS_EXPORT: "quickPrompts.export",
  QUICK_PROMPTS_EXPORT_RESULT: "quickPrompts.exportResult",
  QUICK_PROMPTS_IMPORT: "quickPrompts.import",
  QUICK_PROMPTS_RESET: "quickPrompts.resetDefaults",
  IMAGE_ASK: "imageAsk",
  IMAGE_ASK_RESULT: "imageAskResult",

  // ── Import / AI table naming ──
  REQUEST_TABLE_NAMES: "import.requestTableNames",
  TABLE_NAMES_RESULT: "import.tableNamesResult",

  // ── Front Matter ──
  FRONTMATTER_VALIDATE: "frontmatterValidate",
  FRONTMATTER_ERROR: "frontmatterError",
  FRONTMATTER_SAVE_OVERRIDE: "frontmatterSaveOverride",

  // ── Mermaid ──
  EDIT_MERMAID_SOURCE: "editMermaidSource",

  // ── Spreadsheet ──
  OPEN_SPREADSHEET_EDITOR: "openSpreadsheetEditor",
  SPREADSHEET_SAVED: "spreadsheetSaved",
  // Inner panel<->host leg (spec 105): the spreadsheet WebviewPanel's own save/cancel
  // handshake, previously an untyped {command: "save"|"cancel"} protocol.
  SPREADSHEET_PANEL_SAVE: "spreadsheetPanelSave",
  SPREADSHEET_PANEL_CANCEL: "spreadsheetPanelCancel",

  // ── PDF viewer (custom editor for .pdf files) ──
  PDF_PANEL_READY: "pdfPanelReady",
  PDF_PANEL_OPEN_LINK: "pdfPanelOpenLink",
  PDF_PANEL_LOAD: "pdfPanelLoad",
  PDF_PANEL_ERROR: "pdfPanelError",
  PDF_PANEL_GOTO: "pdfPanelGoto",
  PDF_PANEL_SETTINGS: "pdfPanelSettings",
  PDF_PANEL_DIRTY: "pdfPanelDirty",
  PDF_PANEL_DOC_INFO: "pdfPanelDocInfo",
  PDF_PANEL_SAVE_REQUEST: "pdfPanelSaveRequest",
  PDF_PANEL_SAVE_RESULT: "pdfPanelSaveResult",
  // ── Office Open XML viewer (custom editor for .docx / .pptx files, spec 180) ──
  OFFICE_PANEL_READY: "officePanelReady",
  OFFICE_PANEL_LOAD: "officePanelLoad",
  // ── HTML outline editor (spec 158, custom editor for .html files) ──
  HTML_OUTLINE_READY: "htmlOutlineReady",
  HTML_OUTLINE_LOAD: "htmlOutlineLoad",
  HTML_OUTLINE_ERROR: "htmlOutlineError",
  HTML_OUTLINE_EDIT: "htmlOutlineEdit",
  HTML_OUTLINE_OPEN: "htmlOutlineOpen",
  HTML_OUTLINE_REVEAL_SOURCE: "htmlOutlineRevealSource",
  /** Spec 163: undo / redo the document from the slide. */
  HTML_OUTLINE_UNDO: "htmlOutlineUndo",
  HTML_OUTLINE_PREF: "htmlOutlinePref",
  HTML_OUTLINE_FULL_SCREEN: "htmlOutlineFullScreen",

  // ── Drawing editor ──
  OPEN_EXCALIDRAW_EDITOR: "openExcalidrawEditor",
  EXCALIDRAW_SAVED: "excalidrawSaved",
  GENERATE_EXCALIDRAW_PREVIEW: "generateExcalidrawPreview",
  EXCALIDRAW_PREVIEW_GENERATED: "excalidrawPreviewGenerated",

  // ── Diagram custom-editor: generic save reused by all 3 diagram formats ──
  DIAGRAM_CUSTOM_EDITOR_SAVE: "diagramCustomEditorSave",

  // ── Linked content file operations ──
  CREATE_LINKED_FILE: "createLinkedFile",
  READ_LINKED_FILE: "readLinkedFile",
  WRITE_LINKED_FILE: "writeLinkedFile",
  WRITE_XLSX_LINKED_FILE: "writeXlsxLinkedFile",
  RENAME_LINKED_FILE: "renameLinkedFile",
  CHECK_FILE_REFERENCES: "checkFileReferences",
  LINKED_FILE_CREATED: "linkedFileCreated",
  LINKED_FILE_READ: "linkedFileRead",
  LINKED_FILE_WRITTEN: "linkedFileWritten",
  // Acknowledged, revisioned write outcome (spec 108 / ADR 0008). Sent for
  // both text and .xlsx writes; status distinguishes success, a stale-revision
  // conflict, and a hard error.
  LINKED_FILE_WRITE_RESULT: "linkedFileWriteResult",
  LINKED_FILE_RENAMED: "linkedFileRenamed",
  FILE_REFERENCES_RESULT: "fileReferencesResult",
  LINKED_FILE_CHANGED: "linkedFileChanged",
  // Embed card Export ▾ → "Save as SVG…/CSV…": the host asks where and writes it.
  EXPORT_EMBED_FILE: "exportEmbedFile",
  // ── Git History ──
  GET_GIT_HISTORY: "git.getHistory",
  GIT_HISTORY_RESULT: "git.historyResult",
  GET_GIT_DIFF: "git.getDiff",
  GIT_DIFF_RESULT: "git.diffResult",
  GET_WORKING_DIFF: "git.getWorkingDiff",
  WORKING_DIFF_RESULT: "git.workingDiffResult",
  RESTORE_FILE_VERSION: "git.restoreVersion",
  // ── Wikilink & tag navigation ──
  CREATE_WIKILINK: "createWikilink",
  OPEN_WIKILINK: "openWikilink",
  OPEN_TAGGED_DOC: "openTaggedDoc",
  NOTE_INDEX: "noteIndex",
  LINK_PREVIEW: "linkPreview",
  TAG_PREVIEW: "tagPreview",
  GET_WIKILINK_PREVIEW: "getWikilinkPreview",
  GET_WIKILINK_TITLE: "getWikilinkTitle",
  WIKILINK_TITLE: "wikilinkTitle",
  GET_TAG_PREVIEW: "getTagPreview",

  // ── Knowledge Graph ──
  OPEN_GRAPH_CHAT: "openGraphChat",
  OPEN_GRAPH_VIEW: "openGraphView",
  OPEN_FEATURE_TOUR: "openFeatureTour",
  // Graph panel host<->webview protocol (spec 105); wire values unchanged.
  GRAPH_INIT: "graph.init",
  GRAPH_UPDATE: "graph.update",
  GRAPH_ACTIVE_CHANGED: "graph.activeChanged",
  GRAPH_ERROR: "graph.error",
  GRAPH_SELECT_NODE: "graph.selectNode",
  GRAPH_REFRESH: "graph.refresh",
  GRAPH_OPEN_NOTE: "graph.openNote",
  GRAPH_FOCUS_NODE: "graph.focusNode",
  // Broken-link placeholder node: opens its source file at the exact line,
  // unlike GRAPH_OPEN_NOTE (which carries a note URI, no line).
  GRAPH_JUMP_TO_LOCATION: "graph.jumpToLocation",
  // "Create note" from a missing node's hover card (spec 143).
  GRAPH_CREATE_NOTE: "graph.createNote",
  /** Open the full Link health issues list from the graph issues tray. */
  GRAPH_OPEN_ISSUES: "graph.openIssues",

  // ── Wikilink change tracking ──
  WIKILINK_DIFF: "wikilinkDiff",

  // ── Auto-Update ──
  CHECK_FOR_UPDATE: "checkForUpdate",
  UPDATE_STATE_CHANGED: "updateStateChanged",
  START_UPDATE: "startUpdate",
  DISMISS_UPDATE: "dismissUpdate",

  // ── Spell check ──
  SPELL_CHECK_REQUEST: "spellCheck.request",
  SPELL_CHECK_RESULTS: "spellCheck.results",
  SPELL_CHECK_ADD_WORD: "spellCheck.addWord",
  SPELL_CHECK_IGNORE_WORD: "spellCheck.ignoreWord",

  // ── Settings panel (spec 105) ──
  // Values unchanged from the pre-existing hand-maintained MSG object /
  // untracked string literals in src/editor/SettingsPanel.ts — only the
  // source of truth moves here so lint:message-contracts can cover them.
  SETTINGS_GET_ALL: "settings.getAllSettings",
  SETTINGS_ALL_DATA: "settings.allSettingsData",
  SETTINGS_CHECK_OLLAMA: "settings.checkOllama",
  SETTINGS_OLLAMA_STATUS: "settings.ollamaStatus",
  /** Host acknowledgement of every UPDATE_SETTING write (ok or failed). */
  SETTINGS_UPDATE_RESULT: "settings.updateResult",
  // Generic model-listing pair used by every LLM provider's model picker
  // (see SettingDef type "model-select" and LlmProviderDescriptor.listModels) —
  // one message pair instead of one per provider.
  SETTINGS_FETCH_MODELS: "settings.fetchModels",
  SETTINGS_MODELS_RESULT: "settings.modelsResult",
  /** Which agent the host offers, for Settings → AI (spec 129). */
  SETTINGS_GET_AI_HOST: "settings.getAiHost",
  SETTINGS_AI_HOST: "settings.aiHost",
  SETTINGS_BROWSE_PATH: "settings.browsePath",
  SETTINGS_BROWSE_PATH_RESULT: "settings.browsePathResult",
  SETTINGS_OPEN_FILE: "settings.openFile",
  /** Open the native VS Code settings editor filtered to one setting. */
  SETTINGS_OPEN_NATIVE: "settings.openNative",
  SETTINGS_USE_GIT_NAME: "settings.useGitName",
  /** Remove a workspace (and workspace-folder) override of one setting. */
  SETTINGS_RESET_WORKSPACE_OVERRIDE: "settings.resetWorkspaceOverride",
  /** Host asks an already-open Settings surface to show a page and row. */
  SETTINGS_NAVIGATE: "settings.navigate",
  FLOW_THEME_UPDATE: "flow.themeUpdate",
  SETTINGS_INDEXER_GET_STATS: "indexer.getStats",
  SETTINGS_INDEXER_STATS_RESULT: "indexer.statsResult",
  SETTINGS_INDEXER_REBUILD: "indexer.rebuild",
  SETTINGS_INDEXER_REBUILD_RESULT: "indexer.rebuildResult",
  SETTINGS_GRAPH_STATS_RESULT: "graph.statsResult",
  DOCTOR_RUN_CHECKS: "doctor.runChecks",
  DOCTOR_CHECKS_RESULT: "doctor.checksResult",
  // ── Document audit ──
  AUDIT_CHECK_FILE: "auditCheckFile",
  AUDIT_CHECK_FILE_RESULT: "auditCheckFileResult",
  AUDIT_PICK_FILE: "auditPickFile",
  AUDIT_PICK_FILE_RESULT: "auditPickFileResult",

  // ── AI Agents ──

  // ── Graph panel (spec 125, WP-B); payloads in payloads/graphPayloads.ts ──
  /** Host → graph webview: the saved per-workspace view settings. */
  GRAPH_SETTINGS_RESTORE: "graph.settingsRestore",
  /** Graph webview → host: save the view settings to workspaceState. */
  GRAPH_SETTINGS_SAVE: "graph.settingsSave",
  /** Graph webview → host: run "Rebuild index". */
  GRAPH_REBUILD_INDEX: "graph.rebuildIndex",
  /** Graph webview → host: save a PNG of the canvas (data URL). */
  GRAPH_EXPORT_IMAGE: "graph.exportImage",
  /** Graph webview → host: lock or unlock the graph's editor group. */
  GRAPH_SET_GROUP_LOCK: "graph.setGroupLock",
  /** Host → graph webview: whether the graph's editor group is locked. */
  GRAPH_GROUP_LOCK_STATE: "graph.groupLockState",

  // ── Panels (spec 125, WP-C2) ──
  /** .excalidraw file editor webview → host: the scene changed (marks the file dirty). */
  DRAWING_DOCUMENT_CHANGED: "drawingDocumentChanged",
  /** Host → .excalidraw file editor webview: replace the scene in place (revert, external change). */
  DRAWING_DOCUMENT_UPDATE: "drawingDocumentUpdate",

  // ── Link health (spec 125, ADR 0017) ──
  /** Host → editor webview: this document's broken and ambiguous links (Properties → Issues). */
  LINK_HEALTH_DOCUMENT_REPORT: "linkHealthDocumentReport",

  // ── Host commands (spec 127 L4, ADR 0017) ──
  /** Webview → host: run an allow-listed VS Code command (payloads/hostCommandPayloads.ts). */
  RUN_HOST_COMMAND: "runHostCommand",
} as const;

/** Union of all valid message type string values. */
export type MessageTypeValue = (typeof MessageType)[keyof typeof MessageType];

/** Quick Prompts operation a QUICK_PROMPTS_RESULT reports on. */
export type QuickPromptsAction =
  "load" | "save" | "delete" | "reset" | "import" | "export";

// ── Typed message protocol ────────────────────────────────────────────────────
//
// Payload shapes for the most-used message types. Messages not listed here fall
// back to `Record<string, unknown>` — they remain functional but untyped until
// migrated. Add new entries here as message flows are refactored.

/** File formats an embed card can save through EXPORT_EMBED_FILE. */
export type EmbedExportFormat = "svg" | "png" | "csv" | "form";

/** Payload sent FROM the webview TO the extension host. */
export type WebviewToHostPayloadMap = Panels.PanelToHostPayloads & {
  [MessageType.READY]: Record<string, never>;
  [MessageType.EDIT]: { content: string };
  [MessageType.SAVE]: Record<string, never>;
  [MessageType.SAVE_AND_EDIT]: { content: string; requestId: string };
  /** A block could not be converted to Markdown; nothing was sent. */
  [MessageType.SAVE_BLOCKED]: { blockType: string };
  [MessageType.SELECTION_CHANGE]: {
    pos: number;
    from: number;
    to: number;
    selectedText?: string;
  };
  [MessageType.OUTLINE_UPDATED]: { outline: unknown };
  [MessageType.NAVIGATION_CONTEXT_REQUEST]: { requestId: string };
  [MessageType.LOCAL_GRAPH_REQUEST]: Record<never, never>;
  [MessageType.WEBVIEW_LOG]: {
    level: "error" | "warn" | "info";
    message: string;
    details?: unknown;
  };
  [MessageType.SHOW_ERROR]: { message: string };
  [MessageType.SHOW_INFO]: { message: string };
  [MessageType.SHOW_STATUS]: { message: string; durationMs?: number };
  [MessageType.GET_WORKSPACE_FILES]: Record<string, never>;
  [MessageType.CLIPBOARD_READ]: { requestId?: string };
  [MessageType.GET_MARKDOWN_FILES]: Record<string, never>;
  [MessageType.GET_GIT_HISTORY]: Record<string, never>;
  [MessageType.GET_GIT_DIFF]: { commitHash: string };
  [MessageType.GET_WORKING_DIFF]: Record<string, never>;
  [MessageType.RESTORE_FILE_VERSION]: { commitHash: string };
  [MessageType.OPEN_EXTERNAL_LINK]: { url: string };
  [MessageType.OPEN_FILE_LINK]: { path: string; openToSide?: boolean };
  [MessageType.OPEN_IMAGE]: { path: string };
  [MessageType.PDF_PANEL_READY]: Record<string, never>;
  [MessageType.OFFICE_PANEL_READY]: Record<string, never>;
  [MessageType.HTML_OUTLINE_READY]: Record<string, never>;
  [MessageType.HTML_OUTLINE_EDIT]: HtmlOutlineMsg.HtmlOutlineEditPayload;
  [MessageType.HTML_OUTLINE_OPEN]: { as: "text" | "browser" };
  [MessageType.HTML_OUTLINE_REVEAL_SOURCE]: { id: number };
  [MessageType.HTML_OUTLINE_UNDO]: { redo: boolean };
  [MessageType.HTML_OUTLINE_PREF]: HtmlOutlineMsg.HtmlOutlinePrefPayload;
  [MessageType.HTML_OUTLINE_FULL_SCREEN]: HtmlOutlineMsg.HtmlOutlineFullScreen;
  [MessageType.PDF_PANEL_OPEN_LINK]: { url: string };
  [MessageType.PDF_PANEL_DIRTY]: Record<string, never>;
  [MessageType.PDF_PANEL_DOC_INFO]: PdfMsg.PdfDocInfoPayload;
  [MessageType.PDF_PANEL_SAVE_RESULT]: {
    requestId: string;
    /** The PDF with edits written in; absent when `error` is set. */
    bytes?: Uint8Array;
    error?: string;
  };
  [MessageType.WIKILINK_DIFF]: { added: string[]; removed: string[] };
  [MessageType.SAVE_AND_OPEN_FILE]: { filePath: string };
  [MessageType.RESOLVE_IMAGE_URI]: { relativePath: string; requestId: string };
  [MessageType.EXPORT_DOCUMENT]: {
    format: "pdf" | "docx";
    doc: Record<string, unknown>; // ProseMirrorJSON — typed as unknown to avoid PM runtime in shared/
    assets: Array<{
      nodeId: string;
      format: string;
      pngDataUrl: string;
    }>;
    localImages: Array<{ relativeSrc: string; absolutePath: string }>;
    title: string;
    frontmatter: Record<string, unknown>;
    /** True when a non-empty frontmatter block could not be parsed, so
     *  `frontmatter` is empty and the title falls back to the first heading. */
    frontmatterUnreadable?: boolean;
    sourceFilePath: string;
  };
  [MessageType.SPELL_CHECK_REQUEST]: {
    segments: Array<{ text: string; pmFrom: number }>;
  };
  [MessageType.SPELL_CHECK_ADD_WORD]: { word: string };
  [MessageType.SPELL_CHECK_IGNORE_WORD]: { word: string };
  [MessageType.OPEN_EXCALIDRAW_EDITOR]: {
    requestId: string;
    snapshot: string;
    /**
     * Mermaid source to convert into the initial drawing scene (spec 104).
     * When present, the panel ignores `snapshot` and instead runs
     * @excalidraw/mermaid-to-excalidraw on this source to build the scene.
     */
    mermaidSource?: string;
  };
  [MessageType.OPEN_SPREADSHEET_EDITOR]: {
    requestId: string;
    csv: string;
    meta: Record<string, unknown> | null;
    /** Source format of the linked file. Defaults to "csv" when omitted. */
    format?: "csv" | "xlsx";
    /** Linked file path (relative to the document), when known — needed so
     *  the host can load an .xlsx file directly from disk via xlsxHost.ts
     *  rather than trusting the (utf8-decoded, possibly garbled) `csv` text
     *  the webview read through the generic linked-file text pipeline. */
    filePath?: string | null;
  };
  [MessageType.CREATE_LINKED_FILE]: {
    docPath: string;
    filename: string;
    content: string;
    format: string;
    /** Echoed back on LINKED_FILE_CREATED. Without it the reply is an
     *  unaddressed broadcast that any inline node would adopt. */
    requestId: string;
  };
  [MessageType.READ_LINKED_FILE]: { filePath: string; requestId: string };
  [MessageType.WRITE_LINKED_FILE]: {
    filePath: string;
    content: string;
    /** Correlates the acknowledged LINKED_FILE_WRITE_RESULT (spec 108). */
    requestId?: string;
    /** Revision the webview last loaded; a mismatch on disk is a conflict. */
    expectedRevision?: string;
    /** Set after the user resolves a conflict with "Overwrite". */
    overwrite?: boolean;
  };
  /**
   * Persists an edit made in an embedded, live IronCalc spreadsheet block
   * straight to its .xlsx sidecar. `icBase64` is base64 IronCalc ic bytes,
   * never text, so this never routes through WRITE_LINKED_FILE's utf8 write.
   */
  [MessageType.WRITE_XLSX_LINKED_FILE]: {
    filePath: string;
    icBase64: string;
    requestId?: string;
    expectedRevision?: string;
    overwrite?: boolean;
  };
  [MessageType.RENAME_LINKED_FILE]: {
    oldPath: string;
    newPath: string;
    docPath: string;
  };
  [MessageType.CHECK_FILE_REFERENCES]: { filePath: string };
  [MessageType.EXPORT_EMBED_FILE]: {
    format: EmbedExportFormat;
    /** File name offered in the save dialog, e.g. "process.svg". */
    suggestedName: string;
    /** Text for svg/csv; base64 (no data: prefix) for png. */
    data: string;
  };
  [MessageType.GENERATE_EXCALIDRAW_PREVIEW]: {
    json: string;
    requestId: string;
  };

  // ── Settings ──
  [MessageType.UPDATE_SETTING]: { key: string; value: unknown };

  // ── Outline & navigation ──
  [MessageType.NAVIGATION_SEARCH_REQUEST]: { requestId: string; query: string };
  [MessageType.REFRESH_DOCUMENT_LINKS]: Record<never, never>;

  // ── Image operations ──
  [MessageType.SAVE_IMAGE]: {
    placeholderId: string;
    name: string;
    data: number[];
    mimeType: string;
    targetFolder?: string;
    /** The mediaPathBase value the user chose in the save dialog (overrides VS Code config). */
    mediaPathBase?: string;
  };
  [MessageType.HANDLE_WORKSPACE_IMAGE]: {
    sourcePath: string;
    fileName: string;
    insertPosition?: number;
  };
  [MessageType.CHECK_IMAGE_IN_WORKSPACE]: {
    imagePath: string;
    requestId: string;
  };
  [MessageType.COPY_LOCAL_IMAGE_TO_WORKSPACE]: {
    absolutePath: string;
    placeholderId: string;
    targetFolder?: string;
  };
  [MessageType.RENAME_IMAGE]: {
    oldPath: string;
    newName: string;
    updateAllReferences?: boolean;
    allowOverwrite?: boolean;
  };
  [MessageType.CHECK_IMAGE_RENAME]: {
    requestId: string;
    oldPath: string;
    newName: string;
  };
  [MessageType.GET_IMAGE_REFERENCES]: { requestId: string; imagePath: string };
  [MessageType.GET_IMAGE_METADATA]: { imagePath: string; requestId: string };
  [MessageType.REVEAL_IMAGE_IN_OS]: { imagePath: string };
  [MessageType.REVEAL_IMAGE_IN_EXPLORER]: { imagePath: string };

  // ── File operations ──
  [MessageType.SEARCH_FILES]: FileLink.SearchFilesPayload;
  [MessageType.RECORD_FILE_LINK_PICK]: FileLink.RecordFileLinkPickPayload;
  [MessageType.GET_FILE_HEADINGS]: { filePath: string; requestId: number };
  [MessageType.GET_MARKDOWN_LINK_PREVIEW]: { path: string };
  [MessageType.GET_MARKDOWN_LINK_TITLE]: { path: string };
  [MessageType.BROWSE_LOCAL_FILE]: Record<never, never>;
  [MessageType.SAVE_FILES]: {
    requestId: string;
    files: Array<{ name: string; data: number[]; mimeType: string }>;
    targetFolder?: string;
  };
  [MessageType.HANDLE_FILE_LINK_DROP]: FileLink.HandleFileLinkDropPayload;
  [MessageType.RESOLVE_DROPPED_FILE]: FileLink.ResolveDroppedFilePayload;
  [MessageType.RESOLVE_PASTED_PATHS]: FileLink.ResolvePastedPathsPayload;
  [MessageType.OPEN_FILE_AT_LOCATION]: {
    fsPath: string;
    line?: number;
    openToSide?: boolean;
  };

  // ── UI commands ──
  [MessageType.OPEN_IMAGE_PICKER]: { insertPosition?: number };
  [MessageType.OPEN_DRAWIO_FILE]: { path: string };
  [MessageType.OPEN_SYSTEM_IMAGE_VIEWER]: { path: string };
  [MessageType.OPEN_SOURCE_VIEW]: Record<never, never>;
  [MessageType.OPEN_IN_TEXT_EDITOR]: Record<never, never>;
  [MessageType.OPEN_COMMAND_PALETTE]: Record<never, never>;
  [MessageType.OPEN_EXTENSION_SETTINGS]: {
    page?: SettingsPageId;
    anchor?: string;
  };
  [MessageType.SETTINGS_OPEN_NATIVE]: { key: string };
  [MessageType.SETTINGS_USE_GIT_NAME]: { key: string };
  [MessageType.SETTINGS_RESET_WORKSPACE_OVERRIDE]: { key: string };
  [MessageType.SETTINGS_CHECK_OLLAMA]: Record<never, never>;
  /** `providerId` is an AI connection id ("ideAgent" | "ollama"). */
  [MessageType.SETTINGS_FETCH_MODELS]: {
    providerId: string;
    modelsKey: string;
  };
  [MessageType.SETTINGS_GET_AI_HOST]: Record<never, never>;
  [MessageType.OPEN_ATTACHMENTS_FOLDER]: Record<never, never>;
  [MessageType.SHOW_EMOJI_PICKER]: Record<never, never>;
  [MessageType.GET_FILE_URL]: { fileUri?: string; requestId?: string };
  [MessageType.EXPORT_TABLE_CSV]: { csv: string };
  [MessageType.GET_ICON_PICKER_STATE]: Record<string, never>;
  /** A pick: `id` joins the recents; `view` (null for single-family
   *  pickers) becomes `context`'s remembered view. */
  [MessageType.RECORD_ICON_PICK]: {
    id: string;
    context: IconPickerContext;
    view: IconPickerView | null;
  };
  [MessageType.TRIGGER_GIT_SYNC]: { commitMessage: string };
  [MessageType.EDITOR_CONTEXT_CHANGED]: EditorContextChangedPayload;
  [MessageType.EDITOR_CONTEXT_CLEARED]: Record<never, never>;
  /** An external change was applied: the content before it and after it. */
  [MessageType.EXTERNAL_CHANGE_SNAPSHOT]: AgentReviewSnapshotPayload;
  /** Which agent the host offers (answered with REVIEW_SOURCE). */
  [MessageType.GET_REVIEW_SOURCE]: Record<never, never>;
  /** Open vscode.diff between the snapshot and the file. */
  [MessageType.OPEN_AGENT_DIFF]: Record<never, never>;
  [MessageType.OPEN_FILES_IN_TABS]: { paths: string[] };
  [MessageType.JUMP_TO_FILE_LOCATION]: { path: string; lineNumber: number };

  // ── AI ──
  [MessageType.AI_REFINE]: {
    mode: string;
    selectedText: string;
    from: number;
    to: number;
    promptText?: string;
    systemPromptText?: string;
    documentContent?: string;
    documentTitle?: string;
    /** Echoed in AI_REFINE_RESULT so the webview can drop late replies. */
    requestId?: string;
  };
  [MessageType.AI_REFINE_CANCEL]: { requestId?: string };
  [MessageType.AI_EXPLAIN]: {
    documentText: string;
    actionId?: string;
    promptName?: string;
  };
  [MessageType.AI_EXPLAIN_STOP]: Record<never, never>;
  [MessageType.AI_EXPLAIN_FOLLOWUP]: { query: string; history: unknown[] };
  [MessageType.GET_AI_PROMPTS]: Record<never, never>;

  // ── Quick Prompts ──
  [MessageType.QUICK_PROMPTS_GET]: Record<never, never>;
  [MessageType.QUICK_PROMPTS_SAVE]: {
    prompts: unknown[];
    /** Echoed back in QUICK_PROMPTS_RESULT so the UI can word the outcome. */
    action?: QuickPromptsAction;
  };
  [MessageType.QUICK_PROMPTS_EXPORT]: Record<never, never>;
  [MessageType.QUICK_PROMPTS_IMPORT]: Record<never, never>;
  [MessageType.QUICK_PROMPTS_RESET]: Record<never, never>;

  // ── Image AI ──
  [MessageType.IMAGE_ASK]: {
    action: string;
    imageSrc: string;
    imageAlt?: string;
    customPrompt?: string;
  };

  // ── Import / AI table naming ──
  /** Webview sends table HTML snippets; host responds with TABLE_NAMES_RESULT. */
  [MessageType.REQUEST_TABLE_NAMES]: { tableHtmlSnippets: string[] };

  // ── Diagram editors ──
  [MessageType.EDIT_MERMAID_SOURCE]: { code: string };

  // ── Wikilink & tag navigation ──
  [MessageType.CREATE_WIKILINK]: { identifier: string };
  [MessageType.OPEN_WIKILINK]: { identifier: string; openToSide?: boolean };
  [MessageType.OPEN_TAGGED_DOC]: { fsPath: string };
  [MessageType.GET_WIKILINK_PREVIEW]: { identifier: string; embed?: boolean };
  [MessageType.GET_WIKILINK_TITLE]: { identifier: string };
  [MessageType.GET_TAG_PREVIEW]: { tag: string };

  // ── Knowledge Graph ──
  [MessageType.OPEN_GRAPH_CHAT]: Record<never, never>;
  [MessageType.OPEN_GRAPH_VIEW]: Record<never, never>;
  [MessageType.OPEN_FEATURE_TOUR]: Record<never, never>;

  // ── Auto-Update ──
  [MessageType.CHECK_FOR_UPDATE]: Record<never, never>;
  [MessageType.START_UPDATE]: Record<never, never>;
  [MessageType.DISMISS_UPDATE]: Record<never, never>;

  // ── Document audit ──
  [MessageType.AUDIT_CHECK_FILE]: { requestId: string; path: string };
  [MessageType.AUDIT_PICK_FILE]: { requestId: string; fileType: string };

  // ── AI Agents ──

  // ── Panels (spec 125, WP-C2) ──
  [MessageType.DRAWING_DOCUMENT_CHANGED]: { snapshot: string };

  // ── Host commands (spec 127 L4, ADR 0017) ──
  [MessageType.RUN_HOST_COMMAND]: RunHostCommandPayload;
};

export type { SettingsUpdatePayload } from "./payloads/settingsPayloads";

/**
 * The workspace link graph around the open note (spec 143), for the
 * Inspector's local graph. The webview computes the 1 or 2 hop subset.
 */
export type LocalGraphResultPayload = {
  /** Node id of the open note, or null when it is not in the index. */
  currentNodeId: string | null;
  nodes: Array<{
    nodeId: string;
    title: string;
    kind: "resolved" | "unresolved" | "asset";
    isMissing?: boolean;
    uri?: string;
    workspacePath?: string;
  }>;
  edges: Array<{ source: string; target: string; isResolved: boolean }>;
};

export type HostToWebviewPayloadMap = Panels.PanelToWebviewPayloads & {
  [MessageType.HTML_OUTLINE_LOAD]: HtmlOutlineMsg.HtmlOutlineLoadPayload;
  [MessageType.HTML_OUTLINE_ERROR]: { message: string };
  [MessageType.PDF_PANEL_LOAD]: PdfMsg.PdfPanelLoadPayload;
  [MessageType.OFFICE_PANEL_LOAD]: OfficeMsg.OfficePanelLoadPayload;
  [MessageType.PDF_PANEL_SAVE_REQUEST]: { requestId: string };
  [MessageType.PDF_PANEL_ERROR]: { message: string };
  [MessageType.PDF_PANEL_GOTO]: { fragment: string };
  [MessageType.PDF_PANEL_SETTINGS]: { preRenderPages: number };
  [MessageType.UPDATE]: { content: string; initialLoad?: boolean };
  [MessageType.SAVED]: { success?: boolean; requestId?: string };
  [MessageType.SETTINGS_UPDATE]: SettingsUpdatePayload;
  [MessageType.FLOW_THEME_UPDATE]: {
    theme: FlowThemeMode;
    preset: FlowThemePresetId;
  };
  [MessageType.SETTINGS_UPDATE_RESULT]: {
    key: string;
    ok: boolean;
    error?: string;
  };
  [MessageType.SETTINGS_ALL_DATA]: {
    settings: Record<string, unknown>;
    /** Keys whose effective value comes from a Workspace or folder scope. */
    overrides?: Record<string, SettingOverrideScope>;
    /** The overriding value for each key in `overrides`. */
    overrideValues?: Record<string, unknown>;
  };
  [MessageType.SETTINGS_NAVIGATE]: SettingsTarget;
  [MessageType.SETTINGS_OLLAMA_STATUS]: {
    available: boolean;
    endpoint?: string;
    /** Why the endpoint failed, shown in the connection status line. */
    error?: string;
  };
  [MessageType.SETTINGS_MODELS_RESULT]: {
    modelsKey: string;
    models: string[];
    /** Display label per model value, e.g. "GPT-4.1 (copilot)". */
    labels?: Record<string, string>;
    error?: string;
  };
  [MessageType.SETTINGS_AI_HOST]: { agent: HostAgentKind; label: string };
  [MessageType.NAVIGATION_CONTEXT_RESULT]: {
    requestId?: string;
    documentUri: string;
    headings: Array<{
      id?: string;
      text?: string;
      level?: number;
      pos?: number;
    }>;
    references: {
      outgoing: unknown[];
      backlinks: unknown[];
    };
  };
  [MessageType.LOCAL_GRAPH_RESULT]: LocalGraphResultPayload;
  [MessageType.NAVIGATION_SEARCH_RESULT]: {
    requestId: string;
    results: unknown[];
  };
  [MessageType.WORKSPACE_FILES_RESULT]: {
    files: Array<{ path: string; name: string }>;
  };
  [MessageType.MARKDOWN_FILES_RESULT]: {
    files: Array<{ path: string; name: string }>;
  };
  [MessageType.GIT_HISTORY_RESULT]: { commits: unknown[] };
  [MessageType.GIT_DIFF_RESULT]: {
    original: string;
    modified: string;
    commitHash: string;
  };
  [MessageType.WORKING_DIFF_RESULT]: { original: string; modified: string };
  [MessageType.FRONTMATTER_VALIDATE]: { yaml: string };
  [MessageType.IMAGE_URI_RESOLVED]: {
    src: string;
    uri: string;
    requestId: string;
  };
  [MessageType.EXPORT_RESULT]: {
    success: boolean;
    path?: string;
    error?: string;
  };
  [MessageType.OPEN_GIT_SYNC_DIALOG]: Record<string, never>;
  /** The host agent's name, or null when the host has none. */
  [MessageType.REVIEW_SOURCE]: { agentName: string | null };
  /** "Revert agent change": undo the last external change from the snapshot. */
  [MessageType.REVERT_AGENT_CHANGE]: AgentReviewSnapshotPayload;
  [MessageType.OPEN_DELETE_IMPACT_DIALOG]: {
    deletedPath: string;
    affected: Array<{
      sourcePath: string;
      lineNumber: number;
      context: string;
    }>;
  };
  [MessageType.INSERT_EMOJI]: { emoji: string };
  [MessageType.SPELL_CHECK_RESULTS]: {
    errors: Array<{
      from: number;
      to: number;
      word: string;
      suggestions: string[];
    }>;
  };
  [MessageType.EXCALIDRAW_SAVED]: {
    requestId: string;
    snapshot: string;
    svg?: string;
  };
  [MessageType.SPREADSHEET_SAVED]: {
    requestId: string;
    /** First-sheet CSV rendering. This is the persisted content for "csv"
     *  linked files; for "xlsx" it is ignored (the authoritative content
     *  already went to disk as .xlsx before this message was posted). */
    csv: string;
    meta: Record<string, unknown> | null;
    /** Source format of the linked file. Defaults to "csv" when omitted. */
    format?: "csv" | "xlsx";
    /** Base64 IronCalc ic bytes of the saved workbook, for "xlsx" only. Lets
     *  the embedded block refresh its live grid without re-reading the file. */
    icBase64?: string;
  };
  [MessageType.LINKED_FILE_CREATED]: { filePath: string; requestId: string };
  [MessageType.LINKED_FILE_READ]: {
    filePath: string;
    content: string;
    requestId: string;
    /** Opaque host-computed revision of the raw file bytes (spec 108). */
    revision?: string;
  };
  [MessageType.LINKED_FILE_WRITTEN]: { filePath: string };
  /**
   * Acknowledged outcome of a WRITE_LINKED_FILE / WRITE_XLSX_LINKED_FILE
   * (spec 108 / ADR 0008). `status`:
   *  - "ok": written; `revision` is the new on-disk revision.
   *  - "conflict": disk revision no longer matches `expectedRevision`; the
   *    write did NOT happen. `revision` is the current on-disk revision.
   *  - "error": write failed; `message` is a safe, user-facing reason.
   */
  [MessageType.LINKED_FILE_WRITE_RESULT]: {
    filePath: string;
    requestId?: string;
    status: "ok" | "conflict" | "error";
    revision?: string;
    message?: string;
  };
  [MessageType.LINKED_FILE_RENAMED]: { oldPath: string; newPath: string };
  [MessageType.FILE_REFERENCES_RESULT]: {
    filePath: string;
    referencedBy: string[];
  };
  [MessageType.LINKED_FILE_CHANGED]: {
    filePath: string;
    exists: boolean;
    content?: string;
    /** Revision of the changed file, when it still exists (spec 108). */
    revision?: string;
  };
  [MessageType.EXCALIDRAW_PREVIEW_GENERATED]: {
    requestId: string;
    svg: string;
  };

  // ── Outline & navigation ──
  [MessageType.SET_OUTLINE_VISIBLE]: { visible: boolean };
  [MessageType.NAVIGATE_TO_HEADING]: { pos: number };
  /** Command Palette entry: run the registry command `id` in the active editor. */
  [MessageType.RUN_EDITOR_COMMAND]: { id: string };
  /**
   * Scroll a freshly-opened (or already-open) document to the heading whose
   * GFM slug matches `slug`. Sent after a cross-file `file.md#anchor` link is
   * followed. See `handleOpenFileLink` / `handleReady`.
   */
  [MessageType.SCROLL_TO_ANCHOR]: { slug: string };
  [MessageType.TOGGLE_TOC_OUTLINE_VIEW]: Record<never, never>;
  /** `runAudit`: start the document audit after the Issues tab opens. */
  [MessageType.OPEN_PROPERTIES_TAB]: {
    tab: "outline" | "properties" | "links" | "issues" | "ai";
    runAudit?: boolean;
    showWorkingDiff?: boolean;
  };
  [MessageType.START_PRESENTATION]: Record<never, never>;
  [MessageType.NAVIGATE_TO_BLOCK]: { pos: number; blockId?: string };
  [MessageType.NAVIGATION_STATUS]: {
    level: "info" | "warning";
    code: string;
    message: string;
  };

  // ── Image operations ──
  [MessageType.IMAGE_SAVED]: { placeholderId: string; newSrc: string };
  [MessageType.IMAGE_ERROR]: { placeholderId: string; error: string };
  [MessageType.INSERT_WORKSPACE_IMAGE]: {
    relativePath: string;
    altText: string;
    insertPosition?: number;
  };
  [MessageType.IMAGE_WORKSPACE_CHECK]: {
    requestId: string;
    inWorkspace: boolean;
    absolutePath?: string;
  };
  [MessageType.LOCAL_IMAGE_COPIED]: {
    placeholderId: string;
    relativePath: string;
    originalPath: string;
  };
  [MessageType.LOCAL_IMAGE_COPY_ERROR]: {
    placeholderId: string;
    error: string;
  };
  [MessageType.IMAGE_RENAMED]: {
    success: boolean;
    oldPath?: string;
    newPath?: string;
    filesUpdated?: number;
    error?: string;
  };
  [MessageType.IMAGE_RENAME_CHECK]: {
    requestId: string;
    exists: boolean;
    newFilename: string;
    newPath: string;
    error?: string;
  };
  [MessageType.IMAGE_REFERENCES]: {
    requestId: string;
    imagePath: string;
    currentFileCount: number;
    otherFiles: Array<{
      fsPath: string;
      matches: Array<{ line: number; text: string }>;
    }>;
    error?: string;
  };
  [MessageType.IMAGE_METADATA]: {
    requestId: string;
    metadata: {
      filename: string;
      size: number;
      dimensions: { width: number; height: number };
      lastModified: number;
      path: string;
    } | null;
  };

  [MessageType.CLIPBOARD_TEXT]: { text: string; requestId?: string };

  // ── File operations ──
  [MessageType.FILE_SEARCH_RESULTS]: FileLink.FileSearchResultsPayload;
  [MessageType.FILE_HEADINGS_RESULT]: {
    headings: Array<{ text: string; level: number; slug: string }>;
    requestId: number;
  };
  [MessageType.LOCAL_FILE_SELECTED]: {
    filename: string;
    path: string;
    suggestedText: string;
  };
  [MessageType.DROPPED_FILE_RESOLVED]: FileLink.DroppedFileResolvedPayload;
  [MessageType.PASTED_PATHS_RESOLVED]: FileLink.PastedPathsResolvedPayload;
  /** Reply to GET_ICON_PICKER_STATE and RECORD_ICON_PICK. */
  [MessageType.ICON_PICKER_STATE]: IconPickerState;
  [MessageType.INSERT_FILE_LINK]: FileLink.InsertFileLinkPayload;
  [MessageType.FILES_SAVED]: {
    requestId: string;
    savedFiles: Array<{ name: string; relativePath: string }>;
  };
  [MessageType.FILE_SAVE_ERROR]: { requestId: string; error: string };
  [MessageType.FILE_URL_READY]: {
    url?: string;
    error?: string;
    requestId?: string;
  };

  // ── AI ──
  [MessageType.AI_REFINE_RESULT]: {
    success: boolean;
    refinedText?: string;
    error?: string;
    /** Sent to the host agent instead of refined in place (spec 129). */
    handedOff?: boolean;
    /** What to tell the user after a hand-off. */
    notice?: string;
    from: number;
    to: number;
    requestId?: string;
  };
  /** Error path today; explanation/modelName are the legacy non-streaming result. */
  [MessageType.AI_EXPLAIN_RESULT]: {
    success: boolean;
    error?: string;
    explanation?: string;
    /** `explanation` is a hand-off notice, not a model answer (spec 129). */
    handedOff?: boolean;
    modelName?: string;
  };
  [MessageType.AI_EXPLAIN_CHUNK]: { text: string; fullText: string };
  [MessageType.AI_EXPLAIN_DONE]: { fullText: string; modelName: string };
  [MessageType.AI_PROMPTS]: { prompts: unknown[] };

  // ── Quick Prompts ──
  [MessageType.QUICK_PROMPTS_DATA]: { prompts: unknown[] };
  [MessageType.QUICK_PROMPTS_SAVED]: Record<never, never>;
  [MessageType.QUICK_PROMPTS_RESULT]: {
    action: QuickPromptsAction;
    ok: boolean;
    error?: string;
    /** Import only: how many prompts were new and how many replaced one. */
    added?: number;
    overwritten?: number;
  };
  [MessageType.QUICK_PROMPTS_EXPORT_RESULT]: {
    ok: boolean;
    path?: string | null;
    error?: string;
  };

  // ── Image AI ──
  [MessageType.IMAGE_ASK_RESULT]: {
    success: boolean;
    action: string;
    response?: string;
    modelName?: string;
    error?: string;
  };

  // ── Import / AI table naming ──
  /** Host returns one name per snippet (null = use fallback label). */
  [MessageType.TABLE_NAMES_RESULT]: { names: Array<string | null> };

  // ── Front Matter ──
  [MessageType.FRONTMATTER_ERROR]: { error: string };
  [MessageType.FRONTMATTER_SAVE_OVERRIDE]: {
    override: "save-anyway" | "return-to-fix";
  };

  // ── Wikilink & tag navigation ──
  [MessageType.NOTE_INDEX]: {
    notes: WikilinkNote[];
    /** The receiving document's vault-relative path — breaks ties between
     *  same-named notes the way navigation does (nearest wins). */
    documentPath?: string;
  };
  [MessageType.AUDIT_CHECK_FILE_RESULT]: AuditCheckFileResultPayload;
  [MessageType.AUDIT_PICK_FILE_RESULT]: AuditPickFileResultPayload;
  [MessageType.LINK_PREVIEW]: LinkPreview.LinkPreviewPayload;
  [MessageType.TAG_PREVIEW]: {
    tag: string;
    docs: Array<{ fsPath: string; title: string; identifier: string }>;
  };
  [MessageType.MARKDOWN_LINK_TITLE]: LinkPreview.MarkdownLinkTitlePayload;
  [MessageType.WIKILINK_TITLE]: LinkPreview.WikilinkTitlePayload;

  // ── Auto-Update ──
  [MessageType.UPDATE_STATE_CHANGED]: { state: unknown };

  // ── AI Agents ──

  // ── Panels (spec 125, WP-C2) ──
  [MessageType.DRAWING_DOCUMENT_UPDATE]: { snapshot: string };

  // ── Link health (spec 125, ADR 0017) ──
  [MessageType.LINK_HEALTH_DOCUMENT_REPORT]: LinkHealthDocumentReportPayload;
};

/**
 * Discriminated union of all typed webview→host messages.
 * Untyped messages fall back to the generic `{ type: string } & Record<string, unknown>`.
 */
export type WebviewToHostMessage = {
  [K in keyof WebviewToHostPayloadMap]: {
    type: K;
  } & WebviewToHostPayloadMap[K];
}[keyof WebviewToHostPayloadMap];

/**
 * Discriminated union of all typed host→webview messages.
 */
export type HostToWebviewMessage = {
  [K in keyof HostToWebviewPayloadMap]: {
    type: K;
  } & HostToWebviewPayloadMap[K];
}[keyof HostToWebviewPayloadMap];

/**
 * Post a typed message from the webview to the extension host.
 * Callers must supply the correct payload shape for the given type.
 *
 * Usage (webview context only):
 *   postTypedMessage(MessageType.EDIT, { content: markdown });
 */
export function postTypedMessage<T extends keyof WebviewToHostPayloadMap>(
  type: T,
  payload: WebviewToHostPayloadMap[T],
): void {
  const api = (
    window as unknown as {
      vscode?: { postMessage(msg: Record<string, unknown>): void };
    }
  ).vscode;
  api?.postMessage({ type, ...(payload as Record<string, unknown>) });
}

// ── Graph View contract (host <-> webview) ───────────────────────────────────
// Re-exported from src/shared/payloads/graphPayloads.ts for backward compat.

export type {
  GraphRefreshReason,
  GraphContractNode,
  GraphMissingOccurrence,
  GraphContractEdge,
  GraphContractPayload,
  GraphHostToWebviewMessage,
  GraphWebviewToHostMessage,
  GraphColorBy,
  GraphLabelMode,
  GraphCreateNotePayload,
  GraphGroupMatchProperty,
  GraphGroupSetting,
  GraphViewSettings,
} from "./payloads/graphPayloads";
