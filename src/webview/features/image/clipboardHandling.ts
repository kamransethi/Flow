/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * Clipboard handling: copy and paste event listeners for the markdown editor.
 * Handles table copy/paste, code block paste, markdown-to-HTML conversion, etc.
 */

import { onExtensionEvent } from "../../core/extensionEventBus";
import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { shouldAutoLink } from "../../utils/linkValidation";
import {
  processPasteContent,
  parseFencedCode,
  hasOnlyImageContent,
  collectNestedTableSnippets,
  htmlToMarkdown,
  isRichHtml,
  getPlainText,
  insertPastedContent,
  getVscodeCodeBlock,
  plainTextToSlice,
  type PasteInsertOutcome,
} from "../../utils/pasteHandler";
import { copySelectionAsMarkdown } from "../../utils/copyMarkdown";
import { queueImageFromUrl } from "./dragDrop";
import { getVscodeApi } from "../../utils/vscodeApi";
import {
  isInsideTable,
  parseHtmlTableToFragments,
  parseClipboardTable,
  parseTabSeparatedTable,
  renderTableMatrixAsHtml,
  pasteRichIntoCells,
  pasteIntoCells,
} from "../../utils/tableClipboard";
import { MessageType } from "../../../shared/messageTypes";
import { parseObsidianComments } from "../../../shared/reviewComments";
import { devLog } from "../../utils/devLog";
import { onHostMessage } from "../../core/hostMessageRouter";
import { getAiState } from "../../core/aiState";
import {
  getPastedPaths,
  insertPastedPathLinks,
  insertPlainText,
  isPlainPasteShortcutRecent,
  trackPlainPasteShortcut,
} from "../../utils/pastedFileLinks";

// ── Module-level paste settings ─────────────────────────────────────────────
// Updated by webviewSettings.ts when SETTINGS_UPDATE arrives.

let _extractNestedTables = true; // default mirrors package.json
let _aiNameExtractedTables = false;

/** Called by webviewSettings.ts to keep paste settings in sync. */
export function setPasteSettings(settings: {
  extractNestedTables: boolean;
  aiNameExtractedTables: boolean;
}): void {
  _extractNestedTables = settings.extractNestedTables;
  _aiNameExtractedTables = settings.aiNameExtractedTables;
}

// ── AI table-naming async bridge ─────────────────────────────────────────────
// When AI naming is enabled the paste handler posts REQUEST_TABLE_NAMES to the
// extension host and suspends insertion until TABLE_NAMES_RESULT arrives (or
// until the 8-second safety timeout fires).

const AI_NAMING_TIMEOUT_MS = 8_000;

let _pendingNamesResolve: ((names: Array<string | null>) => void) | null = null;

/**
 * Resolves the pending paste-with-AI-names promise when TABLE_NAMES_RESULT
 * arrives (registered below, ADR 0002).
 */
export function resolveTableNames(names: Array<string | null>): void {
  if (_pendingNamesResolve) {
    _pendingNamesResolve(names);
    _pendingNamesResolve = null;
  }
}

onHostMessage(MessageType.TABLE_NAMES_RESULT, ({ names }) =>
  resolveTableNames(names ?? []),
);

/**
 * Post REQUEST_TABLE_NAMES to the extension host and return a Promise that
 * resolves with the names array once TABLE_NAMES_RESULT arrives.
 * Falls back to all-null after AI_NAMING_TIMEOUT_MS.
 */
function requestTableNames(snippets: string[]): Promise<Array<string | null>> {
  return new Promise<Array<string | null>>((resolve) => {
    _pendingNamesResolve = resolve;

    getVscodeApi()?.postMessage({
      type: MessageType.REQUEST_TABLE_NAMES,
      tableHtmlSnippets: snippets,
    });

    setTimeout(() => {
      if (_pendingNamesResolve === resolve) {
        _pendingNamesResolve = null;
        resolve(snippets.map(() => null));
      }
    }, AI_NAMING_TIMEOUT_MS);
  });
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Check whether the event target is inside an embedded editor (e.g. mermaid source overlay)
 * that should handle its own clipboard events.
 */
function isEmbeddedEditorTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  if (
    target.closest(
      ".mermaid-source-overlay, .ofk-source-overlay, .code-block-editor",
    )
  )
    return true;
  if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return true;
  if (target.closest(".overlay, .link-dialog-popover")) return true;
  return false;
}

/** A single bare URL with a scheme (or `www.`), no whitespace. */
const BARE_URL_RE = /^(?:(?:https?|ftp):\/\/|mailto:|www\.)\S+$/i;

