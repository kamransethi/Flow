/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * WikilinkNode Extension
 *
 * TipTap inline node for rendering [[wikilinks]] with:
 * - Input rules for [[text]] conversion
 * - Paste rules for clipboard wikilinks
 * - Visual distinction between valid (blue) and broken (red) links
 * - Click handler to open the linked note
 */

import { Node, InputRule, PasteRule } from "@tiptap/core";
import type { Decoration } from "@tiptap/pm/view";
import { createIcon } from "../core/uiDomButtons";
import {
  createDocumentEmbedCard,
  wantsEmbedCard,
  wikilinkEmbedDecorations,
} from "./wikilinkEmbedCard";
import { createWikilinkClickHandler } from "../features/linkPopover";
import { emitExtensionEvent } from "../core/extensionEventBus";
import { debounce } from "../utils/debounce";
import {
  cancelLinkDismiss,
  clearLinkHoverId,
  scheduleLinkDismiss,
  setLinkHover,
} from "../core/hoverState";
import { onHostMessage } from "../core/hostMessageRouter";
import { MessageType } from "../../shared/messageTypes";
import type { WikilinkNote } from "../../shared/types/wikilink";
import {
  buildNoteIndex,
  resolveNote,
  type NoteIndex,
} from "../../shared/noteResolution";
import {
  parseWikilinkInner,
  parseWikilink,
  splitWikilinkIdentifier,
} from "../../shared/wikilinkSyntax";
import { generateGfmSlug, generateLegacySlug } from "../../shared/headingUtils";

// Module-level note index — resolved with the shared rule the host and the
// AI tools use (src/shared/noteResolution.ts), so the editor shows the same
// verdict the index reaches. null until the first NOTE_INDEX arrives.
let noteIndex: NoteIndex | null = null;
// The open document's vault-relative path: breaks ties between same-named
// notes exactly as navigation does (nearest wins).
let currentDocumentPath: string | undefined;
// Maps note identifier and basename (lowercase) → display title
let noteTitleMap: Map<string, string> = new Map();
// Heading text/slugs per note path (lowercase) from NOTE_INDEX sections.
const noteHeadingsByPath = new Map<
  string,
  { labels: Set<string>; slugs: Set<string> }
>();
const noteBlocksByPath = new Map<string, Set<string>>();
// Callback fired when the index changes so NodeViews can re-render
let noteIndexChangeCallback: (() => void) | null = null;

export type WikilinkState = "loading" | "valid" | "broken" | "ambiguous";

// Document embed cards (`![[doc]]` alone in a paragraph) re-read their title
// and state through these when the note index changes.
const cardRefreshers = new Map<HTMLElement, () => void>();

function wikilinkClass(state: WikilinkState, embedded: boolean): string {
  return `wikilink wikilink-${state}${embedded ? " wikilink-embedded" : ""}`;
}

/** Chip text; an inline embed gets the 12px `file` icon before it. */
function setChipLabel(el: HTMLElement, label: string): void {
  el.textContent = label;
  if (el.hasAttribute("data-wikilink-embedded")) {
    el.prepend(createIcon("file", 12));
  }
}

function refreshRenderedWikilinks(): void {
  document.querySelectorAll<HTMLElement>("[data-wikilink]").forEach((el) => {
    const id = el.getAttribute("data-wikilink-id") || "";
    const alias = el.getAttribute("data-wikilink-alias") || "";
    const state = getWikilinkState(id);
    el.className = wikilinkClass(
      state,
      el.hasAttribute("data-wikilink-embedded"),
    );
    el.setAttribute("data-wikilink-state", state);
    setChipLabel(el, alias || getDisplayTitle(id));
  });
  cardRefreshers.forEach((refresh) => refresh());
}

/**
 * Replace the note index. `identifiers` are vault-relative note paths
 * without `.md` ("notes/alpha"); `titles` maps an identifier to its title.
 */
export function setWikilinkNoteIndex(
  identifiers: string[],
  documentPath?: string,
  titles?: Map<string, string>,
  aliases?: Map<string, string[]>,
): void {
  noteIndex =
    identifiers.length > 0
      ? buildNoteIndex(
          identifiers.map((id) => ({
            path: id,
            title: titles?.get(id) ?? "",
            aliases: aliases?.get(id) ?? [],
          })),
        )
      : null;
  currentDocumentPath = documentPath;
  // Refresh all rendered wikilink nodes so loading->valid/broken transitions apply
  refreshRenderedWikilinks();
  noteIndexChangeCallback?.();
}

export function setWikilinkTitleMap(map: Map<string, string>): void {
  noteTitleMap = map;
  // Refresh all wikilink nodes to display updated titles from the new map
  document.querySelectorAll<HTMLElement>("[data-wikilink]").forEach((el) => {
    const id = el.getAttribute("data-wikilink-id") || "";
    const alias = el.getAttribute("data-wikilink-alias") || "";
    setChipLabel(el, alias || getDisplayTitle(id));
  });
  cardRefreshers.forEach((refresh) => refresh());
}

