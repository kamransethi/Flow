// Global type definitions for VS Code Webview API and all window globals.
// This is a pure ambient declarations file — no imports/exports.
// Third-party module declarations live in vendor.d.ts.

/**
 * Standard VS Code Webview API interface.
 */
interface WebviewApi<StateType> {
  postMessage(message: unknown): void;
  getState(): StateType | undefined;
  setState(newState: StateType): void;
}

/**
 * Global function available in VS Code webviews to acquire the API instance.
 * Warning: this function can only be called once per webview!
 */
declare function acquireVsCodeApi<StateType = unknown>(): WebviewApi<StateType>;

/**
 * All globals set on `window` by the webview runtime.
 *
 * Declared here so TypeScript can type-check access without `(window as any)` casts.
 *
 * Set-by column:
 *   editor      = editor.ts (webview boot)
 *   host        = MarkdownEditorProvider.ts injected script
 *   toolbar     = toolbar/ (React toolbar)
 *   features    = individual feature modules
 */
interface Window {
  // --- VS Code bridge ---
  /** VS Code Webview API. Set by editor.ts via acquireVsCodeApi(). */
  vscode?: WebviewApi<unknown>;

  // --- Editor commands (set by editor.ts) ---
  /** Save the document to disk. */
  saveDocument?: () => void;
  /** Open the frontmatter editor dialog. */
  openFrontmatterEditor?: () => void;
  /** Toggle visibility of the frontmatter block in the editor. */
  toggleFrontmatterBlock?: () => void;

  // --- About modal (set by createFormattingToolbar) ---
  /** Opens the About this editor modal. */
  showAboutModal?: () => void;

  // --- Theme (injected by MarkdownEditorProvider host script) ---
  /** Apply a light/dark theme override to the webview. */
  /** The current theme override value, or undefined if following VS Code theme. */
  /** Base64 data URI for the emoji spritesheet, inlined by the host to avoid a webview resource fetch. */
  flowEmojiDataUri?: string;
  /**
   * Webview URI of IronCalc's wasm binary (dist/ironcalc_bg.wasm), injected by
   * the host. A webview cannot read files, so the spreadsheet engine can only
   * be fetched from a URI the host resolves for it.
   */
  FLOW_WASM_URI?: string;
  /**
   * Webview URI of the generated icon asset directory (dist/icons), injected
   * by the host. Holds index.json plus one glyph file per SVG icon set.
   */
  flowIconAssetsBaseUri?: string;

  // --- Internal state bridges (set by feature modules) ---
  /** Whether the document has unsaved changes. Set by editor.ts. */
  __docDirty?: boolean;

  // --- Accepted window-global exceptions (spec 105 US4) ---
  // These remain window globals rather than EditorState fields because
  // they're used as a lightweight pub-sub/callback bridge between modules
  // that don't otherwise import each other (messageHandler.ts's single
  // postMessage listener fanning out to per-feature handlers, or a TipTap
  // extension/context-menu module with no EditorState reference) — see
  // `window-global-allowlist` in harness/checks/lint-architecture.js, which fails
  // the build if a *new* global is added without a matching allowlist entry
  // and justification here.
  /** Pending image replace target element. Set by imageContextMenu, read by customImage's replace flow. */
  _pendingImageReplaceTarget?: HTMLImageElement;
  /** Map of image metadata request callbacks keyed by requestId. Bridges metadata.ts's async request to messageHandler.ts's response. Callback shape varies by caller (see metadata.ts), hence `unknown` here with a caller-side cast. */
  _metadataCallbacks?: Map<string, (metadata: unknown) => void>;
  /** Map of workspace-check callbacks keyed by requestId. Bridges customImageMessagePlugin.ts's async request to messageHandler.ts's response. */
  _workspaceCheckCallbacks?: Map<string, (result: unknown) => void>;
  /** Map of image cache-bust timestamps (epoch ms) keyed by path. Set externally (e.g. by a future cache-invalidation feature); read by customImage.ts. */
  _imageCacheBust?: Map<string, number>;
  /** Absolute filesystem path of the document currently open in this webview tab. Set by messageHandler.ts on INIT/UPDATE, read by editor.ts/LinkedContentNode.ts for linked-content resolution. */
  __editorDocumentFsPath?: string;

  // --- Feature callbacks (set by feature modules) ---
  /** Callback invoked when AI prompts load from the host. */
  handleAiPromptsResult?: (prompts: unknown[]) => void;
  /** Returns image references in the document for rename operations. */
  getImageReferences?: (oldPath: string) => Promise<unknown>;
  /** Checks whether an image rename would cause conflicts. */
  checkImageRename?: (oldPath: string, newPath: string) => Promise<unknown>;
  /** Resolves a workspace-relative image path to a webview URI. */
  resolveImagePath?: (path: string) => Promise<string>;
  /** Shows the image hover overlay for a given image element. */
  showImageHoverOverlay?: (img: HTMLImageElement) => void;
  /** Attaches resize handles to an image element in the editor. */
  setupImageResize?: (
    img: HTMLImageElement,
    editorInstance?: unknown,
    vscodeApi?: unknown,
  ) => void;
}
