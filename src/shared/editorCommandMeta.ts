/**
 * Serialisable metadata for every editor command (ADR 0013).
 *
 * This table is the single source of each command's label, icon, shortcut,
 * group, keywords and the surfaces that show it. It holds no functions, so the
 * webview registry merges it with `run`/`isEnabled`/`isActive`, and the host
 * can generate Command Palette contributions from the same data.
 * Labels: sentence case, verb-first. Icons: codicon or `webview/icons/gapIcons.ts`
 * names. Array order breaks ties in listings. OpenFlowKit: `ofkCommandMeta.ts`.
 */
import { OFK_COMMAND_META } from "./ofkCommandMeta";
import { REVIEW_COMMENT_COMMAND_META } from "./reviewCommentCommandMeta";
import { PRODUCT } from "./productIdentity";
import { PAGE_VIEW_COMMAND_META } from "./pageViewCommandMeta";
export type EditorCommandGroup =
  // Block menu groups, in the order the catalogue shows them.
  | "text"
  | "lists"
  | "media"
  | "diagrams"
  | "data"
  | "references"
  | "integrations"
  | "advanced"
  // Groups for the other surfaces.
  | "turnInto"
  | "format"
  | "table"
  | "image"
  | "block"
  | "ai"
  | "export"
  | "history"
  | "file"
  | "view"
  | "app";
export type EditorCommandSurface =
  | "toolbar"
  | "selection"
  | "blockMenu"
  | "slash"
  | "blockHandle"
  | "context"
  | "palette"
  /** The toolbar's ⋯ app menu. */
  | "more";
/** A provider the command needs; surfaces hide it while that provider is Disabled. */
export type EditorCommandRequirement = "aiText" | "aiVision";
/** Kind of selection a command applies to. Omitted means any. */
export type EditorCommandContext = "text" | "table" | "image" | "any";
export interface EditorShortcut {
  /** Cmd on macOS, Ctrl elsewhere. */
  mod?: boolean;
  shift?: boolean;
  alt?: boolean;
  key: string;
}
export type ShortcutPlatform = "mac" | "win" | "linux";
export interface EditorCommandMeta {
  id: string;
  label: string;
  description?: string;
  group: EditorCommandGroup;
  keywords: readonly string[];
  icon: string;
  shortcut?: EditorShortcut;
  surfaces: readonly EditorCommandSurface[];
  contexts?: readonly EditorCommandContext[];
  /** Destructive: surfaces render it in the danger style, last. */
  danger?: boolean;
  /** Hidden on every surface while this provider is Disabled (ADR 0016). */
  requires?: EditorCommandRequirement;
  /** Shown in the tooltip or menu hint while the command is disabled. */
  disabledReason?: string;
  /** Slash trigger: omitted/"consume" = dispatcher deletes; "self" = command deletes args.range after validating. */
  slashRange?: "consume" | "self";
}

export const COMMAND_GROUP_ORDER: readonly EditorCommandGroup[] = [
  "text",
  "lists",
  "media",
  "diagrams",
  "data",
  "references",
  "integrations",
  "advanced",
  "turnInto",
  "format",
  "table",
  "image",
  "block",
  "ai",
  "export",
  "history",
  "file",
  "view",
  "app",
];

export const COMMAND_GROUP_LABELS: Readonly<
  Record<EditorCommandGroup, string>
> = {
  text: "Text",
  lists: "Lists",
  media: "Media",
  diagrams: "Diagrams",
  data: "Data",
  references: "References",
  integrations: "Integrations",
  advanced: "Advanced",
  turnInto: "Turn into",
  format: "Format",
  table: "Table",
  image: "Image",
  block: "Block",
  ai: "Ask AI",
  export: "Export",
  history: "History",
  file: "File",
  view: "View",
  app: "App",
};

// Insert/turn-into items shown in the searchable block menu.
const CATALOG = ["blockMenu", "slash", "palette"] as const;
// Turn-into items: toolbar paragraph menu, selection bar and block handle.
const TURN_INTO = ["toolbar", "selection", "blockHandle"] as const;
const TEXT = ["text"] as const;
const TABLE = ["table"] as const;
const TABLE_SURFACES = ["toolbar", "selection", "context"] as const;
const IN_TABLE = "Click inside a table first";

const mod = (key: string): EditorShortcut => ({ mod: true, key });
const modAlt = (key: string): EditorShortcut => ({
  mod: true,
  alt: true,
  key,
});
const modShift = (key: string): EditorShortcut => ({
  mod: true,
  shift: true,
  key,
});
const modShiftAlt = (key: string): EditorShortcut => ({
  mod: true,
  shift: true,
  alt: true,
  key,
});