export function registerNoteIndexChangeHandler(cb: () => void): void {
  noteIndexChangeCallback = cb;
}

function resolve(identifier: string) {
  return noteIndex
    ? resolveNote(noteIndex, identifier, currentDocumentPath)
    : null;
}

/** The indexed note title for `identifier`, if the note index has one. */
export function getWikilinkTitle(identifier: string): string | undefined {
  const path = resolve(identifier)?.path;
  return (
    (path ? noteTitleMap.get(path.toLowerCase()) : undefined) ??
    noteTitleMap.get(identifier.toLowerCase())
  );
}

/**
 * Apply a NOTE_INDEX payload: notes are identified by their vault-relative
 * path without `.md`; `documentPath` is the open document.
 */
function applyNoteIndex(notes: WikilinkNote[], documentPath?: string): void {
  const titleMap = new Map<string, string>();
  noteHeadingsByPath.clear();
  noteBlocksByPath.clear();
  for (const note of notes) {
    titleMap.set(note.identifier.toLowerCase(), note.title || note.identifier);
    const parts = note.identifier.split("/");
    if (parts.length > 1 && parts[parts.length - 1]) {
      titleMap.set(
        parts[parts.length - 1].toLowerCase(),
        note.title || note.identifier,
      );
    }
    const labels = new Set<string>();
    const slugs = new Set<string>();
    const githubSeen = new Set<string>();
    const legacySeen = new Set<string>();
    for (const section of note.sections ?? []) {
      labels.add(section.label.trim().toLowerCase());
      slugs.add(generateGfmSlug(section.label, githubSeen));
      slugs.add(generateLegacySlug(section.label, legacySeen));
    }
    noteHeadingsByPath.set(note.identifier.toLowerCase(), { labels, slugs });
    noteBlocksByPath.set(
      note.identifier.toLowerCase(),
      new Set((note.blocks ?? []).map((b) => b.toLowerCase())),
    );
  }
  noteTitleMap = titleMap;
  setWikilinkNoteIndex(
    notes.map((n) => n.identifier),
    documentPath,
    new Map(notes.map((n) => [n.identifier, n.title])),
    new Map(notes.map((n) => [n.identifier, n.aliases ?? []])),
  );
}

// "Doc title › Section" labels for `[[note#Heading]]`, resolved by the host
// (only it can read the target note's headings).
const sectionLabels = new Map<string, string>();
const pendingSectionLabels = new Set<string>();

function requestSectionLabel(identifier: string): void {
  if (pendingSectionLabels.has(identifier)) return;
  pendingSectionLabels.add(identifier);
  emitExtensionEvent("wikilink:getTitle", { identifier });
}

/** Record a host-resolved section label and re-render the links using it. */
export function setWikilinkSectionLabel(
  identifier: string,
  title: string,
): void {
  sectionLabels.set(identifier, title);
  pendingSectionLabels.delete(identifier);
  refreshRenderedWikilinks();
}

// Host message (ADR 0002) — the note index drives validity and titles.
onHostMessage(MessageType.NOTE_INDEX, ({ notes, documentPath }) => {
  if (!Array.isArray(notes)) return;
  // A saved note may have renamed its headings: re-resolve every section
  // label, keeping the old one on screen until the reply arrives.
  pendingSectionLabels.clear();
  sectionLabels.forEach((_label, id) => requestSectionLabel(id));
  applyNoteIndex(notes, documentPath);
});
onHostMessage(MessageType.WIKILINK_TITLE, ({ identifier, title, pending }) => {
  // Graph still loading (spec 172): keep the neutral label and leave the id
  // marked as requested; the next NOTE_INDEX clears it and asks again.
  if (pending) return;
  setWikilinkSectionLabel(identifier, title);
});

export function getDisplayTitle(identifier: string): string {
  // Strip heading anchor (#section) for title/index lookup
  const baseId = identifier.split("#")[0];
  const noteTitle = getWikilinkTitle(baseId) || baseId;
  if (baseId === identifier) return noteTitle;
  const label = sectionLabels.get(identifier);
  if (label === undefined) requestSectionLabel(identifier);
  return label ?? noteTitle;
}

export function getIsBroken(identifier: string): boolean {
  return getWikilinkState(identifier) === "broken";
}

function hasIndexedHeading(path: string, fragment: string): boolean {
  const entry = noteHeadingsByPath.get(path.toLowerCase());
  if (!entry) return true; // no heading metadata for this note: don't guess
  let decoded = fragment;
  try {
    decoded = decodeURIComponent(fragment);
  } catch {
    // keep raw fragment
  }
  const lower = decoded.trim().toLowerCase();
  if (!lower) return true;
  return entry.labels.has(lower) || entry.slugs.has(lower);
}

