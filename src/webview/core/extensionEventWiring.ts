/**
 * Declarative map from ExtensionEventMap keys to MessageType.
 *
 * Only pass-through events live here — events whose payload goes directly as
 * the message body with no transformation. Events that modify their payload
 * (e.g. coercing null fields) stay as explicit handlers in extensionBridge.ts.
 *
 * Adding a new pass-through event now requires editing this one file instead
 * of three.
 */
import { MessageType } from "../../shared/messageTypes";
import type { ExtensionEventMap } from "./extensionEventBus";
import type { WebviewToHostPayloadMap } from "../../shared/messageTypes";

/** Map of event name → MessageType for events whose payloads pass through unmodified. */
export const EVENT_WIRING: Partial<
  Record<keyof ExtensionEventMap, keyof WebviewToHostPayloadMap>
> = {
  // ── LinkedContent file operations ────────────────────────────────────────
  "linkedContent:openFile": MessageType.OPEN_FILE_LINK,
  "linkedContent:readFile": MessageType.READ_LINKED_FILE,
  "linkedContent:writeFile": MessageType.WRITE_LINKED_FILE,
  "linkedContent:writeXlsx": MessageType.WRITE_XLSX_LINKED_FILE,
  "linkedContent:createFile": MessageType.CREATE_LINKED_FILE,
  "linkedContent:checkRefs": MessageType.CHECK_FILE_REFERENCES,
  "linkedContent:generateBpmnPreview": MessageType.MODELER_PREVIEW_REQUEST,
  "linkedContent:generateDmnPreview": MessageType.MODELER_PREVIEW_REQUEST,
  "linkedContent:generateExcalidrawPreview":
    MessageType.GENERATE_EXCALIDRAW_PREVIEW,

  // ── Diagram editor open requests ─────────────────────────────────────────
  "diagram:open-bpmn": MessageType.MODELER_OPEN,
  "diagram:open-dmn": MessageType.MODELER_OPEN,
  "diagram:open-form": MessageType.MODELER_OPEN,
  "diagram:open-excalidraw": MessageType.OPEN_EXCALIDRAW_EDITOR,
  "diagram:open-spreadsheet": MessageType.OPEN_SPREADSHEET_EDITOR,
  "diagram:open-viewer": MessageType.OPEN_DIAGRAM_VIEWER,

  // ── AI Explain ───────────────────────────────────────────────────────────
  "ai:explain": MessageType.AI_EXPLAIN,
  "ai:explain-stop": MessageType.AI_EXPLAIN_STOP,
  "ai:explain-followup": MessageType.AI_EXPLAIN_FOLLOWUP,

  // ── Mermaid source editor ────────────────────────────────────────────────
  "mermaid:edit-source": MessageType.EDIT_MERMAID_SOURCE,
  "ofk:edit-source": MessageType.EDIT_OFK_SOURCE,
  "ofk:edit-on-canvas": MessageType.OFK_EDIT_ON_CANVAS,
  "ofk:create-canvas": MessageType.CREATE_OPENFLOW_CANVAS,

  // ── Image / DrawIO ───────────────────────────────────────────────────────
  "image:open-drawio": MessageType.OPEN_DRAWIO_FILE,
  "image:open-system-viewer": MessageType.OPEN_SYSTEM_IMAGE_VIEWER,
  "image:resolve-uri": MessageType.RESOLVE_IMAGE_URI,
  "image:get-references": MessageType.GET_IMAGE_REFERENCES,
  "image:check-rename": MessageType.CHECK_IMAGE_RENAME,

  // ── External links ────────────────────────────────────────────────────────
  "link:open-external": MessageType.OPEN_EXTERNAL_LINK,

  // ── Wikilink navigation and preview ─────────────────────────────────────
  "wikilink:open": MessageType.OPEN_WIKILINK,
  "wikilink:preview": MessageType.GET_WIKILINK_PREVIEW,
  "wikilink:getTitle": MessageType.GET_WIKILINK_TITLE,
  "wikilink:create": MessageType.CREATE_WIKILINK,

  // ── Markdown file-link title resolution + hover preview ──────────────────
  "markdownFileLink:getTitle": MessageType.GET_MARKDOWN_LINK_TITLE,
  "markdownFileLink:preview": MessageType.GET_MARKDOWN_LINK_PREVIEW,
};