export const EDITOR_COMMAND_META = [
  // ── Text ────────────────────────────────────────────────────────────────
  {
    id: "paragraph.set",
    label: "Paragraph",
    description: "Plain text",
    group: "text",
    keywords: ["text", "plain", "body", "normal"],
    icon: "plain-text",
    surfaces: [...CATALOG, ...TURN_INTO],
    contexts: TEXT,
  },
  {
    id: "heading.set1",
    label: "Heading 1",
    description: "Large section heading",
    group: "text",
    keywords: ["h1", "title", "header", "heading"],
    icon: "heading",
    shortcut: modAlt("1"),
    surfaces: CATALOG,
  },
  {
    id: "heading.set2",
    label: "Heading 2",
    description: "Medium section heading",
    group: "text",
    keywords: ["h2", "subtitle", "header", "heading"],
    icon: "heading",
    shortcut: modAlt("2"),
    surfaces: CATALOG,
  },
  {
    id: "heading.set3",
    label: "Heading 3",
    description: "Small section heading",
    group: "text",
    keywords: ["h3", "subheading", "header", "heading"],
    icon: "heading",
    shortcut: modAlt("3"),
    surfaces: CATALOG,
  },
  {
    id: "blockquote.set",
    label: "Quote",
    description: "Quote block",
    group: "text",
    keywords: ["blockquote", "citation", "cite", "quotation"],
    icon: "quote",
    surfaces: CATALOG,
  },
  {
    id: "callout.note",
    label: "Note callout",
    description: "GitHub note callout",
    group: "text",
    keywords: ["alert", "admonition", "info", "note", "callout"],
    icon: "info",
    surfaces: CATALOG,
  },
  {
    id: "callout.warning",
    label: "Warning callout",
    description: "GitHub warning callout",
    group: "text",
    keywords: ["alert", "admonition", "warn", "warning", "callout"],
    icon: "warning",
    surfaces: CATALOG,
  },
  {
    id: "callout.tip",
    label: "Tip callout",
    description: "GitHub tip callout",
    group: "text",
    keywords: ["alert", "admonition", "hint", "tip", "callout"],
    icon: "lightbulb",
    surfaces: CATALOG,
  },
  {
    id: "callout.important",
    label: "Important callout",
    description: "GitHub important callout",
    group: "text",
    keywords: ["alert", "admonition", "important", "callout"],
    icon: "megaphone",
    surfaces: CATALOG,
  },
  {
    id: "callout.caution",
    label: "Caution callout",
    description: "GitHub caution callout",
    group: "text",
    keywords: ["alert", "admonition", "danger", "caution", "callout"],
    icon: "flame",
    surfaces: CATALOG,
  },
  {
    id: "codeBlock.insertPlain",
    label: "Code block",
    description: "Fenced code block",
    group: "text",
    keywords: ["code", "fence", "snippet", "pre"],
    icon: "file-code",
    shortcut: modAlt("C"),
    surfaces: CATALOG,
  },
  {
    id: "horizontalRule.insert",
    label: "Divider",
    description: "Horizontal rule",
    group: "text",
    keywords: ["hr", "horizontal rule", "line", "separator"],
    icon: "horizontal-rule",
    surfaces: CATALOG,
  },
  // ── Lists ───────────────────────────────────────────────────────────────
  {
    id: "list.bullet",
    label: "Bullet list",
    description: "Unordered list",
    group: "lists",
    keywords: ["unordered", "ul", "bullets", "list"],
    icon: "list-unordered",
    shortcut: modShift("8"),
    surfaces: [...CATALOG, ...TURN_INTO],
    contexts: TEXT,
  },
  {
    id: "list.ordered",
    label: "Numbered list",
    description: "Ordered list",
    group: "lists",
    keywords: ["ordered", "ol", "numbers", "list"],
    icon: "list-ordered",
    shortcut: modShift("7"),
    surfaces: [...CATALOG, ...TURN_INTO],
    contexts: TEXT,
  },
  {
    id: "list.task",
    label: "Task list",
    description: "Checkbox list",
    group: "lists",
    keywords: ["todo", "checkbox", "checklist", "tasks", "list"],
    icon: "tasklist",
    shortcut: modShift("9"),
    surfaces: [...CATALOG, ...TURN_INTO],
    contexts: TEXT,
  },
  // ── Media ───────────────────────────────────────────────────────────────
  {
    id: "image.workspaceSearch",
    label: "Insert image",
    description: "Search and insert a workspace image",
    group: "media",
    keywords: ["picture", "photo", "img", "image"],
    icon: "file-media",
    surfaces: CATALOG,
    slashRange: "self",
  },
  {
    id: "image.hostPicker",
    label: "Insert image",
    description: "Choose an image file",
    group: "media",
    keywords: ["picture", "photo", "img", "image", "upload"],
    icon: "file-media",
    surfaces: ["toolbar"],
  },
  {
    id: "file.link",
    label: "Insert file link",
    description: "Search and insert a workspace file link",
    group: "media",
    keywords: ["file", "attachment", "document", "link"],
    icon: "file",
    surfaces: CATALOG,
    slashRange: "self",
  },
  {
    id: "emoji.insert",
    label: "Insert emoji",
    description: "Pick an emoji",
    group: "media",
    keywords: ["smiley", "emoticon", "reaction"],
    icon: "emoji",
    surfaces: ["context", ...CATALOG],
  },
  // ── Diagrams ────────────────────────────────────────────────────────────
  {
    id: "mermaid.flowchart",
    label: "Insert Mermaid diagram",
    description: "Flowchart or diagram",
    group: "diagrams",
    keywords: ["flowchart", "graph", "sequence", "chart", "diagram"],
    icon: "type-hierarchy",
    surfaces: CATALOG,
  },
  {
    id: "drawing.insert",
    label: "Insert drawing",
    description: "Freeform drawing canvas",
    group: "diagrams",
    keywords: ["excalidraw", "sketch", "whiteboard", "draw"],
    icon: "pencil",
    surfaces: CATALOG,
  },
  {
    id: "bpmn.insert",
    label: "Insert BPMN diagram",
    description: "Business process diagram",
    group: "diagrams",
    keywords: ["process", "workflow", "business", "bpmn"],
    icon: "server-process",
    surfaces: CATALOG,
  },
  {
    id: "dmn.insert",
    label: "Insert DMN decision",
    description: "Decision requirements diagram",
    group: "diagrams",
    keywords: ["decision", "decision table", "rules", "dmn"],
    icon: "graph-left",
    surfaces: CATALOG,
  },
  {
    id: "form.insert",
    label: "Insert form",
    description: "Form designer schema",
    group: "diagrams",
    keywords: ["form", "fields", "input", "schema"],
    icon: "symbol-structure",
    surfaces: CATALOG,
  },
  // ── Data ────────────────────────────────────────────────────────────────
  {
    id: "table.insertDefault",
    label: "Insert table",
    description: "3×3 table",
    group: "data",
    keywords: ["grid", "rows", "columns", "table"],
    icon: "table",
    surfaces: CATALOG,
  },
  {
    id: "table.openDialog",
    label: "Insert table",
    description: "Pick rows and columns on a grid",
    group: "data",
    keywords: ["grid", "rows", "columns", "table"],
    icon: "table",
    surfaces: ["toolbar"],
  },
  {
    id: "row.insertAbove",
    label: "Insert row above",
    group: "table",
    keywords: ["add", "row", "above", "before"],
    icon: "table-row-insert-above",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: IN_TABLE,
  },
  {
    id: "row.insertBelow",
    label: "Insert row below",
    group: "table",
    keywords: ["add", "row", "below", "after"],
    icon: "table-row-insert-below",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: IN_TABLE,
  },
  {
    id: "row.moveUp",
    label: "Move row up",
    group: "table",
    keywords: ["row", "shift", "reorder", "up"],
    icon: "table-row-move-up",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: "Already the first row",
  },
  {
    id: "row.moveDown",
    label: "Move row down",
    group: "table",
    keywords: ["row", "shift", "reorder", "down"],
    icon: "table-row-move-down",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: "Already the last row",
  },
  {
    id: "row.delete",
    label: "Delete row",
    group: "table",
    keywords: ["remove", "row"],
    icon: "table-row-delete",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    danger: true,
    disabledReason: IN_TABLE,
  },
  {
    id: "column.insertLeft",
    label: "Insert column left",
    group: "table",
    keywords: ["add", "column", "before", "left"],
    icon: "table-column-insert-left",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: IN_TABLE,
  },
  {
    id: "column.insertRight",
    label: "Insert column right",
    group: "table",
    keywords: ["add", "column", "after", "right"],
    icon: "table-column-insert-right",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: IN_TABLE,
  },
  {
    id: "column.moveLeft",
    label: "Move column left",
    group: "table",
    keywords: ["column", "shift", "reorder", "left"],
    icon: "table-column-move-left",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: "Already the first column",
  },
  {
    id: "column.moveRight",
    label: "Move column right",
    group: "table",
    keywords: ["column", "shift", "reorder", "right"],
    icon: "table-column-move-right",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: "Already the last column",
  },
  {
    id: "column.delete",
    label: "Delete column",
    group: "table",
    keywords: ["remove", "column"],
    icon: "table-column-delete",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    danger: true,
    disabledReason: IN_TABLE,
  },
  {
    id: "column.alignLeft",
    label: "Align left",
    group: "table",
    keywords: ["alignment", "column", "text"],
    icon: "text-align-left",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: IN_TABLE,
  },
  {
    id: "column.alignCentre",
    label: "Align centre",
    group: "table",
    keywords: ["alignment", "column", "center", "text"],
    icon: "text-align-centre",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: IN_TABLE,
  },
  {
    id: "column.alignRight",
    label: "Align right",
    group: "table",
    keywords: ["alignment", "column", "text"],
    icon: "text-align-right",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: IN_TABLE,
  },
  {
    id: "table.sortAscending",
    label: "Sort A → Z",
    group: "table",
    keywords: ["order", "ascending", "column"],
    icon: "sort-az",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: IN_TABLE,
  },
  {
    id: "table.sortDescending",
    label: "Sort Z → A",
    group: "table",
    keywords: ["order", "descending", "column"],
    icon: "sort-za",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: IN_TABLE,
  },
  {
    id: "table.headerRow",
    label: "Header row",
    group: "table",
    keywords: ["heading", "first row", "titles"],
    icon: "table-header-row",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: IN_TABLE,
  },
  {
    id: "table.exportCsv",
    label: "Export as CSV…",
    group: "table",
    keywords: ["download", "spreadsheet", "save"],
    icon: "export",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: IN_TABLE,
  },
  {
    id: "table.toPanels",
    label: "Convert to panel",
    group: "table",
    keywords: ["cards", "layout", "columns"],
    icon: "table-to-panels",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: IN_TABLE,
  },
  {
    id: "table.toTable",
    label: "Convert to table",
    group: "table",
    keywords: ["grid", "layout", "panel"],
    icon: "table-from-panels",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    disabledReason: "Click inside a panel first",
  },
  {
    id: "table.clearCells",
    label: "Clear cells",
    group: "table",
    keywords: ["empty", "erase", "selection", "cells"],
    icon: "eraser",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    danger: true,
    disabledReason: "Select cells to clear them",
  },
  {
    id: "table.delete",
    label: "Delete table",
    group: "table",
    keywords: ["remove", "grid"],
    icon: "table-delete",
    surfaces: TABLE_SURFACES,
    contexts: TABLE,
    danger: true,
    disabledReason: IN_TABLE,
  },
  {
    id: "spreadsheet.insert",
    label: "Insert spreadsheet",
    description: "Empty spreadsheet",
    group: "data",
    keywords: ["excel", "xlsx", "csv", "cells", "sheet"],
    icon: "symbol-numeric",
    surfaces: CATALOG,
  },
  {
    id: "panels.openDialog",
    label: "Insert panel",
    description: "Multi-column panel layout",
    group: "data",
    keywords: ["columns", "cards", "layout", "panels"],
    icon: "layout",
    surfaces: CATALOG,
  },
  // ── References ──────────────────────────────────────────────────────────
  {
    id: "link.edit",
    label: "Insert link",
    description: "Link to a URL, file or heading",
    group: "references",
    keywords: ["url", "hyperlink", "href", "anchor", "link"],
    icon: "link",
    shortcut: mod("K"),
    surfaces: ["toolbar", "selection", "context", ...CATALOG],
  },
  {
    id: "link.remove",
    label: "Remove link",
    description: "Keep the text, drop the link",
    group: "format",
    keywords: ["unlink", "remove", "link", "href"],
    icon: "debug-disconnect",
    surfaces: ["context"],
    danger: true,
    disabledReason: "Place the cursor in a link",
  },
  {
    id: "wikiLink.insert",
    label: "Insert wiki link",
    description: "Link to a note with [[ ]]",
    group: "references",
    keywords: ["wikilink", "note", "backlink", "double bracket"],
    icon: "bracket",
    surfaces: CATALOG,
  },
  {
    id: "toc.insert",
    label: "Insert table of contents",
    description: "Live, auto-updating table of contents",
    group: "references",
    keywords: ["toc", "outline", "contents", "headings"],
    icon: "list-tree",
    surfaces: CATALOG,
  },
  // ── Advanced ────────────────────────────────────────────────────────────
  {
    id: "htmlComment.insert",
    label: "Insert HTML comment",
    description: "Hidden comment in the Markdown source",
    group: "advanced",
    keywords: ["comment", "hidden", "note to self", "html"],
    icon: "comment",
    surfaces: CATALOG,
  },
  ...REVIEW_COMMENT_COMMAND_META,
  // ── Turn into (toggle semantics) ────────────────────────────────────────
  {
    id: "heading.toggle1",
    label: "Heading 1",
    group: "turnInto",
    keywords: ["h1", "header", "heading"],
    icon: "heading",
    shortcut: modAlt("1"),
    surfaces: TURN_INTO,
    contexts: TEXT,
  },
  {
    id: "heading.toggle2",
    label: "Heading 2",
    group: "turnInto",
    keywords: ["h2", "header", "heading"],
    icon: "heading",
    shortcut: modAlt("2"),
    surfaces: TURN_INTO,
    contexts: TEXT,
  },
  {
    id: "heading.toggle3",
    label: "Heading 3",
    group: "turnInto",
    keywords: ["h3", "header", "heading"],
    icon: "heading",
    shortcut: modAlt("3"),
    surfaces: TURN_INTO,
    contexts: TEXT,
  },
  {
    id: "heading.toggle4",
    label: "Heading 4",
    group: "turnInto",
    keywords: ["h4", "header", "heading"],
    icon: "heading",
    shortcut: modAlt("4"),
    surfaces: TURN_INTO,
    contexts: TEXT,
  },
  {
    id: "heading.toggle5",
    label: "Heading 5",
    group: "turnInto",
    keywords: ["h5", "header", "heading"],
    icon: "heading",
    shortcut: modAlt("5"),
    surfaces: TURN_INTO,
    contexts: TEXT,
  },
  {
    id: "blockquote.toggle",
    label: "Quote",
    group: "turnInto",
    keywords: ["blockquote", "citation", "cite"],
    icon: "quote",
    surfaces: TURN_INTO,
    contexts: TEXT,
  },
  {
    id: "alert.toggleNote",
    label: "Note callout",
    group: "turnInto",
    keywords: ["alert", "admonition", "info", "note"],
    icon: "info",
    surfaces: TURN_INTO,
    contexts: TEXT,
  },
  {
    id: "alert.toggleTip",
    label: "Tip callout",
    group: "turnInto",
    keywords: ["alert", "admonition", "hint", "tip"],
    icon: "lightbulb",
    surfaces: TURN_INTO,
    contexts: TEXT,
  },
  {
    id: "alert.toggleImportant",
    label: "Important callout",
    group: "turnInto",
    keywords: ["alert", "admonition", "important"],
    icon: "megaphone",
    surfaces: TURN_INTO,
    contexts: TEXT,
  },
  {
    id: "alert.toggleWarning",
    label: "Warning callout",
    group: "turnInto",
    keywords: ["alert", "admonition", "warn", "warning"],
    icon: "warning",
    surfaces: TURN_INTO,
    contexts: TEXT,
  },
  {
    id: "alert.toggleCaution",
    label: "Caution callout",
    group: "turnInto",
    keywords: ["alert", "admonition", "danger", "caution"],
    icon: "flame",
    surfaces: TURN_INTO,
    contexts: TEXT,
  },
  {
    id: "alert.remove",
    label: "Turn into paragraph",
    description: "Keeps the content as normal blocks",
    group: "turnInto",
    keywords: ["alert", "unwrap", "callout"],
    icon: "close",
    surfaces: ["toolbar", "blockHandle"],
    disabledReason: "Place the cursor in a callout",
    contexts: TEXT,
  },
  {
    id: "codeBlock.plaintext",
    label: "Code block",
    description: "Plain text",
    group: "turnInto",
    keywords: ["code", "fence", "plain text", "pre"],
    icon: "file-code",
    surfaces: TURN_INTO,
    contexts: TEXT,
  },
  {
    id: "codeBlock.typescript",
    label: "TypeScript code block",
    group: "turnInto",
    keywords: ["code", "ts", "typescript", "javascript"],
    icon: "file-code",
    surfaces: ["toolbar"],
    contexts: TEXT,
  },
  {
    id: "codeBlock.python",
    label: "Python code block",
    group: "turnInto",
    keywords: ["code", "py", "python"],
    icon: "file-code",
    surfaces: ["toolbar"],
    contexts: TEXT,
  },
  {
    id: "codeBlock.json",
    label: "JSON code block",
    group: "turnInto",
    keywords: ["code", "json"],
    icon: "file-code",
    surfaces: ["toolbar"],
    contexts: TEXT,
  },
  {
    id: "codeBlock.mermaid",
    label: "Mermaid code block",
    description: "Empty Mermaid source block",
    group: "turnInto",
    keywords: ["code", "mermaid", "diagram"],
    icon: "type-hierarchy",
    surfaces: ["toolbar"],
    contexts: TEXT,
  },
  {
    id: "codeBlock.remove",
    label: "Turn into paragraph",
    description: "Each line of code becomes a paragraph",
    group: "turnInto",
    keywords: ["code", "unwrap", "paragraph"],
    icon: "circle-slash",
    surfaces: ["toolbar"],
    disabledReason: "Place the cursor in a code block",
    contexts: TEXT,
  },
  // ── Format ──────────────────────────────────────────────────────────────
  {
    id: "format.bold",
    label: "Bold",
    group: "format",
    keywords: ["strong", "emphasis", "b"],
    icon: "bold",
    shortcut: mod("B"),
    surfaces: ["toolbar", "selection"],
    contexts: TEXT,
  },
  {
    id: "format.italic",
    label: "Italic",
    group: "format",
    keywords: ["emphasis", "em", "i"],
    icon: "italic",
    shortcut: mod("I"),
    surfaces: ["toolbar", "selection"],
    contexts: TEXT,
  },
  {
    id: "format.underline",
    label: "Underline",
    group: "format",
    keywords: ["u"],
    icon: "underline",
    shortcut: mod("U"),
    surfaces: ["toolbar", "selection"],
    contexts: TEXT,
  },
  {
    id: "format.highlight",
    label: "Highlight",
    group: "format",
    keywords: ["mark", "marker", "background"],
    icon: "paintcan",
    shortcut: modShift("H"),
    surfaces: ["toolbar", "selection"],
    contexts: TEXT,
  },
  {
    id: "format.strike",
    label: "Strikethrough",
    group: "format",
    keywords: ["strike", "cross out", "delete"],
    icon: "strikethrough",
    shortcut: modShift("S"),
    surfaces: ["toolbar", "selection"],
    contexts: TEXT,
  },
  {
    id: "format.code",
    label: "Inline code",
    group: "format",
    keywords: ["code", "monospace", "backtick"],
    icon: "code",
    shortcut: mod("E"),
    surfaces: ["toolbar", "selection"],
    contexts: TEXT,
  },
  {
    id: "format.clear",
    label: "Clear formatting",
    description: "Remove all marks (bold, italic, links) from the selection",
    group: "format",
    keywords: ["remove formatting", "plain", "reset", "unformat"],
    icon: "clear-all",
    shortcut: mod("\\"),
    surfaces: ["context", "palette"],
    danger: true,
    contexts: TEXT,
  },
  {
    id: "markdown.copy",
    label: "Copy as Markdown",
    description: "Copy the selection as Markdown source",
    group: "format",
    keywords: ["clipboard", "md", "source", "copy"],
    icon: "markdown",
    shortcut: modShift("C"),
    surfaces: ["selection", "context", "palette"],
    disabledReason: "Select some text first",
    contexts: TEXT,
  },
  {
    id: "markdown.paste",
    label: "Paste as Markdown",
    description: "Paste clipboard text as Markdown",
    group: "format",
    keywords: ["clipboard", "md", "source", "paste"],
    icon: "clippy",
    shortcut: { mod: true, shift: true, alt: true, key: "V" },
    surfaces: ["context", "palette"],
  },
  {
    id: "search.open",
    label: "Find and replace",
    description: "Search this document",
    group: "format",
    keywords: ["find", "search", "replace", "regex"],
    icon: "search",
    shortcut: mod("F"),
    surfaces: ["palette"],
  },
  // ── Ask AI ──────────────────────────────────────────────────────────────
  {
    id: "selection.askAi",
    label: "Ask AI",
    description: "Refine the selected text with an instruction",
    group: "ai",
    keywords: ["ai", "refine", "rewrite", "improve", "assistant", "copilot"],
    icon: "sparkle",
    surfaces: ["selection", "context", "palette"],
    requires: "aiText",
    disabledReason: "Select some text first",
    contexts: TEXT,
  },

  // ── Block handle ────────────────────────────────────────────────────────
  {
    id: "block.duplicate",
    label: "Duplicate",
    description: "Copy this block below itself",
    group: "block",
    keywords: ["copy", "clone", "repeat", "block"],
    icon: "copy",
    shortcut: mod("D"),
    surfaces: ["blockHandle", "palette"],
  },
  {
    id: "block.moveUp",
    label: "Move up",
    description: "Move this block above the one before it",
    group: "block",
    keywords: ["move", "up", "reorder", "swap", "block"],
    icon: "arrow-up",
    shortcut: { shift: true, alt: true, key: "ArrowUp" },
    surfaces: ["blockHandle", "palette"],
  },
  {
    id: "block.moveDown",
    label: "Move down",
    description: "Move this block below the one after it",
    group: "block",
    keywords: ["move", "down", "reorder", "swap", "block"],
    icon: "arrow-down",
    shortcut: { shift: true, alt: true, key: "ArrowDown" },
    surfaces: ["blockHandle", "palette"],
  },
  {
    id: "block.copyLink",
    label: "Copy link to block",
    description: "Copy an anchor that points at this block",
    group: "block",
    keywords: ["anchor", "permalink", "url", "reference", "block"],
    icon: "bookmark",
    surfaces: ["blockHandle", "palette"],
  },
  {
    id: "block.properties",
    label: "Block properties",
    description: "Language, wrap or callout type of this block",
    group: "block",
    keywords: [
      "properties",
      "settings",
      "language",
      "wrap",
      "callout",
      "type",
      "code",
      "block",
    ],
    icon: "settings",
    shortcut: { alt: true, key: "Enter" },
    surfaces: ["blockHandle", "context"],
  },
  {
    id: "block.delete",
    label: "Delete block",
    description: "Remove this block",
    group: "block",
    keywords: ["remove", "trash", "block"],
    icon: "trash",
    surfaces: ["blockHandle", "palette"],
    danger: true,
  },

  // ── Export ──────────────────────────────────────────────────────────────
  {
    id: "export.word",
    label: "Export to Word",
    description: "Save this document as a .docx file",
    group: "export",
    keywords: ["docx", "microsoft", "word", "download"],
    icon: "file-binary",
    surfaces: ["toolbar", "palette"],
  },
  {
    id: "export.pdf",
    label: "Export to PDF",
    description: "Save this document as a PDF",
    group: "export",
    keywords: ["pdf", "print", "download"],
    icon: "file-pdf",
    surfaces: ["toolbar", "palette"],
  },
  {
    id: "export.git",
    label: "Save to Git",
    description: "Commit, sync and push this file",
    group: "export",
    keywords: ["commit", "push", "sync", "repository", "git"],
    icon: "git-commit",
    shortcut: modAlt("G"),
    surfaces: ["toolbar"],
  },
  // ── History ─────────────────────────────────────────────────────────────
  {
    id: "history.undo",
    label: "Undo",
    group: "history",
    keywords: ["undo", "revert", "back"],
    icon: "discard",
    shortcut: mod("Z"),
    surfaces: ["toolbar"],
  },
  {
    id: "history.redo",
    label: "Redo",
    group: "history",
    keywords: ["redo", "again", "forward"],
    icon: "redo",
    shortcut: modShift("Z"),
    surfaces: ["toolbar"],
  },
  {
    id: "format.colour",
    label: "Text colour",
    group: "format",
    keywords: ["color", "colour", "text", "font"],
    icon: "symbol-color",
    surfaces: ["toolbar", "selection"],
    contexts: TEXT,
  },

  // ── File and view (right-hand toolbar cluster) ──────────────────────────
  {
    id: "file.openAsText",
    label: "Open as text",
    description: "Open this file in the VS Code text editor",
    group: "file",
    keywords: ["source", "raw", "markdown", "text editor"],
    icon: "go-to-file",
    surfaces: ["toolbar"],
  },
  {
    id: "file.copyLink",
    label: "Copy link to this file",
    description:
      "Copy the file's repository URL (long press: copy and open in browser)",
    group: "file",
    keywords: ["url", "link", "share", "repository", "github"],
    icon: "link",
    surfaces: ["toolbar"],
  },
  {
    id: "file.copyLinkAndOpen",
    label: "Copy link and open in browser",
    group: "file",
    keywords: ["url", "link", "browser", "open"],
    icon: "link-external",
    surfaces: ["toolbar"],
  },
  PAGE_VIEW_COMMAND_META,
  {
    id: "view.present",
    label: "Start presentation",
    group: "view",
    keywords: ["present", "slides", "presentation"],
    icon: "play",
    shortcut: modShiftAlt("P"),
    surfaces: ["toolbar"],
  },
  {
    id: "view.toggleProperties",
    label: "Document properties",
    description: "Show or hide the Properties panel",
    group: "view",
    keywords: [
      "properties",
      "outline",
      "front matter",
      "links",
      "issues",
      "panel",
      "inspector",
    ],
    icon: "layout-sidebar-right",
    surfaces: ["toolbar"],
  },
  {
    id: "view.focusMode",
    label: "Focus mode",
    description: "Hide the ribbon and panels while writing",
    group: "view",
    keywords: ["focus", "zen", "distraction", "write", "full screen"],
    icon: "target",
    shortcut: modShiftAlt("F"),
    surfaces: ["more"],
  },

  // ── ⋯ app menu ──────────────────────────────────────────────────────────
  {
    id: "app.showInGraph",
    label: "Show in graph",
    group: "app",
    keywords: ["graph", "knowledge", "network"],
    icon: "graph",
    surfaces: ["more"],
  },
  {
    id: "app.settings",
    label: "Settings",
    group: "app",
    keywords: ["settings", "preferences", "options"],
    icon: "settings-gear",
    surfaces: ["more"],
  },
  {
    id: "app.featureTour",
    label: "Open feature tour",
    group: "app",
    keywords: ["tour", "tutorial", "markdown", "learn", "guide"],
    icon: "book",
    surfaces: ["more"],
  },
  {
    id: "app.about",
    label: `About ${PRODUCT.name}`,
    group: "app",
    keywords: ["about", "version", "help"],
    icon: "question",
    surfaces: ["more"],
  },
  ...OFK_COMMAND_META,
] as const satisfies readonly EditorCommandMeta[];