export function getWikilinkState(identifier: string): WikilinkState {
  const r = resolve(identifier);
  if (!r) return "loading";
  const { fragment } = splitWikilinkIdentifier(identifier);
  if (fragment && r.path) {
    if (fragment.startsWith("^")) {
      const blocks = noteBlocksByPath.get(r.path.toLowerCase());
      if (blocks && !blocks.has(fragment.slice(1).toLowerCase())) {
        return "broken";
      }
    } else if (!hasIndexedHeading(r.path, fragment)) {
      return "broken";
    }
  }
  if (r.status === "found") return "valid";
  if (r.status === "ambiguous") return "ambiguous";
  return "broken";
}

/**
 * Every note an ambiguous wikilink matches (sorted note paths without
 * `.md`); empty when the link resolves to exactly one note or none.
 */
export function getWikilinkCandidates(identifier: string): string[] {
  const r = resolve(identifier);
  return r?.status === "ambiguous" ? r.candidates : [];
}

export const WIKILINK_REGEX = /\[\[([^\]|[\n]+)\]\]/;
export const WIKILINK_REGEX_GLOBAL = /\[\[([^\]|[\n]+)\]\]/g;

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    wikilink: {
      insertWikilink: (identifier: string) => ReturnType;
    };
  }
}

export const WikilinkNode = Node.create({
  name: "wikilink",
  group: "inline",
  atom: true,
  inline: true,

  addAttributes() {
    return {
      identifier: { default: "" },
      alias: { default: "" },
      broken: { default: false },
      embedded: { default: false },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-wikilink]",
        getAttrs: (el) => {
          const elem = el as HTMLElement;
          const id = elem.getAttribute("data-wikilink-id") || "";
          const alias = elem.getAttribute("data-wikilink-alias") || "";
          const broken = elem.classList.contains("wikilink-broken");
          const embedded = elem.hasAttribute("data-wikilink-embedded");
          return { identifier: id, alias, broken, embedded };
        },
      },
    ];
  },

  renderHTML({ node }) {
    const identifier = node.attrs.identifier as string;
    const alias = (node.attrs.alias as string) || "";
    const embedded = node.attrs.embedded as boolean;
    const state = getWikilinkState(identifier);
    const cls = `wikilink wikilink-${state}${embedded ? " wikilink-embedded" : ""}`;
    const attrs: Record<string, string> = {
      "data-wikilink": "",
      "data-wikilink-id": identifier,
      class: cls,
    };
    if (alias) attrs["data-wikilink-alias"] = alias;
    if (embedded) attrs["data-wikilink-embedded"] = "";
    const displayText = alias || getDisplayTitle(identifier);
    return ["span", attrs, displayText];
  },

  markdownTokenName: "wikilink",

  markdownTokenizer: {
    name: "wikilink",
    level: "inline" as const,
    // Match both ![[embedded]] and [[normal]] patterns
    start: (src: string) => {
      const embedded = src.indexOf("![[");
      const normal = src.indexOf("[[");
      if (embedded === -1) return normal;
      if (normal === -1) return embedded;
      return Math.min(embedded, normal);
    },
    tokenize(src: string) {
      const match = /^(!?)\[\[([^\n]+?)\]\]/.exec(src);
      if (!match) return undefined;
      const parts = parseWikilinkInner(match[2]);
      if (!parts.target) return undefined;
      return {
        type: "wikilink",
        raw: match[0],
        identifier: parts.identifier,
        alias: parts.alias,
        embedded: match[1] === "!",
      };
    },
  },

  parseMarkdown: (token, helpers) => {
    const tok = token as unknown as Record<string, unknown>;
    const identifier = ((tok.identifier as string) ?? "").trim();
    if (!identifier) return [];
    const alias = ((tok.alias as string) ?? "").trim();
    const embedded = (tok.embedded as boolean) ?? false;
    return helpers.createNode("wikilink", {
      identifier,
      alias,
      broken: false,
      embedded,
    });
  },

  renderMarkdown: (node, _helpers) => {
    const identifier = (node.attrs?.identifier as string) ?? "";
    const alias = (node.attrs?.alias as string) ?? "";
    const embedded = (node.attrs?.embedded as boolean) ?? false;
    const prefix = embedded ? "!" : "";
    return alias
      ? `${prefix}[[${identifier}|${alias}]]`
      : `${prefix}[[${identifier}]]`;
  },

  addInputRules() {
    return [
      new InputRule({
        find: /!\[\[([^\]\n]+?)\]\]$/,
        handler: ({ state, range, match }) => {
          const parts = parseWikilinkInner(match[1]);
          if (!parts.target) return;
          state.tr.replaceRangeWith(
            range.from,
            range.to,
            this.type.create({
              identifier: parts.identifier,
              alias: parts.alias,
              broken: getIsBroken(parts.identifier),
              embedded: true,
            }),
          );
        },
      }),
      new InputRule({
        find: /(?<!!)\[\[([^\]\n]+?)\]\]$/,
        handler: ({ state, range, match }) => {
          const parts = parseWikilinkInner(match[1]);
          if (!parts.target) return;
          state.tr.replaceRangeWith(
            range.from,
            range.to,
            this.type.create({
              identifier: parts.identifier,
              alias: parts.alias,
              broken: getIsBroken(parts.identifier),
              embedded: false,
            }),
          );
        },
      }),
    ];
  },

  addPasteRules() {
    return [
      new PasteRule({
        find: /!?\[\[([^\]\n]+?)\]\]/g,
        handler: ({ state, range, match }) => {
          const raw = match[0];
          const parsed = parseWikilink(raw);
          if (!parsed) return;
          state.tr.replaceRangeWith(
            range.from,
            range.to,
            this.type.create({
              identifier: parsed.identifier,
              alias: parsed.alias,
              broken: getIsBroken(parsed.identifier),
              embedded: parsed.embedded,
            }),
          );
        },
      }),
    ];
  },

  addProseMirrorPlugins() {
    return [wikilinkEmbedDecorations()];
  },

  addNodeView() {
    return ({ editor, node, getPos, decorations }) => {
      const identifier = node.attrs.identifier as string;
      const alias = node.attrs.alias as string;
      const embedded = node.attrs.embedded as boolean;
      const asCard = embedded && wantsEmbedCard(decorations);

      // Card or chip is fixed per view: when the choice flips (text added
      // next to `![[doc]]`), returning false makes ProseMirror rebuild it.
      const update = (
        next: typeof node,
        nextDecorations: readonly Decoration[],
      ): boolean =>
        next.type === node.type &&
        next.attrs.identifier === identifier &&
        next.attrs.alias === alias &&
        next.attrs.embedded === embedded &&
        (embedded && wantsEmbedCard(nextDecorations)) === asCard;

      if (asCard) {
        const card = createDocumentEmbedCard({
          identifier,
          alias,
          getTitle: () => getDisplayTitle(identifier),
          getState: () => getWikilinkState(identifier),
        });
        cardRefreshers.set(card.dom, card.refresh);
        return {
          dom: card.dom,
          update,
          stopEvent: (event: Event) =>
            (event.target as HTMLElement | null)?.closest?.(
              ".ui-embed-card-toolbar, .ui-embed-card-missing-actions",
            ) != null,
          ignoreMutation: () => true,
          destroy() {
            cardRefreshers.delete(card.dom);
            card.destroy();
          },
        };
      }

      const dom = document.createElement("span");
      const state = getWikilinkState(identifier);

      dom.setAttribute("data-wikilink", "");
      dom.setAttribute("data-wikilink-id", identifier);
      dom.setAttribute("data-wikilink-state", state);
      if (alias) dom.setAttribute("data-wikilink-alias", alias);
      if (embedded) dom.setAttribute("data-wikilink-embedded", "");
      dom.className = wikilinkClass(state, embedded);
      setChipLabel(dom, alias || getDisplayTitle(identifier));

      const clickHandler = createWikilinkClickHandler(
        identifier,
        getPos,
        node,
        editor.view,
        (openToSide) =>
          emitExtensionEvent("wikilink:open", {
            identifier,
            ...(openToSide ? { openToSide: true } : {}),
          }),
        {
          isBroken: () => getWikilinkState(identifier) === "broken",
        },
      );
      dom.addEventListener("click", clickHandler);

      const debouncedPreview = debounce(
        () => emitExtensionEvent("wikilink:preview", { identifier }),
        350,
      );

      dom.addEventListener("mouseenter", () => {
        cancelLinkDismiss();
        setLinkHover(identifier, dom.getBoundingClientRect());
        debouncedPreview();
      });

      dom.addEventListener("mouseleave", () => {
        debouncedPreview.cancel();
        // Delay dismiss so the user can move the cursor into the tooltip
        scheduleLinkDismiss(() => {
          clearLinkHoverId();
          document.getElementById("wikilink-preview-tooltip")?.remove();
        });
      });

      return {
        dom,
        update,
        destroy() {
          debouncedPreview.cancel();
        },
      };
    };
  },

  addCommands() {
    return {
      insertWikilink:
        (identifier: string) =>
        ({ commands }: { commands: import("@tiptap/core").SingleCommands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: { identifier, broken: getIsBroken(identifier) },
          });
        },
    };
  },
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "wikilinkNode",
  build(_ctx) {
    return WikilinkNode;
  },
};
