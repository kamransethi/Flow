/**
 * spellCheck.ts — TipTap extension for inline spell-check decorations.
 *
 * Data flow:
 *   1. On document change (debounced 750 ms), walk the ProseMirror doc and
 *      extract plain-text segments, skipping code blocks, inline code,
 *      frontmatter, and HTML comments. Each segment carries its PM start pos.
 *   2. Send SPELL_CHECK_REQUEST to the extension host.
 *   3. On SPELL_CHECK_RESULTS the host replies with {from, to, word} pairs.
 *      handleSpellCheckResults() (called by messageHandler.ts) stores them and
 *      fires a CustomEvent that the PM plugin view picks up, dispatching a
 *      metadata transaction so the plugin can rebuild its DecorationSet.
 *
 * Enabling / disabling is controlled by setSpellCheckEnabled(), called from
 * applyWebviewSettings() in editor.ts when SETTINGS_UPDATE arrives.
 * When disabled all decorations are cleared immediately.
 */

import {
  emitExtensionEvent,
  onExtensionEvent,
} from "../core/extensionEventBus";
import { Decoration, Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { onHostMessage } from "../core/hostMessageRouter";
import { debounce, type Cancellable } from "../utils/debounce";

// ── Types ─────────────────────────────────────────────────────────────────────

interface SpellError {
  from: number;
  to: number;
  word: string;
  suggestions: string[];
}

interface TextSegment {
  text: string;
  pmFrom: number;
}

// ── Nodes / marks to skip during text extraction ──────────────────────────────

const SKIP_NODE_TYPES = new Set([
  "codeBlock",
  "htmlComment",
  "htmlCommentInline",
  "obsidianCommentInline",
  "obsidianCommentBlock",
  "mermaid",
  "ofk",
  "drawio",
]);

// ── Text segment extraction ───────────────────────────────────────────────────

function extractSegments(doc: ProseMirrorNode): TextSegment[] {
  const segments: TextSegment[] = [];

  doc.descendants((node, pos) => {
    if (SKIP_NODE_TYPES.has(node.type.name)) return false;

    if (node.isText && node.text) {
      const hasCodeMark = node.marks.some((m) => m.type.name === "code");
      if (hasCodeMark) return true;

      // Skip bare URLs rendered as link text (e.g. autolinked https://…)
      const hasLinkMark = node.marks.some((m) => m.type.name === "link");
      if (hasLinkMark && /^https?:\/\//.test(node.text)) return true;

      segments.push({ text: node.text, pmFrom: pos });
    }

    return true;
  });

  return segments;
}

// ── ProseMirror plugin ────────────────────────────────────────────────────────

function buildDecorations(errors: SpellError[]): Decoration[] {
  return errors.map((e) =>
    Decoration.Inline(e.from, e.to, {
      class: "spell-error",
      "data-spell-word": e.word,
    }),
  );
}

// ── Pending result store ──────────────────────────────────────────────────────
// The message handler calls handleSpellCheckResults(); the plugin picks it up
// via a CustomEvent → dispatch cycle so we never touch view state directly.

let currentErrors: SpellError[] = [];

// Suggestions map updated on each result batch; used by context menus synchronously
const suggestionsMap = new Map<string, string[]>();

/** Applies a SPELL_CHECK_RESULTS batch (registered below, ADR 0002). */
export function handleSpellCheckResults(errors: SpellError[]): void {
  suggestionsMap.clear();
  for (const e of errors) {
    if (e.suggestions.length > 0) {
      suggestionsMap.set(e.word, e.suggestions);
    }
  }
  currentErrors = errors;
  emitExtensionEvent("spellcheck:results");
}

onHostMessage(MessageType.SPELL_CHECK_RESULTS, ({ errors }) =>
  handleSpellCheckResults(errors ?? []),
);

/** Return suggestions for a misspelled word, or [] if unknown. */
export function getSpellSuggestions(word: string): string[] {
  return suggestionsMap.get(word) ?? [];
}

// ── Module state ──────────────────────────────────────────────────────────────

let spellCheckEnabled = true;
const DEBOUNCE_MS = 750;

type DispatchFn = (tr: import("@tiptap/pm/state").Transaction) => void;
let editorDispatch: DispatchFn | null = null;

/** Debounced spell-check sender; created when the extension is first used. */
let debouncedSpellCheck: ((() => void) & Cancellable) | null = null;

/** Immediate (non-debounced) trigger stored so setSpellCheckEnabled can fire a check. */
let triggerCheck: (() => void) | null = null;

// ── TipTap Extension ──────────────────────────────────────────────────────────

export const SpellCheck = Extension.create({
  name: "spellCheck",

  addProseMirrorPlugins() {
    const plugin = new Plugin({
      view(editorView) {
        editorDispatch = editorView.dispatch.bind(editorView);

        const onResults = () => {
          if (!editorDispatch) return;
          const tr = editorView.state.tr.setMeta("spellcheck:apply", true);
          editorDispatch(tr);
        };

        const offResults = onExtensionEvent("spellcheck:results", onResults);

        return {
          destroy() {
            offResults();
            editorDispatch = null;
            debouncedSpellCheck?.cancel();
            debouncedSpellCheck = null;
          },
        };
      },
    });

    return [plugin];
  },

  addDecorations() {
    return {
      create: () => buildDecorations(currentErrors),
      shouldUpdate: ({ tr }) =>
        tr.docChanged || tr.getMeta("spellcheck:apply") === true,
    };
  },

  onCreate() {
    const editor = this.editor;
    const sendCheck = () => {
      const segments = extractSegments(editor.state.doc);
      if (segments.length === 0) return;
      postTypedMessage(MessageType.SPELL_CHECK_REQUEST, { segments });
    };

    if (!debouncedSpellCheck) {
      debouncedSpellCheck = debounce(sendCheck, DEBOUNCE_MS);
    }
    triggerCheck = sendCheck;

    if (spellCheckEnabled) {
      debouncedSpellCheck();
    }
  },

  onUpdate() {
    if (!spellCheckEnabled) return;

    if (!debouncedSpellCheck) {
      const editor = this.editor;
      const sendCheck = () => {
        const segments = extractSegments(editor.state.doc);
        if (segments.length === 0) return;
        postTypedMessage(MessageType.SPELL_CHECK_REQUEST, { segments });
      };
      debouncedSpellCheck = debounce(sendCheck, DEBOUNCE_MS);
      triggerCheck = sendCheck;
    }

    debouncedSpellCheck();
  },
});

// ── Public API used by editor.ts ──────────────────────────────────────────────

/**
 * Enable or disable the spell checker.
 * Disabling cancels any pending debounce and immediately clears all decorations.
 */
export function setSpellCheckEnabled(enabled: boolean): void {
  if (spellCheckEnabled === enabled) return;
  spellCheckEnabled = enabled;

  if (!enabled) {
    debouncedSpellCheck?.cancel();
    // Clear decorations by sending an empty result set through the same path.
    currentErrors = [];
    emitExtensionEvent("spellcheck:results");
  } else {
    // Run an immediate check so existing content is decorated without waiting for an edit.
    triggerCheck?.();
  }
}

/**
 * Schedule a spell check pass on the current document.
 * Called by editor.ts after setContent() so initial file content is checked
 * regardless of whether TipTap's onUpdate lifecycle fires.
 */
export function scheduleSpellCheck(): void {
  if (!spellCheckEnabled) return;
  debouncedSpellCheck?.();
}

/**
 * Fire an immediate (non-debounced) spell check pass.
 * Called after "Ignore All" / "Add to Dictionary" so decorations clear right away.
 */
export function triggerImmediateSpellCheck(): void {
  if (!spellCheckEnabled) return;
  triggerCheck?.();
}

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "spellCheck",
  onSettings(message) {
    if (typeof message.spellCheckEnabled === "boolean") {
      setSpellCheckEnabled(message.spellCheckEnabled);
    }
  },
  build(_ctx) {
    return SpellCheck;
  },
};