export type EditorCommandId = (typeof EDITOR_COMMAND_META)[number]["id"];

export const EDITOR_COMMAND_IDS: readonly EditorCommandId[] =
  EDITOR_COMMAND_META.map((meta) => meta.id);

const META_BY_ID: ReadonlyMap<string, EditorCommandMeta> = new Map(
  EDITOR_COMMAND_META.map((meta) => [meta.id, meta]),
);

export function getCommandMeta(id: string): EditorCommandMeta | undefined {
  return META_BY_ID.get(id);
}

export interface ListEditorCommandsOptions {
  surface?: EditorCommandSurface;
  /** Keeps commands that apply to this kind of selection, or to any. */
  context?: EditorCommandContext;
  group?: EditorCommandGroup;
  /** Fuzzy match over label, keywords and description. */
  query?: string;
}

function appliesToContext(
  meta: EditorCommandMeta,
  context: EditorCommandContext,
): boolean {
  const contexts = meta.contexts;
  return (
    !contexts ||
    contexts.includes("any") ||
    context === "any" ||
    contexts.includes(context)
  );
}

function isSubsequence(needle: string, haystack: string): boolean {
  let at = 0;
  for (const ch of haystack) {
    if (ch === needle[at]) at += 1;
    if (at === needle.length) return true;
  }
  return needle.length === 0;
}

