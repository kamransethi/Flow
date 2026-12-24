/**
 * Spell Check Test Harness for Playwright
 *
 * Initializes a TipTap editor with the SpellCheck extension and a fake vscode
 * API that intercepts messages to simulate the extension host.
 *
 * The fake host maintains in-memory sets for ignored/added words.
 * Only words in KNOWN_MISSPELLINGS are flagged as errors. When a word is
 * ignored or added, the next SPELL_CHECK_REQUEST omits it from the results.
 *
 * Exposed API:
 *   window.editorAPI.setMarkdown(md: string): void
 *   window.editorAPI.isReady(): boolean
 *   window.editorAPI.ignoreWord(word: string): void   — simulates context menu "Ignore All"
 *   window.editorAPI.addWord(word: string): void       — simulates context menu "Add to Dictionary"
 *   window.editorAPI.getCapturedMessages(): unknown[]
 *   window.editorAPI.clearMessages(): void
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Paragraph from "@tiptap/extension-paragraph";
import {
  SpellCheck,
  handleSpellCheckResults,
  triggerImmediateSpellCheck,
} from "../../../webview/extensions/spellCheck";
import { MessageType, postTypedMessage } from "../../../shared/messageTypes";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface SpellError {
  from: number;
  to: number;
  word: string;
  suggestions: string[];
}

// ---------------------------------------------------------------------------
// Words the fake host will flag as misspelled
// ---------------------------------------------------------------------------

const KNOWN_MISSPELLINGS = new Set([
  "misspeled",
  "wrng",
  "tset",
  "beleive",
  "recieve",
]);

// ---------------------------------------------------------------------------
// Fake extension host state
// ---------------------------------------------------------------------------

const capturedMessages: unknown[] = [];
const ignoredWords = new Set<string>();
const addedWords = new Set<string>();

function isBadWord(word: string): boolean {
  const lower = word.toLowerCase();
  return (
    KNOWN_MISSPELLINGS.has(lower) &&
    !ignoredWords.has(lower) &&
    !addedWords.has(lower)
  );
}

const WORD_RE = /[a-zA-Z]+(?:'[a-zA-Z]+)*/g;

function computeErrors(
  segments: Array<{ text: string; pmFrom: number }>,
): SpellError[] {
  const errors: SpellError[] = [];
  for (const { text, pmFrom } of segments) {
    WORD_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = WORD_RE.exec(text)) !== null) {
      const word = match[0];
      if (word.length <= 2) continue;
      if (isBadWord(word)) {
        errors.push({
          from: pmFrom + match.index,
          to: pmFrom + match.index + word.length,
          word,
          suggestions: ["suggestion1", "suggestion2"],
        });
      }
    }
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Fake vscode API — must be set BEFORE the editor initialises so
// postTypedMessage picks it up when SpellCheck.onCreate fires.
// ---------------------------------------------------------------------------

(window as unknown as Record<string, unknown>).vscode = {
  postMessage(msg: unknown): void {
    capturedMessages.push(msg);
    const m = msg as Record<string, unknown>;

    if (m.type === MessageType.SPELL_CHECK_REQUEST) {
      const segments = (m.segments ?? []) as Array<{
        text: string;
        pmFrom: number;
      }>;
      setTimeout(() => handleSpellCheckResults(computeErrors(segments)), 0);
    }

    if (m.type === MessageType.SPELL_CHECK_IGNORE_WORD) {
      ignoredWords.add((m.word as string).toLowerCase());
    }

    if (m.type === MessageType.SPELL_CHECK_ADD_WORD) {
      addedWords.add((m.word as string).toLowerCase());
    }
  },
};

// ---------------------------------------------------------------------------
// Editor initialisation
// ---------------------------------------------------------------------------

const mountEl = document.getElementById("editor")!;
let ready = false;

const editor = new Editor({
  element: mountEl,
  extensions: [
    StarterKit.configure({ paragraph: false }),
    Paragraph,
    SpellCheck,
  ],
  content: "",
  onCreate() {
    ready = true;
  },
});

// ---------------------------------------------------------------------------
// Public API exposed to Playwright
// ---------------------------------------------------------------------------

(window as unknown as Record<string, unknown>).editorAPI = {
  isReady(): boolean {
    return ready;
  },

  setMarkdown(md: string): void {
    editor.commands.setContent(md, { emitUpdate: false });
  },

  /**
   * Simulates clicking "Ignore All" in the context menu:
   * posts SPELL_CHECK_IGNORE_WORD (fake host adds to ignoredWords) then fires
   * an immediate re-check so decorations refresh without waiting for a keypress.
   */
  ignoreWord(word: string): void {
    postTypedMessage(MessageType.SPELL_CHECK_IGNORE_WORD, { word });
    triggerImmediateSpellCheck();
  },

  /**
   * Simulates clicking "Add to Dictionary" in the context menu:
   * posts SPELL_CHECK_ADD_WORD (fake host adds to addedWords) then fires
   * an immediate re-check so decorations refresh without waiting for a keypress.
   */
  addWord(word: string): void {
    postTypedMessage(MessageType.SPELL_CHECK_ADD_WORD, { word });
    triggerImmediateSpellCheck();
  },

  getCapturedMessages(): unknown[] {
    return [...capturedMessages];
  },

  clearMessages(): void {
    capturedMessages.length = 0;
  },
};
