/**
 * Editor command registry (ADR 0013).
 *
 * Toolbar, slash menu, context menus and shortcuts reference a command by id
 * and keep their own layout. Commands that need `features/` code register from
 * their owner module, because `core/` must not import `features/`.
 */

import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import {
  formatReviewComment,
  parseObsidianComments,
  validateReviewComment,
  buildReviewHandoffPrompt,
} from "../../shared/reviewComments";
import {
  getCommandMeta,
  listEditorCommands as listAllEditorCommands,
  type EditorCommandId,
  type EditorCommandMeta,
  type ListEditorCommandsOptions,
  type ShortcutPlatform,
} from "../../shared/editorCommandMeta";
import { isRequirementMet } from "./aiState";
import { emitExtensionEvent } from "./extensionEventBus";
import { insertFenceBlock } from "./fenceInsert";
import { showLinkDialog } from "./linkDialog";
import { MERMAID_TEMPLATES } from "../mermaidTemplates";
import { OFK_DEFAULT_TEMPLATE } from "../ofkTemplates";
import { DEFAULT_TABLE_SIZE } from "./tablePickerModel";
import { currentPlatform, formatShortcut } from "../utils/platform";
import { registerSettingsListener } from "./featureRegistry";
import { onHostMessage } from "./hostMessageRouter";
import { DialogSystem } from "./dialogSystem";
import type { DialogFormContext } from "./dialogForm";
import {
  ancestorInFrontmatter,
  isTableCellParent,
  rangeHasCode,
  selectionHasCode,
} from "./reviewCommentRanges";
import { copyToClipboard } from "../utils/clipboardUtils";
import { getCurrentDocumentPath } from "./documentPath";

export { currentPlatform, formatShortcut };

export {
  COMMAND_GROUP_LABELS,
  COMMAND_GROUP_ORDER,
  EDITOR_COMMAND_IDS,
  getCommandMeta,
} from "../../shared/editorCommandMeta";
export type {
  EditorCommandContext,
  EditorCommandGroup,
  EditorCommandId,
  EditorCommandMeta,
  EditorCommandSurface,
  EditorShortcut,
  ListEditorCommandsOptions,
  ShortcutPlatform,
} from "../../shared/editorCommandMeta";

export interface EditorCommandArgs {
  /**
   * Slash-menu trigger range. The dispatcher deletes it before a default
   * command runs; only `slashRange: "self"` commands receive it.
   */
  range?: { from: number; to: number };
  /** Viewport point a floating result (the emoji picker) should open at. */
  anchor?: HTMLElement | { x: number; y: number };
}

/** Behaviour a module registers for an id; the metadata table owns the rest. */
export interface EditorCommandImpl {
  id: EditorCommandId;
  /** Optional echo of the metadata label; registration rejects a mismatch. */
  label?: string;
  isEnabled?(editor: Editor): boolean;
  isActive?(editor: Editor): boolean;
  run(editor: Editor, args?: EditorCommandArgs): void;
}

/** Metadata merged with its implementation. */
export interface EditorCommand extends EditorCommandMeta {
  id: EditorCommandId;
  isEnabled?(editor: Editor): boolean;
  isActive?(editor: Editor): boolean;
  run(editor: Editor, args?: EditorCommandArgs): void;
}

const commands = new Map<EditorCommandId, EditorCommand>();

/**
 * False while the command's `requires` provider is Disabled. Surfaces hide an
 * unavailable command; they never show it disabled.
 */
export function isCommandAvailable(id: string): boolean {
  return isRequirementMet(getCommandMeta(id)?.requires);
}

/**
 * The webview's command listing: the shared listing without the commands
 * whose provider is Disabled. Every webview surface lists through this.
 */
export function listEditorCommands(
  options: ListEditorCommandsOptions = {},
): EditorCommandMeta[] {
  return listAllEditorCommands(options).filter((meta) =>
    isRequirementMet(meta.requires),
  );
}

