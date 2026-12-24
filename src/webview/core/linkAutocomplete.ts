/**
 * Suggestion sources for the link dialog's URL field, which is the shared
 * combobox (`uiDomCombobox.ts`): this document's headings, workspace files
 * (SEARCH_FILES / FILE_SEARCH_RESULTS) and a picked note's headings
 * (GET_FILE_HEADINGS / FILE_HEADINGS_RESULT). Each source returns a promise
 * so it plugs into the combobox's `loadOptions`.
 *
 * Also holds the "actual path" behind the friendly label the field shows
 * (see linkDialog.ts).
 *
 * @module linkAutocomplete
 */

import type { Editor } from "@tiptap/core";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import type { FileLinkCandidate } from "../../shared/payloads/fileLinkPayloads";
import { generateGfmSlug } from "../../shared/headingUtils";
import { getVscodeApi } from "../utils/vscodeApi";
import { buildOutlineFromEditor } from "../utils/outline";
import { nextFileSearchRequestId } from "./fileRequestIds";

// ── Types ───────────────────────────────────────────────────────────

export type LinkMode = "url" | "file" | "headings";

export interface HeadingResult {
  text: string;
  level: number;
  slug: string;
}

/** A file search row: name, document-relative path, group and linked flag. */
export type FileResult = FileLinkCandidate;

// ── Resolved path state ─────────────────────────────────────────────

/** Actual resolved path stored internally (slug, file path, etc). */
let actualLinkPath: string | null = null;
/** The base file path before heading append. */
let selectedFilePath: string | null = null;

export function getActualLinkPath(): string | null {
  return actualLinkPath;
}

export function setActualLinkPath(value: string | null): void {
  actualLinkPath = value;
}

export function setSelectedFilePath(value: string | null): void {
  selectedFilePath = value;
}

export function getSelectedFilePath(): string | null {
  return selectedFilePath;
}

// ── This document's headings ────────────────────────────────────────

const MAX_HEADINGS = 20;

/** Headings of the open document matching `query` (text or slug), at most 20. */
export function documentHeadings(
  editor: Editor,
  query: string,
): HeadingResult[] {
  const existingSlugs = new Set<string>();
  const all = buildOutlineFromEditor(editor).map((entry) => ({
    text: entry.text,
    level: entry.level,
    slug: generateGfmSlug(entry.text, existingSlugs),
  }));
  const q = query.trim().toLowerCase();
  const filtered = q
    ? all.filter((h) => h.text.toLowerCase().includes(q) || h.slug.includes(q))
    : all;
  return filtered.slice(0, MAX_HEADINGS);
}

// ── Host round trips ────────────────────────────────────────────────

const pendingSearches = new Map<
  number,
  { resolve: (files: FileResult[]) => void; reject: (e: Error) => void }
>();
let listening = false;

function ensureSearchListener(): void {
  if (listening) return;
  listening = true;
  window.addEventListener("message", (event: MessageEvent) => {
    const msg = event.data as {
      type?: string;
      requestId?: number;
      results?: FileResult[];
      error?: string;
    };
    if (msg?.type !== MessageType.FILE_SEARCH_RESULTS) return;
    if (typeof msg.requestId !== "number") return;
    const pending = pendingSearches.get(msg.requestId);
    if (!pending) return;
    pendingSearches.delete(msg.requestId);
    if (msg.error) pending.reject(new Error(msg.error));
    else pending.resolve(msg.results ?? []);
  });
}

/** Workspace files matching `query`, searched by the host. */
export function searchWorkspaceFiles(query: string): Promise<FileResult[]> {
  ensureSearchListener();
  const requestId = nextFileSearchRequestId();
  return new Promise((resolve, reject) => {
    pendingSearches.set(requestId, { resolve, reject });
    postTypedMessage(MessageType.SEARCH_FILES, {
      query: query.trim(),
      requestId,
      mode: "fileLink",
    });
  });
}

let fileHeadingsSeq = 0;
let pendingHeadings: {
  requestId: number;
  resolve: (headings: HeadingResult[]) => void;
} | null = null;

/** Headings of another note, read by the host. */
export function requestFileHeadings(
  filePath: string,
): Promise<HeadingResult[]> {
  const requestId = ++fileHeadingsSeq;
  pendingHeadings?.resolve([]);
  return new Promise((resolve) => {
    pendingHeadings = { requestId, resolve };
    getVscodeApi()?.postMessage({
      type: MessageType.GET_FILE_HEADINGS,
      filePath,
      requestId,
    });
  });
}

/** FILE_HEADINGS_RESULT from the host; stale replies are ignored. */
export function resolveFileHeadings(
  headings: HeadingResult[],
  requestId: number,
): void {
  if (!pendingHeadings || pendingHeadings.requestId !== requestId) return;
  const { resolve } = pendingHeadings;
  pendingHeadings = null;
  resolve(headings);
}

// ── Cleanup ─────────────────────────────────────────────────────────

/** Forget the resolved path and settle any request still in flight. */
export function resetAutocompleteState(): void {
  actualLinkPath = null;
  selectedFilePath = null;
  for (const pending of pendingSearches.values()) pending.resolve([]);
  pendingSearches.clear();
  pendingHeadings?.resolve([]);
  pendingHeadings = null;
}
