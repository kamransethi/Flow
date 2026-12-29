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
import { showLinkDialog } from "./linkDialog";
import { MERMAID_TEMPLATES } from "../mermaidTemplates";
import { OFK_DEFAULT_TEMPLATE } from "../ofkTemplates";
import { DEFAULT_TABLE_SIZE } from "./tablePickerModel";
import { currentPlatform, formatShortcut } from "../utils/platform";
import { registerSettingsListener } from "./featureRegistry";
import { DialogSystem } from "./dialogSystem";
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
  /** Slash-menu trigger range; deleted before the command runs. */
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

/** Starts a focused chain and removes the slash trigger text when present. */
export function startCommandChain(editor: Editor, args?: EditorCommandArgs) {
  const chain = editor.chain().focus();

  return args?.range ? chain.deleteRange(args.range) : chain;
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
  run: (editor, args) => {
    startCommandChain(editor, args)
      .insertTable({ ...DEFAULT_TABLE_SIZE, withHeaderRow: true })
      .run();
  },
});

registerEditorCommand({
  id: "mermaid.flowchart",
  run: (editor, args) => {
    const diagram = MERMAID_TEMPLATES[0]?.diagram ?? "graph TD\nA-->B";

    startCommandChain(editor, args)
      .insertContent(`\`\`\`mermaid\n${diagram}\n\`\`\``, {
        contentType: "markdown",
      })
      .run();
  },
});

registerEditorCommand({
  id: "ofk.architecture",
  run: (editor, args) => {
    startCommandChain(editor, args)
      .insertContent(`\`\`\`ofk\n${OFK_DEFAULT_TEMPLATE}\n\`\`\``, {
        contentType: "markdown",
      })
      .run();
  },
});

registerEditorCommand({
  id: "ofk.canvas",
  run: (editor, args) => {
    startCommandChain(editor, args).run();
    const suffix = Math.random().toString(36).slice(2, 10);
    emitExtensionEvent("ofk:create-canvas", {
      documentPath: globalThis.window?.__editorDocumentFsPath ?? "",
      requestId: `ofk-canvas-${Date.now().toString(36)}-${suffix}`,
    });
  },
});

registerEditorCommand({
  id: "htmlComment.insert",
  run: (editor, args) => {
    startCommandChain(editor, args)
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
  run: (editor, args) => {
    startCommandChain(editor, args)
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

registerSettingsListener("reviewCommentAuthor", (message) => {
  if (typeof message.reviewCommentAuthor === "string") {
    reviewCommentAuthor = message.reviewCommentAuthor;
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

function isTableCellParent($from: {
  node(depth: number): PMNode;
  depth: number;
}): boolean {
  for (let depth = $from.depth; depth > 0; depth--) {
    const name = $from.node(depth).type.name;
    if (name === "tableCell" || name === "tableHeader") return true;
  }
  return false;
}

function ancestorInFrontmatter($from: TextSelection["$from"]): boolean {
  for (let depth = $from.depth; depth >= 0; depth--) {
    const name = $from.node(depth).type.name;
    if (name === "frontmatter" || name === "yaml") return true;
  }
  return false;
}

function selectionHasCode(editor: Editor): boolean {
  const { selection, storedMarks } = editor.state;
  if (selection.$from.parent.type.name === "codeBlock") return true;
  const marks = storedMarks ?? selection.$from.marks();
  if (marks.some((mark) => mark.type.name === "code")) return true;
  let hasCode = false;
  editor.state.doc.nodesBetween(selection.from, selection.to, (node) => {
    if (node.type.name === "codeBlock") {
      hasCode = true;
      return false;
    }
    if (node.isText && node.marks.some((m) => m.type.name === "code")) {
      hasCode = true;
      return false;
    }
    return true;
  });
  return hasCode;
}

interface ComposerContext {
  mode: "insert-inline" | "insert-block" | "edit";
  target?: CommentNodeRef;
  insertAfter?: number;
  tableCell?: boolean;
}

async function openComposer(
  editor: Editor,
  context: ComposerContext,
): Promise<void> {
  const initial =
    context.mode === "edit" && context.target
      ? commentRawParts(context.target.node.textContent)
      : { author: reviewCommentAuthor, text: "" };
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

  if (context.mode === "edit" && context.target) {
    const { pos } = context.target;
    const current = editor.state.doc.nodeAt(pos);
    if (!current || !isCommentNode(current)) {
      notify("That review comment changed; open it again to edit.");
      return;
    }
    const next = current.type.create(current.attrs, editor.schema.text(raw));
    const tr = editor.state.tr.replaceWith(pos, pos + current.nodeSize, next);
    editor.view.dispatch(tr);
    return;
  }

  if (context.mode === "insert-inline") {
    const $to = editor.state.selection.$to;
    const offset = $to.parentOffset;
    const parentText = $to.parent.textContent;
    const prevChar = offset > 0 ? parentText[offset - 1] : "";
    const nextChar = offset < parentText.length ? parentText[offset] : "";
    const leading =
      prevChar === " " || prevChar === "\t" || prevChar === "" ? "" : " ";
    const trailing = nextChar === " " || nextChar === "\t" ? "" : " ";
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

registerEditorCommand({
  id: "reviewComment.insert",
  run: (editor) => {
    const selection = editor.state.selection;
    const existing = findCommentAtSelection(editor);
    if (existing) {
      void openComposer(editor, { mode: "edit", target: existing });
      return;
    }
    if (ancestorInFrontmatter(selection.$from)) {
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
      void openComposer(editor, {
        mode: "insert-inline",
        tableCell: isTableCellParent($from),
      });
      return;
    }
    // Block form: insert after the enclosing top-level block.
    const $from = selection.$from;
    const insertAfter =
      $from.depth >= 1 ? $from.after(1) : editor.state.doc.content.size;
    void openComposer(editor, { mode: "insert-block", insertAfter });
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
    const tr = editor.state.tr.delete(
      existing.pos,
      existing.pos + existing.node.nodeSize,
    );
    editor.view.dispatch(tr);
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
