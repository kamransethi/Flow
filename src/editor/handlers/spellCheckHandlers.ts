/**
 * spellCheckHandlers.ts — Extension host handler for spell check requests.
 *
 * The webview sends SPELL_CHECK_REQUEST with plain-text segments (already
 * stripped of code blocks and frontmatter) plus the ProseMirror start position
 * of each segment. This handler runs nspell and returns SPELL_CHECK_RESULTS
 * containing {from, to, word} ranges ready for TipTap decoration.
 */

import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import type { HandlerContext, MessageRouter } from "../messageRouter";
import { getExtensionConfig, SECTION } from "../../config/extensionConfig";
import {
  checkSegments,
  addWordToSpeller,
  ignoreWordForSession,
  type TextSegment,
} from "../../features/spellcheck/spellChecker";

export function registerSpellCheckHandlers(router: MessageRouter): void {
  router.register(MessageType.SPELL_CHECK_REQUEST, handleSpellCheckRequest);
  router.register(MessageType.SPELL_CHECK_ADD_WORD, handleAddWord);
  router.register(MessageType.SPELL_CHECK_IGNORE_WORD, handleIgnoreWord);
}

async function handleSpellCheckRequest(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const cfg = getExtensionConfig();
  const enabled = cfg.spellCheckEnabled;

  if (!enabled) {
    ctx.webview.postMessage({
      type: MessageType.SPELL_CHECK_RESULTS,
      errors: [],
    });
    return;
  }

  const segments = (message.segments ?? []) as TextSegment[];

  try {
    const errors = await checkSegments(segments, {
      camelCase: cfg.spellCheckIgnoreCamelCase,
      wordsWithDigits: cfg.spellCheckIgnoreWordsWithDigits,
      allCaps: cfg.spellCheckIgnoreAllCaps,
    });
    ctx.webview.postMessage({
      type: MessageType.SPELL_CHECK_RESULTS,
      errors,
    });
  } catch {
    // Dictionary init failure — return empty results silently.
    ctx.webview.postMessage({
      type: MessageType.SPELL_CHECK_RESULTS,
      errors: [],
    });
  }
}

async function handleAddWord(
  message: { type: string; [key: string]: unknown },
  _ctx: HandlerContext,
): Promise<void> {
  const word = message.word as string;
  if (!word) return;

  await addWordToSpeller(word);

  const current = getExtensionConfig().spellCheckUserDictionary;
  if (!current.includes(word)) {
    await vscode.workspace
      .getConfiguration(SECTION)
      .update(
        "spellCheck.userDictionary",
        [...current, word],
        vscode.ConfigurationTarget.Global,
      );
  }
}

function handleIgnoreWord(
  message: { type: string; [key: string]: unknown },
  _ctx: HandlerContext,
): void {
  const word = message.word as string;
  if (!word) return;
  ignoreWordForSession(word);
}

// HostPlugin manifest — delegates to the existing register function above.
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router, _ctx) {
    registerSpellCheckHandlers(router);
  },
};