// esbuild substitutes process.env.NODE_ENV in the bundle; Jest sets it to
// "test". Production keeps running and reports instead of throwing.
function isStrictMode(): boolean {
  try {
    return process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
}

function reportCommandIssue(message: string): void {
  postTypedMessage(MessageType.WEBVIEW_LOG, {
    level: "error",
    message: `[Flow] ${message}`,
  });
}

function rejectCommand(message: string): void {
  if (isStrictMode()) {
    throw new Error(message);
  }
  reportCommandIssue(message);
}

export function registerEditorCommand(impl: EditorCommandImpl): void {
  const meta = getCommandMeta(impl.id);
  if (!meta) {
    rejectCommand(
      `Editor command "${impl.id}" has no entry in src/shared/editorCommandMeta.ts`,
    );
    return;
  }

  if (impl.label !== undefined && impl.label !== meta.label) {
    rejectCommand(
      `Editor command "${impl.id}" label "${impl.label}" differs from its metadata label "${meta.label}"; drop the literal`,
    );
    return;
  }

  commands.set(impl.id, {
    ...meta,
    id: impl.id,
    isEnabled: impl.isEnabled,
    isActive: impl.isActive,
    run: impl.run,
  });
}

export function getEditorCommand(
  id: EditorCommandId,
): EditorCommand | undefined {
  return commands.get(id);
}

export function runEditorCommand(
  id: EditorCommandId,
  editor: Editor,
  args?: EditorCommandArgs,
): void {
  const command = commands.get(id);
  if (!command) {
    reportCommandIssue(`Unknown editor command: ${id}`);
    return;
  }

  // Slash contract (spec 250): the trigger range is consumed here, at the
  // lowest common entry point, so every surface (slash dispatcher, block
  // menu, palette, direct call) replaces the typed /query. Only commands
  // declaring slashRange: "self" receive the range, because they validate
  // or capture an anchor before deleting it themselves.
  if (args?.range && command.slashRange !== "self") {
    editor.chain().focus().deleteRange(args.range).run();
    const forwarded: EditorCommandArgs =
      args.anchor !== undefined ? { anchor: args.anchor } : {};
    command.run(editor, forwarded);
    return;
  }

  command.run(editor, args);
}

export function commandLabel(id: EditorCommandId): string {
  return commandMeta(id).label;
}

/** Codicon or gap icon name, resolved by `Icon`/`iconModel`. */
export function commandIcon(id: EditorCommandId): string {
  return commandMeta(id).icon;
}

export function commandShortcutLabel(
  id: EditorCommandId,
  platform?: ShortcutPlatform,
): string | undefined {
  const { shortcut } = commandMeta(id);
  return shortcut ? formatShortcut(shortcut, platform) : undefined;
}

function commandMeta(id: EditorCommandId): EditorCommandMeta {
  const meta = getCommandMeta(id);
  if (!meta) {
    throw new Error(`Unknown editor command: ${id}`);
  }
  return meta;
}

/** Starts a focused chain. Slash trigger removal belongs to runEditorCommand. */
export function startCommandChain(editor: Editor) {
  return editor.chain().focus();
}

registerEditorCommand({
  id: "link.edit",
  isActive: (editor) => editor.isActive("link"),
  run: (editor) => showLinkDialog(editor),
});

registerEditorCommand({
  id: "link.remove",
  isEnabled: (editor) => editor.isActive("link"),
  // One transaction, so one undo step brings the link back.
  run: (editor) =>
    void editor.chain().focus().extendMarkRange("link").unsetLink().run(),
});

registerEditorCommand({
  id: "table.insertDefault",
  run: (editor) => {
    startCommandChain(editor)
      .insertTable({ ...DEFAULT_TABLE_SIZE, withHeaderRow: true })
      .run();
  },
});

registerEditorCommand({
  id: "mermaid.flowchart",
  run: (editor) => {
    const diagram = MERMAID_TEMPLATES[0]?.diagram ?? "graph TD\nA-->B";
    insertFenceBlock(editor, `\`\`\`mermaid\n${diagram}\n\`\`\``);
  },
});

registerEditorCommand({
  id: "ofk.architecture",
  run: (editor) => {
    insertFenceBlock(editor, `\`\`\`ofk\n${OFK_DEFAULT_TEMPLATE}\n\`\`\``);
  },
});

registerEditorCommand({
  id: "ofk.canvas",
  run: (editor) => {
    startCommandChain(editor).run();
    const suffix = Math.random().toString(36).slice(2, 10);
    emitExtensionEvent("ofk:create-canvas", {
      documentPath: globalThis.window?.__editorDocumentFsPath ?? "",
      requestId: `ofk-canvas-${Date.now().toString(36)}-${suffix}`,
    });
  },
});

registerEditorCommand({
  id: "htmlComment.insert",
  run: (editor) => {
    startCommandChain(editor)
      .insertContent({
        type: "htmlCommentBlock",
        content: [{ type: "text", text: "<!--  -->" }],
      })
      .command(({ tr, state }) => {
        // Place cursor between the two spaces: "<!-- | -->"
        tr.setSelection(
          TextSelection.create(state.doc, state.selection.from - 4),
        );
        return true;
      })
      .run();
  },
});

registerEditorCommand({
  id: "toc.insert",
  run: (editor) => {
    startCommandChain(editor)
      .insertContent("```toc\nlevel: 3\n```", { contentType: "markdown" })
      .run();
  },
});

registerEditorCommand({
  id: "markdown.copy",
  isEnabled: (editor) => !editor.state.selection.empty,
  // clipboardHandling.ts listens for this decoupled event.
  run: () => emitExtensionEvent("copyAsMarkdown"),
});

// ── Review comments (spec 203) ──────────────────────────────────────────

let reviewCommentAuthor = "";
let pendingAuthorSave = false;

registerSettingsListener("reviewCommentAuthor", (message) => {
  if (typeof message.reviewCommentAuthor === "string") {
    reviewCommentAuthor = message.reviewCommentAuthor;
  }
});

function saveReviewCommentAuthor(author: string): void {
  reviewCommentAuthor = author;
  pendingAuthorSave = true;
  postTypedMessage(MessageType.UPDATE_SETTING, {
    key: "review.commentAuthor",
    value: author,
  });
}

onHostMessage(MessageType.SETTINGS_UPDATE_RESULT, (message) => {
  if (!pendingAuthorSave) return;
  const rawKey = typeof message.key === "string" ? message.key : "";
  const key = rawKey.startsWith("flow.") ? rawKey.slice(5) : rawKey;
  if (key !== "review.commentAuthor") return;
  pendingAuthorSave = false;
  if (message.ok !== true) {
    notify(
      message.error
        ? `Could not save review comment author: ${message.error}`
        : "Could not save review comment author.",
    );
  }
});

const COMMENT_NODES = new Set([
  "obsidianCommentInline",
  "obsidianCommentBlock",
]);

function isCommentNode(node: PMNode): boolean {
  return COMMENT_NODES.has(node.type.name);
}

function notify(message: string): void {
  postTypedMessage(MessageType.SHOW_STATUS, { message, durationMs: 3500 });
}

interface CommentNodeRef {
  pos: number;
  node: PMNode;
}

function findCommentAtSelection(editor: Editor): CommentNodeRef | null {
  const selection = editor.state.selection;
  if (selection instanceof NodeSelection && isCommentNode(selection.node)) {
    return { pos: selection.from, node: selection.node };
  }
  const $from = selection.$from;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (isCommentNode(node)) {
      return { pos: $from.before(depth), node };
    }
  }
  return null;
}