function wordStarts(text: string, token: string): boolean {
  return text.split(/[^a-z0-9]+/).some((word) => word.startsWith(token));
}

function scoreToken(meta: EditorCommandMeta, token: string): number {
  const label = meta.label.toLowerCase();
  let best = 0;

  if (label === token) best = 100;
  else if (label.startsWith(token)) best = 80;
  else if (wordStarts(label, token)) best = 60;
  else if (label.includes(token)) best = 40;

  for (const keyword of meta.keywords) {
    const kw = keyword.toLowerCase();
    if (kw === token) best = Math.max(best, 50);
    else if (kw.startsWith(token)) best = Math.max(best, 35);
    else if (wordStarts(kw, token)) best = Math.max(best, 30);
    else if (kw.includes(token)) best = Math.max(best, 20);
  }
  if (meta.description?.toLowerCase().includes(token)) {
    best = Math.max(best, 10);
  }

  if (best === 0 && token.length >= 2 && isSubsequence(token, label)) {
    best = 5;
  }
  return best;
}

/** Sum of per-token scores, or 0 when any token fails to match. */
export function scoreCommandMeta(
  meta: EditorCommandMeta,
  query: string,
): number {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 1;

  let total = 0;
  for (const token of tokens) {
    const score = scoreToken(meta, token);
    if (score === 0) return 0;
    total += score;
  }
  return total;
}