/**
 * When the clipboard holds one bare URL and the selection is a non-empty
 * TextSelection outside code, return the href to link the selection with.
 */
function getLinkOverSelectionHref(
  editor: Editor,
  clipboardData: DataTransfer,
): string | null {
  const { selection, schema } = editor.state;
  if (!(selection instanceof TextSelection) || selection.empty) return null;
  if (!schema.marks.link) return null;

  const text = (clipboardData.getData("text/plain") || "").trim();
  if (!BARE_URL_RE.test(text) || !shouldAutoLink(text)) return null;

  const { $from, from, to } = selection;
  if ($from.parent.type.spec.code || selection.$to.parent.type.spec.code) {
    return null;
  }
  const codeMark = schema.marks.code;
  if (codeMark && editor.state.doc.rangeHasMark(from, to, codeMark)) {
    return null;
  }

  return /^www\./i.test(text) ? `https://${text}` : text;
}

/**
 * Extract all absolute http/https img src URLs from an HTML string.
 * Used before stripping img tags so we can queue each for upload.
 */
function extractImgUrls(html: string): string[] {
  const urls: string[] = [];
  const pattern = /<img\b[^>]*\bsrc="(https?:\/\/[^"]+)"[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    urls.push(match[1]);
  }
  return urls;
}

/**
 * Remove all <img> elements from an HTML string.
 * Called before inserting web-pasted HTML to prevent double-insert when
 * the same images are queued for local upload via queueImageFromUrl.
 */
function stripImgTags(html: string): string {
  return html.replace(/<img\b[^>]*>/gi, "");
}

// ── Async paste helpers ───────────────────────────────────────────────────────

/** Insert a markdown string into the editor, handling img URL upload side-effects. */
function insertMarkdownWithImages(
  editor: Editor,
  markdown: string,
  plainTextFallback?: string,
): void {
  // If the markdown contains img-from-URL references, check original HTML
  // (already stripped before this call — nothing to queue here).
  reportPasteOutcome(
    insertPastedContent(
      editor,
      markdown,
      { contentType: "markdown" },
      plainTextFallback,
    ),
  );
}

/**
 * Tell the user when pasted content could not be inserted as converted.
 *
 * `repaired` is silent: structure (headings, lists, links, images, tables) is
 * preserved, so there is nothing the user needs to act on. The two lossy
 * outcomes are always surfaced — silently stripping formatting is worse than
 * the crash this replaced. The webview has no toast of its own; feedback goes
 * to the host (DESIGN.md §8.6).
 */
function reportPasteOutcome(outcome: PasteInsertOutcome): void {
  if (outcome === "inserted" || outcome === "repaired") return;

  const api = getVscodeApi();
  if (outcome === "plainText") {
    api?.postMessage({
      type: MessageType.SHOW_INFO,
      message:
        "This content couldn't be converted for the editor, so it was pasted as plain text without formatting.",
    });
    return;
  }

  api?.postMessage({
    type: MessageType.SHOW_ERROR,
    message: "Nothing could be pasted — the clipboard content wasn't usable.",
  });
}

/**
 * Async path: request AI names for nested tables, then convert + insert.
 * Called only when _aiNameExtractedTables is true and nested tables are present.
 * `event.preventDefault()` must already have been called before this is invoked.
 */
async function handlePasteWithAiNaming(
  editor: Editor,
  html: string,
): Promise<void> {
  const snippets = collectNestedTableSnippets(html);

  const names: Array<string | null> =
    snippets.length > 0 ? await requestTableNames(snippets) : [];

  let markdown: string | undefined;
  try {
    markdown = htmlToMarkdown(html, {
      extractNestedTables: true,
      tableNames: names,
    });
  } catch {
    // Fall back to plain conversion without extraction
    try {
      markdown = htmlToMarkdown(html, { extractNestedTables: false });
    } catch {
      // give up silently
    }
  }

  if (markdown) {
    insertMarkdownWithImages(editor, markdown);
  }
}

// ── Main export ───────────────────────────────────────────────────────────────

/**
 * Set up clipboard event handlers (copy/paste) on the document.
 *
 * @param getEditor - Getter for the current TipTap editor instance.
 * @returns Cleanup function that removes all registered listeners.
 */