function commentRefs(editor: Editor): CommentNodeRef[] {
  const refs: CommentNodeRef[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (isCommentNode(node)) {
      refs.push({ pos, node });
      return false;
    }
    return true;
  });
  return refs;
}

function selectComment(editor: Editor, pos: number): void {
  const node = editor.state.doc.nodeAt(pos);
  if (!node) return;
  editor.view.dispatch(
    editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)),
  );
  const dom = editor.view.nodeDOM(pos);
  if (dom instanceof HTMLElement && typeof dom.scrollIntoView === "function") {
    dom.scrollIntoView({ block: "center" });
  }
}

function fieldValues(record: Record<string, string>): {
  author: string;
  text: string;
} {
  return { author: record.author ?? "", text: record.text ?? "" };
}

function commentRawParts(raw: string): { author: string; text: string } {
  const parsed = parseObsidianComments(raw)[0];
  return {
    author: parsed?.author ?? "",
    text: (parsed?.text ?? parsed?.body ?? "").replace(/\r?\n/g, " "),
  };
}

interface ComposerContext {
  mode: "insert-inline" | "insert-block" | "edit";
  target?: CommentNodeRef;
  insertAfter?: number;
  /** Empty slash paragraph the block comment replaces once confirmed. */
  replaceBlockFrom?: number;
  inlinePos?: number;
  tableCell?: boolean;
}

