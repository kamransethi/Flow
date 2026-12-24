/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * WikilinkSuggestion Extension
 *
 * Uses @tiptap/suggestion to provide an autocomplete dropdown triggered by [[.
 * - `[[` lists all indexed workspace notes and attachments, ranked by fuzzy
 *   match on title, path, filename and aliases, with a same-folder and recent
 *   note boost.
 * - `[[note#` suggests headings; `[[note#^` suggests block ids.
 * - `[[target|label` keeps the typed label as the inserted alias.
 * - Always offers a Create entry for a non-empty query.
 */

import { Extension } from "@tiptap/core";
import Suggestion, {
  type SuggestionProps,
  type SuggestionKeyDownProps,
} from "@tiptap/suggestion";
import { getIsBroken } from "./WikilinkNode";
import type { WikilinkNote } from "../../shared/types/wikilink";
import { onHostMessage } from "../core/hostMessageRouter";
import { MessageType } from "../../shared/messageTypes";
import {
  SuggestionList,
  type SuggestionItem,
} from "../components/SuggestionList";

// Module-level cache populated by the extension host noteIndex message
let noteCache: WikilinkNote[] = [];
let currentDocumentPath: string | undefined;
const recentSelections: string[] = [];

/** Every indexed document (notes and attachments) is pickable. */
export function pickerNotes(notes: WikilinkNote[]): WikilinkNote[] {
  return notes;
}

export function setWikilinkSuggestionNotes(
  notes: WikilinkNote[],
  documentPath?: string,
): void {
  noteCache = pickerNotes(notes);
  if (documentPath !== undefined) currentDocumentPath = documentPath;
}

// Host message (ADR 0002) — the note index feeds the [[ autocomplete.
onHostMessage(MessageType.NOTE_INDEX, ({ notes, documentPath }) => {
  if (Array.isArray(notes)) setWikilinkSuggestionNotes(notes, documentPath);
});

function dirOf(noteId: string): string {
  const slash = noteId.replace(/\\/g, "/").lastIndexOf("/");
  return slash === -1 ? "" : noteId.slice(0, slash).toLowerCase();
}

function fuzzyScore(haystack: string, needle: string): number {
  const h = haystack.toLowerCase();
  const n = needle.toLowerCase();
  if (!n) return 0;
  if (h === n) return 1000;
  if (h.startsWith(n)) return 800 - Math.min(100, h.length - n.length);
  const idx = h.indexOf(n);
  if (idx !== -1) {
    const boundary = idx === 0 || /[/\s._-]/.test(h[idx - 1]);
    return (
      (boundary ? 600 : 400) -
      Math.min(100, idx * 2) -
      Math.min(50, h.length - n.length)
    );
  }
  let pos = -1;
  let gaps = 0;
  for (const ch of n) {
    const next = h.indexOf(ch, pos + 1);
    if (next === -1) return -1;
    if (pos !== -1) gaps += next - pos - 1;
    pos = next;
  }
  return 200 - Math.min(100, gaps * 3) - Math.min(50, h.length);
}

function noteScore(note: WikilinkNote, query: string): number {
  const stem = note.identifier.split("/").pop() ?? note.identifier;
  let best = -1;
  for (const candidate of [
    note.title,
    note.identifier,
    stem,
    ...note.aliases,
  ]) {
    best = Math.max(best, fuzzyScore(candidate, query));
  }
  if (best < 0) return best;
  if (
    currentDocumentPath &&
    dirOf(note.identifier) === dirOf(currentDocumentPath)
  ) {
    best += 40;
  }
  const recentIndex = recentSelections.lastIndexOf(note.identifier);
  if (recentIndex !== -1) {
    best += Math.max(0, 30 - (recentSelections.length - 1 - recentIndex) * 3);
  }
  return best;
}

/** Rank candidates for a query; empty query keeps the host's order. */
export function rankNotes(
  notes: WikilinkNote[],
  query: string,
  currentPath?: string,
): WikilinkNote[] {
  const lowerQuery = query.toLowerCase().trim();
  if (!lowerQuery) return notes.slice();
  const previousPath = currentDocumentPath;
  if (currentPath !== undefined) currentDocumentPath = currentPath;
  try {
    return notes
      .map((note, index) => ({
        note,
        index,
        score: noteScore(note, lowerQuery),
      }))
      .filter((entry) => entry.score >= 0)
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .map((entry) => entry.note);
  } finally {
    currentDocumentPath = previousPath;
  }
}

function filterNotes(query: string): WikilinkNote[] {
  if (!query.trim()) return noteCache.slice(0, 15);
  return rankNotes(noteCache, query, currentDocumentPath).slice(0, 15);
}

function buildItems(query: string): WikilinkNote[] {
  const pipeIdx = query.indexOf("|");
  const targetQuery = pipeIdx === -1 ? query : query.slice(0, pipeIdx);
  const label = pipeIdx === -1 ? undefined : query.slice(pipeIdx + 1).trim();
  const withLabel = (note: WikilinkNote): WikilinkNote =>
    label !== undefined ? { ...note, label: label || undefined } : note;
  const hashIdx = targetQuery.indexOf("#");

  if (hashIdx !== -1) {
    const noteQuery = targetQuery.slice(0, hashIdx);
    const fragmentQuery = targetQuery
      .slice(hashIdx + 1)
      .toLowerCase()
      .trim();
    const matchedNotes = noteQuery
      ? rankNotes(noteCache, noteQuery, currentDocumentPath).slice(0, 3)
      : noteCache.slice(0, 3);

    const items: WikilinkNote[] = [];
    if (fragmentQuery.startsWith("^")) {
      const blockQuery = fragmentQuery.slice(1);
      for (const note of matchedNotes) {
        const blocks = (note.blocks ?? [])
          .filter(
            (block) => !blockQuery || block.toLowerCase().includes(blockQuery),
          )
          .slice(0, 8);
        for (const block of blocks) {
          items.push({
            identifier: `${note.identifier}#^${block}`,
            title: `^${block}`,
            fsPath: note.fsPath,
            aliases: [],
            sections: [],
          });
        }
      }
    } else {
      for (const note of matchedNotes) {
        const sections = fragmentQuery
          ? note.sections.filter((s) =>
              s.label.toLowerCase().includes(fragmentQuery),
            )
          : note.sections;
        for (const section of sections.slice(0, 8)) {
          items.push({
            identifier: `${note.identifier}#${section.label}`,
            title: section.label,
            fsPath: note.fsPath,
            aliases: [],
            sections: [],
          });
        }
      }
    }
    return items.slice(0, 15).map(withLabel);
  }

  const matches = filterNotes(targetQuery);
  const items = matches.map(withLabel);
  if (targetQuery.trim()) {
    const create: WikilinkNote = withLabel({
      identifier: targetQuery.trim(),
      title: `Create: [[${targetQuery.trim()}]]`,
      fsPath: "",
      aliases: [],
      sections: [],
    });
    if (items.length >= 15) items.splice(14, 1);
    items.push(create);
  }
  return items.slice(0, 15);
}

function noteToSuggestionItem(note: WikilinkNote): SuggestionItem {
  const isCreate = note.title.startsWith("Create:");
  const isBlock = note.identifier.includes("#^");
  const isHeading = note.identifier.includes("#") && !isBlock;

  // Truncate path from end to ~80 chars, add ellipsis if longer
  let notePath = "";
  if (!isCreate && !isHeading && !isBlock && note.fsPath) {
    const MAX_PATH_LEN = 80;
    if (note.fsPath.length > MAX_PATH_LEN) {
      notePath = "…" + note.fsPath.slice(-MAX_PATH_LEN);
    } else {
      notePath = note.fsPath;
    }
  }

  return {
    title: note.title,
    description: isCreate
      ? ""
      : isBlock
        ? `block in [[${note.identifier.split("#")[0]}]]`
        : isHeading
          ? `# in [[${note.identifier.split("#")[0]}]]`
          : note.identifier !== note.title
            ? note.identifier
            : "",
    icon: "",
    path: notePath || undefined,
    _note: note,
  };
}

// ---------------------------------------------------------------------------
// Extension
// ---------------------------------------------------------------------------

export const WikilinkSuggestion = Extension.create({
  name: "wikilinkSuggestion",

  addProseMirrorPlugins() {
    return [
      Suggestion<WikilinkNote>({
        editor: this.editor,

        char: "[[",
        allowSpaces: true,

        // Only activate when preceded by whitespace, start-of-line, or nothing
        allowedPrefixes: null,

        items: ({ query }) => buildItems(query),

        command: ({ editor, range, props: note }) => {
          const { identifier } = note;
          if (!note.title.startsWith("Create:")) {
            const old = recentSelections.indexOf(identifier);
            if (old !== -1) recentSelections.splice(old, 1);
            recentSelections.push(identifier);
          }
          // `![[` leaves the `!` before the suggestion range; consume it and
          // insert an embedded node so typing embeds works like Markdown.
          const before =
            editor.state?.doc?.textBetween?.(
              Math.max(0, range.from - 1),
              range.from,
            ) ?? "";
          const embedded = before === "!";
          const deleteRange = embedded
            ? { from: range.from - 1, to: range.to }
            : range;
          editor
            .chain()
            .focus()
            .deleteRange(deleteRange)
            .insertContent({
              type: "wikilink",
              attrs: {
                identifier,
                alias: note.label ?? "",
                broken: getIsBroken(identifier),
                embedded,
              },
            })
            .run();
        },

        render: () => {
          let suggestionList: SuggestionList | null = null;
          let currentCommand: ((note: WikilinkNote) => void) | null = null;

          return {
            onStart(props: SuggestionProps<WikilinkNote>) {
              currentCommand = (note: WikilinkNote) => props.command(note);
              suggestionList = new SuggestionList((item) => {
                const note = (item as { _note: WikilinkNote })._note;
                currentCommand?.(note);
              });
              suggestionList.mount({
                items: props.items.map(noteToSuggestionItem),
                clientRect: props.clientRect,
                editor: props.editor,
              });
            },

            onUpdate(props: SuggestionProps<WikilinkNote>) {
              currentCommand = (note: WikilinkNote) => props.command(note);
              suggestionList?.update({
                items: props.items.map(noteToSuggestionItem),
                clientRect: props.clientRect,
              });
            },

            onKeyDown({ event }: SuggestionKeyDownProps): boolean {
              return suggestionList?.handleKeyDown(event) ?? false;
            },

            onExit() {
              suggestionList?.destroy();
              suggestionList = null;
              currentCommand = null;
            },
          };
        },
      }),
    ];
  },
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "wikilinkSuggestion",
  build(_ctx) {
    return WikilinkSuggestion;
  },
};
