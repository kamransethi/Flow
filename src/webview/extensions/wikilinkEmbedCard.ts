/**
 * Document embed card for `![[doc]]` on its own line (content review C-25,
 * §13 decision 1). The wikilink NodeView builds it when the embedded link is
 * its paragraph's only child (see `wikilinkEmbedDecorations`); the node stays
 * inline in the schema, so the Markdown is unchanged.
 *
 * Card: target title with the `file` icon, then the first part of the target
 * note rendered read-only in `.md-prose md-prose-compact`, and "Open". The
 * content comes from the existing hover-preview flow (GET_WIKILINK_PREVIEW →
 * LINK_PREVIEW); raw HTML in the note is shown as text, never as markup.
 */

import { Marked } from "marked";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { createEmbedCard } from "../core/uiDomEmbedCard";
import { createIcon } from "../core/uiDomButtons";
import { emitExtensionEvent } from "../core/extensionEventBus";
import { onHostMessage } from "../core/hostMessageRouter";
import { MessageType } from "../../shared/messageTypes";
import { escapeHtml } from "../utils/escapeHtml";

/** Decoration spec flag the NodeView reads to choose card over chip. */
export const EMBED_CARD_SPEC = "wikilinkEmbedCard";

/** True when `node` is an embedded wikilink alone in a paragraph. */
function isSoleEmbed(parent: ProseMirrorNode, node: ProseMirrorNode): boolean {
  return (
    parent.type.name === "paragraph" &&
    parent.childCount === 1 &&
    node.type.name === "wikilink" &&
    Boolean(node.attrs.embedded)
  );
}

function buildDecorations(doc: ProseMirrorNode): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "paragraph") return !node.isTextblock;
    const child = node.firstChild;
    if (child && isSoleEmbed(node, child)) {
      decorations.push(
        Decoration.node(
          pos + 1,
          pos + 1 + child.nodeSize,
          {},
          {
            [EMBED_CARD_SPEC]: true,
          },
        ),
      );
    }
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

const embedCardKey = new PluginKey<DecorationSet>("wikilinkEmbedCard");

/**
 * Marks every sole-child `![[doc]]` with a spec-only node decoration; the
 * NodeView re-creates itself when the mark appears or disappears.
 */
export function wikilinkEmbedDecorations(): Plugin<DecorationSet> {
  return new Plugin<DecorationSet>({
    key: embedCardKey,
    state: {
      init: (_config, state: EditorState) => buildDecorations(state.doc),
      apply: (tr, old) => (tr.docChanged ? buildDecorations(tr.doc) : old),
    },
    props: {
      decorations: (state) => embedCardKey.getState(state),
    },
  });
}

/** Whether the NodeView's decorations ask for the card. */
export function wantsEmbedCard(
  decorations: readonly Decoration[] | undefined,
): boolean {
  return Boolean(
    decorations?.some(
      (d) => (d.spec as Record<string, unknown>)[EMBED_CARD_SPEC],
    ),
  );
}

// The note's raw HTML is escaped: shown as text, never injected as markup.
const proseMarked = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    html: ({ text }) => escapeHtml(text),
  },
});

export interface DocumentEmbedCardOptions {
  identifier: string;
  /** `|alias` in `![[target|alias]]`; for images a numeric size (300 / 300x200). */
  alias?: string;
  /** Title shown on the card when there is no display alias. */
  getTitle: () => string;
  /** Resolution state from the note index. */
  getState: () => "loading" | "valid" | "broken" | "ambiguous";
}

function parseImageSize(
  alias: string,
): { width?: number; height?: number } | null {
  const match = /^(\d+)(?:\s*[x\u00d7]\s*(\d+))?$/i.exec(alias.trim());
  if (!match) return null;
  return {
    width: Number(match[1]),
    ...(match[2] ? { height: Number(match[2]) } : {}),
  };
}

export interface DocumentEmbedCard {
  dom: HTMLElement;
  /** Re-read title and validity (note index changed). */
  refresh: () => void;
  destroy: () => void;
}

export function createDocumentEmbedCard(
  o: DocumentEmbedCardOptions,
): DocumentEmbedCard {
  const { identifier } = o;
  const imageSize = o.alias ? parseImageSize(o.alias) : null;
  const labelAlias = o.alias && !imageSize ? o.alias : "";
  const card = createEmbedCard({
    type: "document",
    label: "Embedded document",
    openEditor: {
      label: "Open",
      icon: "go-to-file",
      onSelect: () => emitExtensionEvent("wikilink:open", { identifier }),
    },
    extraClass: "wikilink-embed-card",
  });

  const title = document.createElement("div");
  title.className = "ui-embed-card-doc-title";
  const titleText = document.createElement("span");
  title.append(createIcon("file", 14), titleText);
  card.root.insertBefore(title, card.body);

  let requested = false;
  const showMissing = () =>
    card.showMissing({
      message: "Note not found",
      path: identifier,
      actions: [
        {
          id: "create",
          label: "Create page",
          onSelect: () => emitExtensionEvent("wikilink:create", { identifier }),
        },
      ],
    });

  const refresh = () => {
    titleText.textContent = labelAlias || o.getTitle();
    const state = o.getState();
    if (state === "broken") {
      showMissing();
      return;
    }
    if (card.getState() === "missing" || !requested) {
      card.showLoading("Loading note\u2026");
      requested = true;
      emitExtensionEvent("wikilink:preview", { identifier, embed: true });
    }
  };

  const off = onHostMessage(MessageType.LINK_PREVIEW, (message) => {
    if (message.linkType !== "wikilink" || message.identifier !== identifier)
      return;
    if (message.broken) {
      showMissing();
      return;
    }
    if (!labelAlias && message.title) titleText.textContent = message.title;
    if (message.targetKind === "image") {
      if (!message.mediaUri) {
        card.showEmpty({ icon: "file", title: "Image not found" });
        return;
      }
      const figure = document.createElement("figure");
      figure.className = "wikilink-embed-figure";
      const img = document.createElement("img");
      img.className = "wikilink-embed-image";
      img.src = message.mediaUri;
      img.alt = labelAlias || message.title || identifier;
      if (imageSize?.width) img.style.width = `${imageSize.width}px`;
      if (imageSize?.height) img.style.height = `${imageSize.height}px`;
      figure.appendChild(img);
      card.showPreview(figure);
      return;
    }
    if (message.targetKind === "pdf" || message.targetKind === "file") {
      const file = document.createElement("div");
      file.className = "wikilink-embed-file";
      file.append(
        createIcon(message.targetKind === "pdf" ? "file-pdf" : "file", 16),
        document.createTextNode(
          message.targetKind === "pdf" ? "PDF document" : "Linked file",
        ),
      );
      card.showPreview(file);
      return;
    }
    if (message.embedMarkdown === null && message.sectionMissing) {
      card.showEmpty({ icon: "file", title: "Section not found" });
      return;
    }
    const markdown =
      message.embedMarkdown !== undefined
        ? message.embedMarkdown
        : message.excerpt;
    if (!markdown) {
      card.showEmpty({ icon: "file", title: "This note is empty" });
      return;
    }
    const prose = document.createElement("div");
    prose.className = "md-prose md-prose-compact";
    prose.innerHTML = proseMarked.parse(markdown, { async: false });
    card.showPreview(prose);
  });
  card.onDestroy(off);

  const dom = document.createElement("span");
  dom.className = "wikilink-embed-host";
  dom.contentEditable = "false";
  dom.appendChild(card.root);
  refresh();

  return { dom, refresh, destroy: () => card.destroy() };
}