export function setupClipboardHandlers(
  getEditor: () => Editor | null,
): () => void {
  const handleCopyAsMarkdown = () => {
    const editor = getEditor();
    if (!editor) return;
    copySelectionAsMarkdown(editor);
  };
  const offCopyAsMarkdown = onExtensionEvent(
    "copyAsMarkdown",
    handleCopyAsMarkdown,
  );

  const pasteHandler = (event: ClipboardEvent) => {
    const editor = getEditor();
    if (!editor || isEmbeddedEditorTarget(event.target)) return;

    const clipboardData = event.clipboardData;
    if (!clipboardData) return;

    // If cursor is inside a code block, handle specially
    if (editor.isActive("codeBlock")) {
      event.preventDefault();

      const plainText = clipboardData.getData("text/plain") || "";

      // Check if pasted content is a fenced code block
      const fenced = parseFencedCode(plainText);
      const codeToInsert = fenced ? fenced.content : plainText;

      // Insert as literal text, replacing the selection. `insertContent` would
      // parse the string as HTML, dropping tags and splitting the block.
      try {
        editor.view.dispatch(
          editor.state.tr.insertText(codeToInsert).scrollIntoView(),
        );
      } catch (error) {
        devLog("⚠️ [Paste] Code-block insertion failed:", error);
        reportPasteOutcome("failed");
      }
      return;
    }

    // ── URL OVER SELECTION ──────────────────────────────────────────────────
    // A single bare URL pasted over selected text links the text instead of
    // replacing it.
    const linkHref = getLinkOverSelectionHref(editor, clipboardData);
    if (linkHref) {
      event.preventDefault();
      editor.chain().focus().setLink({ href: linkHref }).run();
      return;
    }

    // ── COPIED FILE PATH → LINK ─────────────────────────────────────────────
    // "Copy Path" / "Copy Relative Path" from the Explorer paste as a link to
    // the file. Cmd/Ctrl+Shift+V pastes the text as is.
    const pastedPaths = isPlainPasteShortcutRecent()
      ? null
      : getPastedPaths(clipboardData);
    if (pastedPaths) {
      event.preventDefault();
      const pastedText = clipboardData.getData("text/plain");
      void insertPastedPathLinks(editor, pastedPaths).then((inserted) => {
        if (!inserted && !editor.isDestroyed)
          insertPlainText(editor, pastedText);
      });
      return;
    }

    // ── TABLE-INTO-TABLE PASTE ──────────────────────────────────────────────
    // When the cursor is inside a table, intercept paste of table content
    // (HTML or TSV) to fill cells in-place rather than letting TipTap's
    // default handler nest the incoming <table> inside the current cell.
    if (isInsideTable(editor.state)) {
      const htmlContent = clipboardData.getData("text/html");
      const plainContent = clipboardData.getData("text/plain");

      // Rich HTML table: preserve marks (bold, links, inline code, etc.)
      if (htmlContent) {
        const temp = document.createElement("div");
        temp.innerHTML = htmlContent;
        if (temp.querySelector("table")) {
          const fragments = parseHtmlTableToFragments(
            htmlContent,
            editor.state.schema,
          );
          if (fragments) {
            event.preventDefault();
            const tr = pasteRichIntoCells(editor.state, fragments);
            if (tr) editor.view.dispatch(tr);
            return;
          }
        }
      }

      // Plain-text TSV fallback (e.g. paste from Excel with no HTML)
      if (plainContent) {
        const matrix = parseClipboardTable(plainContent);
        if (matrix) {
          event.preventDefault();
          const tr = pasteIntoCells(editor.state, matrix);
          if (tr) editor.view.dispatch(tr);
          return;
        }
      }
    }

    // ── NESTED-TABLE DETECTION ──────────────────────────────────────────────
    const html = clipboardData.getData("text/html");
    const plainText = getPlainText(clipboardData);

    if (html && _extractNestedTables) {
      const tempDiv = document.createElement("div");
      tempDiv.innerHTML = html;
      const hasNested = Array.from(tempDiv.querySelectorAll("table")).some(
        (t) => t.querySelector("table") !== null,
      );

      if (hasNested) {
        // Show info notification regardless of AI naming mode.
        // `SHOW_NOTIFICATION` was never a registered MessageType and no host
        // handler existed for it, so this notice never reached the user.
        getVscodeApi()?.postMessage({
          type: MessageType.SHOW_INFO,
          message:
            "Nested tables detected. Each sub-table has been extracted as a linked section — GFM does not support nested tables.",
        });

        if (
          _aiNameExtractedTables &&
          getAiState().text &&
          isRichHtml(html, plainText)
        ) {
          // Async path — prevent default now (clipboard data captured above),
          // then request AI names and insert once they arrive.
          event.preventDefault();
          void handlePasteWithAiNaming(editor, html);
          return;
        }
      }
    }

    // ── CODE FROM VS CODE ───────────────────────────────────────────────────
    // `vscode-editor-data` names the source language; keep it as a code block.
    const vscodeCode = getVscodeCodeBlock(clipboardData);
    if (vscodeCode && editor.schema.nodes.codeBlock) {
      event.preventDefault();
      reportPasteOutcome(
        insertPastedContent(
          editor,
          {
            type: "codeBlock",
            attrs: { language: vscodeCode.language },
            content: [{ type: "text", text: vscodeCode.code }],
          },
          undefined,
          plainText,
        ),
      );
      return;
    }

    // ── TSV OUTSIDE A TABLE ─────────────────────────────────────────────────
    // Consistent tab-separated rows (and no richer HTML) become a table whose
    // first row is the header.
    if (!(html && isRichHtml(html, plainText)) && editor.schema.nodes.table) {
      const matrix = parseTabSeparatedTable(plainText);
      if (matrix) {
        event.preventDefault();
        reportPasteOutcome(
          insertPastedContent(
            editor,
            renderTableMatrixAsHtml(matrix),
            undefined,
            plainText,
          ),
        );
        return;
      }
    }

    // ── PRIORITY 1: Rich HTML / Markdown / plain text ──
    // Let TipTap's native handlers deal with most content.
    // Our processPasteContent helper only handles image/markdown/html conversions
    // for external content that TipTap doesn't recognize natively.
    const result = processPasteContent(clipboardData, {
      extractNestedTables: _extractNestedTables,
    });

    // Pure image clipboard (no text/html): let imageDragDrop handle it via its
    // paste listener. Do not interfere.
    if (result.isImage && hasOnlyImageContent(clipboardData)) {
      return;
    }

    // If content is raw markdown, use TipTap's Markdown parser for accurate conversion
    if (result.wasConverted && result.content && result.isMarkdown) {
      event.preventDefault();
      insertMarkdownWithImages(editor, result.content, plainText);
      return;
    }

    // If we need to convert content (rich HTML), intercept early
    if (result.wasConverted && result.content && result.isHtml) {
      event.preventDefault();

      // Extract <img src> URLs from the HTML so we can queue them for upload,
      // then strip <img> tags before insertion to prevent double-insert.
      const imgUrls = extractImgUrls(result.content);
      const htmlWithoutImgs =
        imgUrls.length > 0 ? stripImgTags(result.content) : result.content;

      // Insert the HTML content (images removed) — TipTap parses into proper nodes
      reportPasteOutcome(
        insertPastedContent(editor, htmlWithoutImgs, undefined, plainText),
      );

      // Queue each extracted image URL for download + local upload (fire-and-forget)
      for (const url of imgUrls) {
        void queueImageFromUrl(editor, url);
      }
      return;
    }

    // Case 4: Plain text content (not converted, but still needs insertion)
    // When clipboard has plain text that doesn't look like markdown and isn't HTML,
    // insert it directly to prevent silent drops (FR-006: silent text loss is unacceptable).
    // The text is inserted literally (never parsed as HTML): blank lines split
    // paragraphs and single newlines become hard breaks.
    if (result.content && !result.isImage) {
      event.preventDefault();
      // A pasted complete %% comment %% becomes a pill/card immediately, like
      // typed comments, with the same byte-exact Markdown round-trip.
      if (parseObsidianComments(result.content).length > 0) {
        insertMarkdownWithImages(editor, result.content, result.content);
        return;
      }
      const slice = plainTextToSlice(editor.schema, result.content);
      if (slice) {
        try {
          editor.view.dispatch(
            editor.state.tr.replaceSelection(slice).scrollIntoView(),
          );
          return;
        } catch (error) {
          devLog("⚠️ [Paste] Plain-text slice insertion failed:", error);
        }
      }
      reportPasteOutcome(
        insertPastedContent(editor, result.content, undefined, plainText),
      );
      return;
    }
  };

  // Use capture phase to intercept BEFORE TipTap's default handling
  document.addEventListener("paste", pasteHandler, true);
  const stopTrackingPlainPaste = trackPlainPasteShortcut();

  return () => {
    offCopyAsMarkdown();
    stopTrackingPlainPaste();
    document.removeEventListener("paste", pasteHandler, true);
  };
}

import { registerEditorFeature } from "../../core/featureRegistry";

registerEditorFeature("clipboardHandling", {
  onSettings(message) {
    setPasteSettings({
      extractNestedTables: message.pasteExtractNestedTables !== false, // default true
      aiNameExtractedTables: message.pasteAiNameExtractedTables === true,
    });
  },
  onInit(_editor, ctx) {
    return setupClipboardHandlers(ctx.getEditor);
  },
});
