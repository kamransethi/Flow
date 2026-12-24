/**
 * Paste of "Copy Path" / "Copy Relative Path" text as links. The webview can't
 * touch the filesystem, so the host decides which pasted lines are real files
 * (`RESOLVE_PASTED_PATHS`) and this module turns the answer into content.
 */

import type { Editor } from "@tiptap/core";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { parsePastedPathList } from "../../shared/pastedPaths";
import { escapeHtml } from "./escapeHtml";
import { plainTextToSlice } from "./pasteHandler";

type PastedLink = { relativePath: string; text: string };

/** The host may copy an out-of-workspace file, so allow for a slow reply. */
const RESOLVE_TIMEOUT_MS = 10000;

/** How long after Cmd/Ctrl+Shift+V a paste event still counts as "plain". */
const PLAIN_PASTE_WINDOW_MS = 1000;

let nextRequestId = 0;
let lastPlainPasteShortcutAt = 0;

/**
 * A paste event doesn't say whether Shift was held, so remember the
 * Cmd/Ctrl+Shift+V keydown that precedes it.
 */
export function trackPlainPasteShortcut(): () => void {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (
      (event.metaKey || event.ctrlKey) &&
      event.shiftKey &&
      event.key.toLowerCase() === "v"
    ) {
      lastPlainPasteShortcutAt = Date.now();
    }
  };
  document.addEventListener("keydown", onKeyDown, true);
  return () => document.removeEventListener("keydown", onKeyDown, true);
}

export function isPlainPasteShortcutRecent(): boolean {
  return Date.now() - lastPlainPasteShortcutAt < PLAIN_PASTE_WINDOW_MS;
}

/**
 * The pasted paths when the clipboard holds only plain text that looks like a
 * path list (what "Copy Path" produces), else null.
 */
export function getPastedPaths(clipboardData: DataTransfer): string[] | null {
  if (clipboardData.getData("text/html") || clipboardData.files.length > 0) {
    return null;
  }
  return parsePastedPathList(clipboardData.getData("text/plain"));
}

function resolvePaths(paths: string[]): Promise<Array<PastedLink | null>> {
  const requestId = `pasted-paths-${++nextRequestId}`;
  return new Promise((resolve) => {
    const finish = (links: Array<PastedLink | null>): void => {
      window.removeEventListener("message", onReply);
      clearTimeout(timer);
      resolve(links);
    };
    const onReply = (event: MessageEvent): void => {
      const msg = event.data as
        { type?: string; requestId?: unknown; links?: unknown } | undefined;
      if (msg?.type !== MessageType.PASTED_PATHS_RESOLVED) return;
      if (msg.requestId !== requestId) return;
      finish(
        Array.isArray(msg.links)
          ? (msg.links as Array<PastedLink | null>)
          : paths.map(() => null),
      );
    };
    const timer = setTimeout(
      () => finish(paths.map(() => null)),
      RESOLVE_TIMEOUT_MS,
    );
    window.addEventListener("message", onReply);
    postTypedMessage(MessageType.RESOLVE_PASTED_PATHS, { requestId, paths });
  });
}

function linkHtml(link: PastedLink): string {
  return `<a href="${escapeHtml(link.relativePath)}">${escapeHtml(link.text)}</a>`;
}

/** One link inline, or a bullet list when several paths were pasted. */
export function buildPastedLinksHtml(
  paths: string[],
  links: Array<PastedLink | null>,
): string | null {
  if (!links.some((link) => link)) return null;
  if (paths.length === 1) return linkHtml(links[0] as PastedLink);
  const items = paths.map((value, index) => {
    const link = links[index];
    return `<li><p>${link ? linkHtml(link) : escapeHtml(value)}</p></li>`;
  });
  return `<ul>${items.join("")}</ul>`;
}

/** Inserts text literally (never parsed as HTML or Markdown). */
export function insertPlainText(editor: Editor, text: string): void {
  const slice = plainTextToSlice(editor.schema, text);
  const tr = slice
    ? editor.state.tr.replaceSelection(slice)
    : editor.state.tr.insertText(text);
  editor.view.dispatch(tr.scrollIntoView());
}

/**
 * Resolves `paths` through the host and inserts links at the selection.
 * Returns false, inserting nothing, when none of them is a linkable file.
 */
export async function insertPastedPathLinks(
  editor: Editor,
  paths: string[],
): Promise<boolean> {
  const links = await resolvePaths(paths);
  const html = buildPastedLinksHtml(paths, links);
  if (!html || editor.isDestroyed) return false;
  editor.chain().focus().insertContent(html).run();
  return true;
}
