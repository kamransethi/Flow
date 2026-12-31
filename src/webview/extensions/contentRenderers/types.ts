// src/webview/extensions/contentRenderers/types.ts
import type { MessageTypeValue } from "../../../shared/messageTypes";
import type { DiagramFenceOrigin } from "../../../shared/diagramFenceOrigin";
import type { ExtensionEventMap } from "../../core/extensionEventBus";
import type { ExternalDraftPayload } from "../../core/pendingExternalWrites";
import type { EmbedCardAction } from "../../core/uiDomEmbedCard";

export interface ExternalRenderContext {
  draftId: string;
  revision?: string;
  /** 1-based position of this linked block among the note's linked blocks. */
  diagramIndex?: number;
  /**
   * Opens this block's editor through the container (which owns the request
   * id the *_SAVED reply is matched against). The container
   * (LinkedContentNode.ts) always passes it; without it the card's Open
   * editor falls back to the container's double-click entry point.
   */
  openEditor?: () => void;
  /**
   * The container's own entries for the card's ⋯ menu (storage mode,
   * rename, save the linked file), listed after the renderer's.
   */
  moreActions?: () => readonly EmbedCardAction[];
  /** File name stem for Export ▾ "Save as…", e.g. "notes-drawing-1". */
  exportName?: string;
}

/**
 * Declares an optional derived-preview-asset generation round trip (e.g.
 * BPMN's cached SVG, Excalidraw's __svgPreview) so the shared container
 * (LinkedContentNode.ts) can request/apply it without knowing which
 * renderer needs one — see ContentRenderer.derivedPreview.
 */
export interface DerivedPreviewSpec {
  /** Host->webview message signaling the asset is ready. */
  generatedMessageType: MessageTypeValue;
  /** Webview->host event requesting generation. */
  requestEvent: keyof ExtensionEventMap;
  /** Build that event's payload from the current content + a fresh request id. */
  buildRequest(content: string, requestId: string): Record<string, unknown>;
  /** True if `content` already embeds a fresh-enough asset (skip re-request). */
  hasEmbeddedAsset(content: string): boolean;
  /** Pull the generated asset out of the *_GENERATED message, or null. */
  extractAsset(msg: Record<string, unknown>): string | null;
  /** Merge the asset back into content. */
  applyAsset(content: string, asset: string): string;
}

export interface ContentRenderer {
  /** Matches the fenced block lang tag. e.g. "bpmn" */
  format: string;
  /** File extension with dot. e.g. ".bpmn" */
  fileExtension: string;
  /** Extra file extensions for linked files, e.g. ".gv" for Graphviz DOT. */
  fileExtensions?: readonly string[];
  /** Parse raw fenced block text into an opaque content object */
  parseContent(raw: string): unknown;
  /**
   * Render the block's inline body. `filePath` (relative to the document) is
   * passed for external-mode content — the spreadsheet renderer needs it to
   * write edits made in its live IronCalc grid back to the right sidecar.
   */
  renderPreview(
    content: unknown,
    filePath?: string | null,
    externalContext?: ExternalRenderContext,
  ): HTMLElement;
  /**
   * Releases resources owned by a previous preview before its DOM is
   * replaced. Most previews are static and need nothing; spreadsheet owns a
   * wasm model and a timer, so it supplies this hook.
   */
  disposePreview?(element: HTMLElement): void;
  /**
   * Post the OPEN_*_EDITOR message to the extension host.
   * `filePath` (relative to the document) is passed for external-mode
   * content so a renderer can branch on the linked file's extension — e.g.
   * the spreadsheet renderer uses it to route .xlsx files to the host's
   * xlsxHost.ts loader instead of the generic CSV text it was given.
   */
  openEditor(
    content: unknown,
    requestId: string,
    filePath?: string | null,
    origin?: DiagramFenceOrigin,
  ): void;
  /** The host→webview message type signaling a successful save */
  onSaved: MessageTypeValue;
  /** Extract the updated content from a *_SAVED message payload */
  extractSavedContent(msg: Record<string, unknown>): string;
  /** Serialize content back to the fenced block string */
  serializeContent(data: unknown): string;
  /** Default filename when converting inline → external. e.g. "design-doc-process-1.bpmn" */
  defaultFilename(docName: string, index: number): string;
  /** Empty/stub content for a new block */
  stub: string;
  /**
   * When true, this format has no inline mode — always external, and the
   * shared container hides the Inline/File toggle. Default: false.
   */
  requiresExternal?: boolean;
  /**
   * True when another TipTap node owns this format's fenced block (the `ofk`
   * node owns ```ofk), so LinkedContentNode.parseMarkdown skips it. The
   * renderer still serves external `.ofk` file links. Default: false.
   */
  fenceOwnedElsewhere?: boolean;
  /**
   * True for linked-file previews only (document viewers): there is no inline
   * fence language, so a ```html / ```pdf code block stays an ordinary code
   * block and LinkedContentNode.parseMarkdown never claims it. Default: false.
   */
  previewOnly?: boolean;
  /**
   * How the linked file's external-link markdown is serialized. "text"
   * (default) uses the `[name](path)` link form. "table" uses a YAML
   * fence (`path`/`name`) instead — currently only spreadsheet. Both
   * render the same static, read-only preview via renderPreview().
   */
  contentType?: "text" | "table";
  /**
   * Display label shown in the block header (e.g. "BPMN Process"). Default
   * (when omitted): `format`, capitalized.
   */
  label?: string;
  /**
   * CSS selector (checked via `target.closest(selector)`) for DOM this
   * renderer owns and wants ProseMirror to leave alone — e.g. an embedded
   * live widget's clicks, keys, and selection. Default: no live region.
   */
  liveRegionSelector?: string;
  /**
   * Build the payload to stage in the external draft registry from
   * freshly edited content. Default (when omitted): text, via
   * `serializeContent(parseContent(content))`. A renderer whose saved
   * content is already an opaque non-text payload (e.g. spreadsheet's
   * base64 IronCalc bytes for .xlsx) overrides this instead of the shared
   * container knowing its format name.
   */
  buildDraftPayload?(content: string, filePath: string): ExternalDraftPayload;
  /**
   * Declares an optional derived-preview-asset generation round trip (see
   * DerivedPreviewSpec). Omit when this renderer has no derived preview.
   */
  derivedPreview?: DerivedPreviewSpec;
}