/**
 * Commands for a surface, filtered by context, group and query. Without a
 * query the order is group order, then registry order. With one, the best
 * match comes first and ties keep that order.
 */
export function listEditorCommands(
  options: ListEditorCommandsOptions = {},
): EditorCommandMeta[] {
  const { surface, context, group, query } = options;
  const trimmed = query?.trim() ?? "";

  const ranked = EDITOR_COMMAND_META.map((meta, index) => ({
    meta: meta as EditorCommandMeta,
    index,
    score: trimmed ? scoreCommandMeta(meta, trimmed) : 1,
  })).filter(
    ({ meta, score }) =>
      score > 0 &&
      (!surface || meta.surfaces.includes(surface)) &&
      (!group || meta.group === group) &&
      (!context || appliesToContext(meta, context)),
  );

  ranked.sort((a, b) => {
    if (trimmed && a.score !== b.score) return b.score - a.score;
    const groupDelta =
      COMMAND_GROUP_ORDER.indexOf(a.meta.group) -
      COMMAND_GROUP_ORDER.indexOf(b.meta.group);
    return groupDelta || a.index - b.index;
  });

  return ranked.map(({ meta }) => meta);
}

const KEY_NAMES: Readonly<Record<string, { mac: string; other: string }>> = {
  enter: { mac: "↩", other: "Enter" },
  escape: { mac: "⎋", other: "Esc" },
  tab: { mac: "⇥", other: "Tab" },
  backspace: { mac: "⌫", other: "Backspace" },
  delete: { mac: "⌦", other: "Delete" },
  arrowup: { mac: "↑", other: "Up" },
  arrowdown: { mac: "↓", other: "Down" },
  arrowleft: { mac: "←", other: "Left" },
  arrowright: { mac: "→", other: "Right" },
};

/**
 * One shortcut format everywhere: `⌘⇧C` on macOS, `Ctrl+Shift+C` elsewhere.
 * Modifiers always come in the order mod, shift, alt.
 */
export function formatShortcutForPlatform(
  shortcut: EditorShortcut,
  platform: ShortcutPlatform,
): string {
  const mac = platform === "mac";
  const named = KEY_NAMES[shortcut.key.toLowerCase()];
  const key = named
    ? mac
      ? named.mac
      : named.other
    : shortcut.key.length === 1
      ? shortcut.key.toUpperCase()
      : shortcut.key;

  const parts: string[] = [];
  if (shortcut.mod) parts.push(mac ? "⌘" : "Ctrl");
  if (shortcut.shift) parts.push(mac ? "⇧" : "Shift");
  if (shortcut.alt) parts.push(mac ? "⌥" : "Alt");
  parts.push(key);

  return mac ? parts.join("") : parts.join("+");
}