function sameCommentNode(
  current: PMNode | null | undefined,
  target: PMNode,
): current is PMNode {
  return Boolean(
    current &&
    isCommentNode(current) &&
    current.type === target.type &&
    current.textContent === target.textContent,
  );
}

function deleteCommentAt(editor: Editor, ref: CommentNodeRef): boolean {
  const current = editor.state.doc.nodeAt(ref.pos);
  if (!sameCommentNode(current, ref.node)) return false;
  const { tr } = editor.state;
  tr.delete(ref.pos, ref.pos + current.nodeSize);
  tr.setSelection(
    TextSelection.near(tr.doc.resolve(Math.min(ref.pos, tr.doc.content.size))),
  );
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
  return true;
}

async function openComposer(
  editor: Editor,
  context: ComposerContext,
): Promise<void> {
  const initial =
    context.mode === "edit" && context.target
      ? commentRawParts(context.target.node.textContent)
      : { author: reviewCommentAuthor, text: "" };
  const editTarget = context.mode === "edit" ? context.target : undefined;
  const values = await DialogSystem.form({
    title:
      context.mode === "edit" ? "Edit review comment" : "Add review comment",
    primary: context.mode === "edit" ? "Save" : "Add comment",
    fields: [
      {
        name: "author",
        label: "Author",
        type: "text",
        value: initial.author,
        required: true,
        placeholder: "Your name",
      },
      {
        name: "text",
        label: "Comment",
        type: "textarea",
        value: initial.text,
        required: true,
        rows: 3,
        placeholder: "What should change?",
      },
    ],
    validate: (raw) => {
      const { author, text } = fieldValues(raw);
      const errors: Record<string, string> = validateReviewComment(
        author,
        text,
      ) as Record<string, string>;
      if (context.tableCell && (author.includes("|") || text.includes("|"))) {
        errors.text =
          "A | in a table cell breaks the table; use the block form after the table.";
      }
      return errors;
    },
    ...(editTarget
      ? {
          destructive: {
            label: "Delete",
            onClick: (ctx: DialogFormContext) => {
              if (!deleteCommentAt(editor, editTarget)) {
                notify("That review comment changed; open it again to edit.");
              }
              ctx.close(null);
            },
          },
        }
      : {}),
  });
  if (!values) return;
  const { author, text } = fieldValues(values);
  let raw: string;
  try {
    raw = formatReviewComment(author, text);
  } catch (err) {
    notify(err instanceof Error ? err.message : String(err));
    return;
  }

  if (context.mode !== "edit" && reviewCommentAuthor === "") {
    saveReviewCommentAuthor(author);
  }

  if (context.mode === "edit" && context.target) {
    const { pos, node: target } = context.target;
    const current = editor.state.doc.nodeAt(pos);
    if (!sameCommentNode(current, target)) {
      notify("That review comment changed; open it again to edit.");
      return;
    }
    const next = current.type.create(current.attrs, editor.schema.text(raw));
    const tr = editor.state.tr.replaceWith(pos, pos + current.nodeSize, next);
    editor.view.dispatch(tr);
    return;
  }

  if (context.mode === "insert-inline") {
    const pos = Math.min(
      context.inlinePos ?? editor.state.selection.$to.pos,
      editor.state.doc.content.size,
    );
    const $to = editor.state.doc.resolve(pos);
    const offset = $to.parentOffset;
    const parentText = $to.parent.textContent;
    const prevChar = offset > 0 ? parentText[offset - 1] : "";
    const nextChar = offset < parentText.length ? parentText[offset] : "";
    const leading =
      prevChar === " " || prevChar === "\t" || prevChar === "" ? "" : " ";
    const trailing =
      nextChar === " " || nextChar === "\t" || nextChar === "" ? "" : " ";
    const nodes: Array<Record<string, unknown>> = [];
    if (leading) nodes.push({ type: "text", text: leading });
    nodes.push({
      type: "obsidianCommentInline",
      content: [{ type: "text", text: raw }],
    });
    if (trailing) nodes.push({ type: "text", text: trailing });
    editor.chain().focus().setTextSelection($to.pos).insertContent(nodes).run();
    return;
  }

  if (context.replaceBlockFrom !== undefined) {
    const current = editor.state.doc.nodeAt(context.replaceBlockFrom);
    if (
      current &&
      current.type.name === "paragraph" &&
      current.textContent === ""
    ) {
      const node = editor.schema.nodes.obsidianCommentBlock.create(
        null,
        editor.schema.text(raw),
      );
      const tr = editor.state.tr.replaceWith(
        context.replaceBlockFrom,
        context.replaceBlockFrom + current.nodeSize,
        node,
      );
      editor.view.dispatch(tr);
      return;
    }
  }

  const insertAfter = context.insertAfter ?? editor.state.doc.content.size;
  editor
    .chain()
    .focus()
    .insertContentAt(insertAfter, {
      type: "obsidianCommentBlock",
      content: [{ type: "text", text: raw }],
    })
    .run();
}

