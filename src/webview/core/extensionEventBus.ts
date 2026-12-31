/**
 * Typed event bus for every intra-webview event: TipTap extensions and UI
 * signal intent without knowing about VS Code IPC or each other; feature
 * modules subscribe and call postTypedMessage. Events with no payload are
 * typed `void`. Add new events here — `lint:arch` bans `new CustomEvent("…")`
 * literals elsewhere in the webview (graph-panel components excepted).
 */

import type { Editor } from "@tiptap/core";
import type { SettingsTarget } from "../../shared/settingsPages";
import type { DiagramViewerKind } from "../../shared/payloads/diagramViewerPayloads";
import type { DiagramFormatId } from "../../shared/diagramRegistry.generated";
import type { DiagramFenceOrigin } from "../../shared/diagramFenceOrigin";

/** `detail` of a `flowPropertyChange` event (properties pane/meta chips). */
export interface FrontmatterPropertyChange {
  key: string;
  value?: unknown;
  /** Delete `key` from the YAML instead of setting it. */
  remove?: boolean;
}

export type ExtensionEventMap = {
  "linkedContent:open": { nodeId: string; filePath: string; format?: string };
  /** Open a linked file in its Flow file editor rather than the block panel. */
  "linkedContent:openFile": { path: string };
  "linkedContent:create": { placeholder: string };
  "linkedContent:download": { src: string; filename: string };
  "linkedContent:delete": { nodeId: string };
  "linkedContent:readFile": { filePath: string; requestId: string };
  "linkedContent:writeFile": {
    filePath: string;
    content: string;
    requestId?: string;
    expectedRevision?: string;
    overwrite?: boolean;
  };
  /** Persists a live spreadsheet block's edits to its .xlsx sidecar. */
  "linkedContent:writeXlsx": {
    filePath: string;
    icBase64: string;
    requestId?: string;
    expectedRevision?: string;
    overwrite?: boolean;
  };
  "linkedContent:createFile": {
    docPath: string;
    filename: string;
    content: string;
    format: string;
    requestId: string;
  };
  "linkedContent:renameFile": {
    oldPath: string | null;
    newPath: string;
    docPath: string;
  };
  "linkedContent:checkRefs": { filePath: string };
  "linkedContent:generateBpmnPreview": {
    format: DiagramFormatId;
    content: string;
    requestId: string;
  };
  "linkedContent:generateDmnPreview": {
    format: DiagramFormatId;
    content: string;
    requestId: string;
  };
  "linkedContent:generateExcalidrawPreview": {
    json: string;
    requestId: string;
  };
  "diagram:open-bpmn": {
    format: DiagramFormatId;
    requestId: string;
    content: string;
    origin?: DiagramFenceOrigin;
  };
  "diagram:open-dmn": {
    format: DiagramFormatId;
    requestId: string;
    content: string;
    origin?: DiagramFenceOrigin;
  };
  "diagram:open-form": {
    format: DiagramFormatId;
    requestId: string;
    content: string;
    origin?: DiagramFenceOrigin;
  };
  "diagram:open-excalidraw": {
    requestId: string;
    snapshot: string;
    mermaidSource?: string;
    origin?: DiagramFenceOrigin;
  };
  "diagram:open-spreadsheet": {
    requestId: string;
    csv: string;
    meta: Record<string, unknown> | null;
    format?: "csv" | "xlsx";
    filePath?: string | null;
  };
  /**
   * A diagram insert command asks the card at `pos` to open its inline
   * source editor focused with the template selected (spec 252).
   */
  "diagram:edit-inline": { editor: Editor; pos: number };
  "mermaid:edit-source": { code: string };
  "ofk:edit-source": { code: string };
  "ofk:edit-on-canvas": { code: string };
  /** The `ofk.canvas` slash command asks the host to create a canvas file. */
  "ofk:create-canvas": { documentPath: string; requestId: string };
  "diagram:open-viewer": {
    kind: DiagramViewerKind;
    index: number;
    svg: string;
    source?: string;
    filePath?: string;
    editorLabel?: string;
  };
  /** An ofk card asks to become a drawing; `getPos` is the NodeView's. */
  "ofk:convert-to-drawing": {
    editor: Editor;
    getPos: () => number | undefined;
    source: string;
    view: string | null;
  };
  /** A mermaid card asks to become an ofk block. */
  "mermaid:convert-to-ofk": {
    editor: Editor;
    getPos: () => number | undefined;
    source: string;
  };
  "image:open-drawio": { path: string };
  "image:open-system-viewer": { path: string };
  "image:resolve-uri": { requestId: string; relativePath: string };
  "image:get-references": { requestId: string; imagePath: string };
  "image:check-rename": { requestId: string; oldPath: string; newName: string };
  "ai:explain": { documentText: string; promptName?: string };
  "ai:explain-stop": Record<never, never>;
  "ai:explain-followup": { query: string; history: unknown[] };
  "link:open-external": { url: string };
  "command:execute": { command: string; args?: unknown };
  "wikilink:open": { identifier: string; openToSide?: boolean };
  "wikilink:preview": { identifier: string; embed?: boolean };
  "wikilink:getTitle": { identifier: string };
  "wikilink:create": { identifier: string };
  "markdownFileLink:getTitle": { path: string };
  "markdownFileLink:preview": { path: string };
  flowPropertyChange: FrontmatterPropertyChange;
  documentDirtyChange: { dirty?: boolean; externalDirty?: boolean };
  editorFocusChange: { focused: boolean };
  "toolbar:close-all": void;
  exportDocument: { format: "pdf" | "docx" };
  updateSetting: { key: string; value: unknown };
  copyAsMarkdown: void;
  aiPromptsLoaded: void;
  exportTableCsv: void;
  "spellcheck:results": void;
  openExtensionSettings: void;
  /** Open Settings on a page and, optionally, scroll to one setting. */
  openSettingsAt: SettingsTarget;
  toggleTocPane: void;
  togglePresentationMode: void;
  toggleFocusMode: void;
  togglePageView: void;
  frontmatterChanged: { yaml: string | null };
  presentationModeChanged: { active: boolean };
  auxToolbarShowAbout: void;
};

export function emitExtensionEvent<K extends keyof ExtensionEventMap>(
  type: K,
  ...[detail]: ExtensionEventMap[K] extends void ? [] : [ExtensionEventMap[K]]
): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(type, { detail, bubbles: false }));
}

export function onExtensionEvent<K extends keyof ExtensionEventMap>(
  type: K,
  handler: (detail: ExtensionEventMap[K]) => void,
): () => void {
  const listener = (e: Event) =>
    handler((e as CustomEvent<ExtensionEventMap[K]>).detail);
  window.addEventListener(type, listener);
  return () => window.removeEventListener(type, listener);
}
