/**
 * Keeps the editor-context state file current (spec 140, ADR 0016): the
 * webview reports its selection, heading path and cursor line; the host
 * writes `editor-context.json` (throttled, leading and trailing) and removes
 * it when the last Flow editor closes.
 */

import * as vscode from "vscode";
import { frontmatterLineCount } from "../../shared/frontmatterLines";
import { MessageType } from "../../shared/messageTypes";
import {
  clearEditorContextState,
  writeEditorContextState,
  type EditorContextInput,
} from "../../services/editorContextState";
import { logWarn } from "../../core/logger";
import type { HostPlugin } from "../hostPlugin";

/** Shortest gap between two writes of the file. */
export const EDITOR_CONTEXT_THROTTLE_MS = 300;

function workspaceRoot(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

interface Reported {
  root: string;
  state: EditorContextInput;
}

/**
 * The last state each open Flow editor reported, keyed by document URI, in
 * recency order (module level: editors of different providers share one file).
 */
const reported = new Map<string, Reported>();
/** Key of the editor whose state the file currently holds. */
let current: string | undefined;
/** Cancels the pending throttled write of every registered handler. */
const cancelers = new Set<() => void>();

async function clearFile(root: string): Promise<void> {
  try {
    await clearEditorContextState(root);
  } catch (err) {
    logWarn(
      "[Flow][EditorContext]",
      `Could not clear the editor context: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/**
 * A Flow editor went away (panel disposed, or its webview said so). The file
 * is removed when it was the last one, and re-written from the most recently
 * active remaining editor when the closed one owned it. Needs no webview
 * message, so a panel torn down without one still clears the state.
 */
export async function releaseEditorContext(key: string): Promise<void> {
  const gone = reported.get(key);
  reported.delete(key);
  const root = gone?.root ?? workspaceRoot();
  if (reported.size === 0) {
    current = undefined;
    for (const cancel of cancelers) cancel();
    if (root) await clearFile(root);
    return;
  }
  if (current !== key) return;
  const [nextKey, next] = [...reported.entries()].pop() as [string, Reported];
  current = nextKey;
  for (const cancel of cancelers) cancel();
  try {
    await writeEditorContextState(next.root, next.state);
  } catch (err) {
    logWarn(
      "[Flow][EditorContext]",
      `Could not write the editor context: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

export const plugin: HostPlugin = {
  register(router) {
    // Per registration: each provider gets its own throttle state.
    let lastWrite = Number.NEGATIVE_INFINITY;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending: { root: string; state: EditorContextInput } | undefined;

    const flush = async (): Promise<void> => {
      timer = undefined;
      const job = pending;
      pending = undefined;
      if (!job) return;
      lastWrite = Date.now();
      try {
        await writeEditorContextState(job.root, job.state);
      } catch (err) {
        logWarn(
          "[Flow][EditorContext]",
          `Could not write the editor context: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    };

    const cancel = (): void => {
      if (timer) clearTimeout(timer);
      timer = undefined;
      pending = undefined;
    };
    cancelers.add(cancel);

    router.register(MessageType.EDITOR_CONTEXT_CHANGED, async (msg, ctx) => {
      const root = workspaceRoot();
      if (!root) return;
      // The webview counts lines in the body; the file also has frontmatter.
      const offset = frontmatterLineCount(ctx.document.getText());
      const key = ctx.document.uri.toString();
      const state: EditorContextInput = {
        file: msg.file ?? ctx.document.uri.fsPath,
        headingPath: msg.headingPath ?? [],
        cursorLine: msg.cursorLine + offset,
        ...(msg.selection
          ? {
              selection: {
                text: msg.selection.text,
                startLine: msg.selection.startLine + offset,
                endLine: msg.selection.endLine + offset,
              },
            }
          : {}),
        ...(msg.block ? { block: msg.block } : {}),
      };
      reported.delete(key); // most recent last
      reported.set(key, { root, state });
      current = key;
      pending = { root, state };
      const wait = EDITOR_CONTEXT_THROTTLE_MS - (Date.now() - lastWrite);
      if (wait <= 0 && !timer) {
        await flush();
      } else if (!timer) {
        timer = setTimeout(
          () => void flush(),
          Math.min(wait, EDITOR_CONTEXT_THROTTLE_MS),
        );
      }
    });

    router.register(MessageType.EDITOR_CONTEXT_CLEARED, async (_msg, ctx) => {
      await releaseEditorContext(ctx.document.uri.toString());
    });
  },
};