/**
 * Removes the slash trigger after validation passed. If the trigger was the
 * whole top-level slash paragraph, remember that paragraph so a confirmed
 * block comment replaces it instead of leaving an empty line behind.
 */
function consumeSlashRange(
  editor: Editor,
  range: { from: number; to: number },
): { replaceBlockFrom?: number } {
  const { state } = editor;
  const $from = state.doc.resolve(range.from);
  const $to = state.doc.resolve(range.to);
  const wholeParagraph =
    $from.depth === 1 &&
    $from.sameParent($to) &&
    $from.parent.type.name === "paragraph" &&
    range.from === $from.start() &&
    range.to === $from.end();
  const replaceBlockFrom = wholeParagraph ? $from.before(1) : undefined;
  editor.chain().focus().deleteRange(range).run();
  return { replaceBlockFrom };
}

registerEditorCommand({
  id: "reviewComment.insert",
  run: (editor, args) => {
    const range = args?.range;
    const selection = editor.state.selection;
    const existing = findCommentAtSelection(editor);
    if (existing) {
      if (range) editor.chain().focus().deleteRange(range).run();
      const target = range
        ? (findCommentAtSelection(editor) ?? existing)
        : existing;
      void openComposer(editor, { mode: "edit", target });
      return;
    }
    if (range) {
      const $rangeFrom = editor.state.doc.resolve(range.from);
      if (ancestorInFrontmatter($rangeFrom)) {
        notify("Review comments cannot be added inside frontmatter.");
        return;
      }
      if (rangeHasCode(editor, range)) {
        notify(
          "Review comments cannot be added inside code. Place the cursor on the block and use the block form.",
        );
        return;
      }
    } else if (ancestorInFrontmatter(selection.$from)) {
      notify("Review comments cannot be added inside frontmatter.");
      return;
    }
    if (!selection.empty) {
      const $from = selection.$from;
      const $to = selection.$to;
      if (selectionHasCode(editor)) {
        notify(
          "Review comments cannot be added inside code. Place the cursor on the block and use the block form.",
        );
        return;
      }
      if (
        !$from.sameParent($to) ||
        !["paragraph", "heading", "tableCell", "tableHeader"].includes(
          $from.parent.type.name,
        )
      ) {
        notify(
          "Select text inside one block to add an inline comment; place the cursor on a block for the block form.",
        );
        return;
      }
      if (range) consumeSlashRange(editor, range);
      void openComposer(editor, {
        mode: "insert-inline",
        tableCell: isTableCellParent($from),
        inlinePos: editor.state.selection.$to.pos,
      });
      return;
    }
    if (range) {
      const $rangeFrom = editor.state.doc.resolve(range.from);
      const slashOnlyParagraph =
        $rangeFrom.depth === 1 &&
        $rangeFrom.parent.type.name === "paragraph" &&
        range.from === $rangeFrom.start() &&
        range.to === $rangeFrom.end();
      // Slash trigger inside a text block with other content (or a heading,
      // list item or table cell): insert the inline pill where the trigger
      // was typed. A slash alone in a top-level paragraph keeps the block
      // form that replaces the paragraph (spec 250).
      if (!$rangeFrom.parent.inlineContent || slashOnlyParagraph) {
        const replaceBlockFrom = consumeSlashRange(
          editor,
          range,
        ).replaceBlockFrom;
        const $from = editor.state.selection.$from;
        const insertAfter =
          $from.depth >= 1 ? $from.after(1) : editor.state.doc.content.size;
        void openComposer(editor, {
          mode: "insert-block",
          insertAfter,
          replaceBlockFrom,
        });
        return;
      }
      const tableCell = isTableCellParent($rangeFrom);
      editor.chain().focus().deleteRange(range).run();
      void openComposer(editor, {
        mode: "insert-inline",
        tableCell,
        inlinePos: range.from,
      });
      return;
    }
    // Block form (block menu/palette with no slash range): insert after the
    // enclosing top-level block.
    const $from = editor.state.selection.$from;
    const insertAfter =
      $from.depth >= 1 ? $from.after(1) : editor.state.doc.content.size;
    void openComposer(editor, {
      mode: "insert-block",
      insertAfter,
    });
  },
});

registerEditorCommand({
  id: "reviewComment.edit",
  run: (editor) => {
    const existing = findCommentAtSelection(editor);
    if (!existing) {
      notify("Place the cursor in a review comment to edit it.");
      return;
    }
    void openComposer(editor, { mode: "edit", target: existing });
  },
});

registerEditorCommand({
  id: "reviewComment.resolve",
  run: (editor) => {
    const existing = findCommentAtSelection(editor);
    if (!existing) {
      notify("Place the cursor in a review comment to resolve it.");
      return;
    }
    deleteCommentAt(editor, existing);
  },
});

registerEditorCommand({
  id: "reviewComment.next",
  run: (editor) => {
    const refs = commentRefs(editor);
    if (refs.length === 0) {
      notify("This document has no review comments.");
      return;
    }
    const current =
      findCommentAtSelection(editor)?.pos ?? editor.state.selection.from;
    const next = refs.find((ref) => ref.pos > current) ?? refs[0];
    selectComment(editor, next.pos);
  },
});

registerEditorCommand({
  id: "reviewComment.previous",
  run: (editor) => {
    const refs = commentRefs(editor);
    if (refs.length === 0) {
      notify("This document has no review comments.");
      return;
    }
    const current =
      findCommentAtSelection(editor)?.pos ?? editor.state.selection.from;
    const previous =
      [...refs].reverse().find((ref) => ref.pos < current) ??
      refs[refs.length - 1];
    selectComment(editor, previous.pos);
  },
});

registerEditorCommand({
  id: "reviewComment.copyPrompt",
  run: () => {
    const path = getCurrentDocumentPath();
    const prompt = buildReviewHandoffPrompt(path);
    void copyToClipboard(prompt).then((copied) =>
      notify(
        copied
          ? "Copied review comment prompt"
          : "Could not copy the review comment prompt",
      ),
    );
  },
});
