/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * MarkdownFileLinkNode Extension
 *
 * TipTap inline atom node for standard markdown links (`[text](href)`) whose
 * target is a local note file (`.md`/`.markdown`/`.mdx`/`.mkd`/`.mkdn`).
 *
 * Mirrors `WikilinkNode`'s architecture: the raw bracket text is kept only as
 * a fallback/serialization value in `attrs.text`; the *displayed* label is
 * always resolved live from the target file's first H1 (graph-cached, with a
 * host-side re-parse fallback — see `resolveMarkdownLinkTitle` in
 * `wikilinkHandler.ts`), so renaming a target's heading updates every link to
 * it without touching the raw markdown of the documents that link to it.
 *
 * Parsing standard `[text](href)` tokens into this node (instead of a plain
 * `Link`-marked text run) happens in the `Link` extension's overridden
 * `parseMarkdown` in `editorExtensions.ts` — this file only owns the node's
 * schema, rendering, and the plugin that upgrades newly-created `Link` marks
 * (from the link dialog, paste, drag-drop, etc.) to this node so new links
 * get the same live title, not just links present when the document loaded.
 */

import { Node } from "@tiptap/core";
import type {
  MarkdownToken,
  MarkdownParseHelpers,
  MarkdownParseResult,
} from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { Node as ProsemirrorNode } from "@tiptap/pm/model";
import { emitExtensionEvent } from "../core/extensionEventBus";
import { debounce } from "../utils/debounce";
import { isLocalFileHref, showLinkPopover } from "../features/linkPopover";
import { NOTE_EXTENSIONS } from "../../shared/noteExtensions";
import { DialogSystem } from "../core/dialogSystem";
import { adoptControlId } from "../core/dialogFieldIds";
import { MessageType } from "../../shared/messageTypes";
import { onHostMessage } from "../core/hostMessageRouter";
import { getVscodeApi } from "../utils/vscodeApi";
import { renderMarkdownLink } from "../utils/markdownLink";
import {
  cancelLinkDismiss,
  clearLinkHoverId,
  scheduleLinkDismiss,
  setLinkHover,
} from "../core/hoverState";

// ── href classification ──────────────────────────────────────────────────

/**
 * True when `href` is a relative/local path (not `http(s):`, `mailto:`, an
 * anchor-only `#slug`, ...) pointing at a note file extension. Shared by the
 * `Link` markdown-parse override and the upgrade plugin below so both use
 * the exact same rule for "this is a note link, resolve its title live".
 */
export function isLocalNoteHref(href: string): boolean {
  if (!href || !isLocalFileHref(href)) return false;
  const clean = href.split("#")[0].split("?")[0];
  const dot = clean.lastIndexOf(".");
  if (dot === -1) return false;
  return NOTE_EXTENSIONS.has(clean.slice(dot).toLowerCase());
}

// ── Title cache ───────────────────────────────────────────────────────────

const titleCache = new Map<string, { title: string; broken: boolean }>();
const pendingRequests = new Set<string>();

/** Called from messageHandler.ts on MARKDOWN_LINK_TITLE. */
export function setMarkdownFileLinkTitle(
  path: string,
  title: string,
  broken: boolean,
): void {
  titleCache.set(path, { title, broken });
  pendingRequests.delete(path);
  refreshMountedNodes(path);
}

/** Invalidate every cached title (call when NOTE_INDEX changes, so renamed
 * headings/files refresh already-open documents). */
export function invalidateMarkdownFileLinkTitles(): void {
  const paths = Array.from(titleCache.keys());
  titleCache.clear();
  pendingRequests.clear();
  paths.forEach(requestTitle);
}

// Host messages (ADR 0002): resolved titles arrive per link; a fresh note
// index means notes may have been renamed or had their H1 edited, so every
// cached title is re-resolved (same as wikilinks).
onHostMessage(MessageType.MARKDOWN_LINK_TITLE, ({ path, title, broken }) =>
  setMarkdownFileLinkTitle(path, title, broken),
);
onHostMessage(MessageType.NOTE_INDEX, ({ notes }) => {
  if (Array.isArray(notes)) invalidateMarkdownFileLinkTitles();
});

function requestTitle(href: string): void {
  if (pendingRequests.has(href)) return;
  pendingRequests.add(href);
  emitExtensionEvent("markdownFileLink:getTitle", { path: href });
}

/**
 * Class string and `data-md-file-link-state` value for a link's broken/valid
 * state. Shared by `renderHTML`, `addNodeView` and `refreshMountedNodes` so
 * the initial render and the post-response refresh always agree (mirrors
 * `WikilinkNode`'s `wikilink wikilink-${state}` / `data-wikilink-state`).
 */
function getLinkStateAttrs(href: string): {
  className: string;
  state: "broken" | "valid";
} {
  const broken = getIsBrokenMarkdownFileLink(href);
  return {
    className: `markdown-file-link${broken ? " markdown-file-link-broken" : ""}`,
    state: broken ? "broken" : "valid",
  };
}

/**
 * Re-render every mounted node for `href` after its title/broken state
 * resolved. The broken state arrives asynchronously, after first paint, so
 * the class and state attribute must be refreshed here too — not just the
 * label — or a missing target keeps its initial "valid" styling forever.
 */
function refreshMountedNodes(href: string): void {
  const { className, state } = getLinkStateAttrs(href);
  document
    .querySelectorAll<HTMLElement>(
      `[data-md-file-link-href="${cssEscape(href)}"]`,
    )
    .forEach((el) => {
      const fallback = el.getAttribute("data-md-file-link-text") || href;
      el.className = className;
      el.setAttribute("data-md-file-link-state", state);
      el.textContent = getDisplayLabel(href, fallback);
    });
}

function cssEscape(value: string): string {
  return typeof CSS !== "undefined" && CSS.escape
    ? CSS.escape(value)
    : value.replace(/["\\]/g, "\\$&");
}

/**
 * The label to display for `href`: the cached/resolved title if known,
 * otherwise the raw bracket text as a placeholder while resolution is
 * in flight (kicked off as a side effect the first time this is called
 * for a given href).
 */
export function getDisplayLabel(href: string, fallbackText: string): string {
  const cached = titleCache.get(href);
  if (cached) return cached.title;
  requestTitle(href);
  return fallbackText || href;
}

export function getIsBrokenMarkdownFileLink(href: string): boolean {
  return titleCache.get(href)?.broken ?? false;
}

/**
 * Overrides the `Link` mark's default markdown-token parsing: local note
 * links become a `markdownFileLink` node (see module doc above); everything
 * else falls through to the exact default behavior from
 * `@tiptap/extension-link` (`helpers.applyMark("link", ...)`). Wired onto
 * `Link.configure(...).extend({ parseMarkdown: parseLinkMarkdownToken })`
 * in `editorExtensions.ts`, and exported here so it can be exercised
 * directly (with just `Link` + `Markdown` + this node) in round-trip tests
 * without pulling in the rest of the editor's extension list.
 */
export function parseLinkMarkdownToken(
  token: MarkdownToken,
  helpers: MarkdownParseHelpers,
): MarkdownParseResult {
  const href = (token as { href?: string }).href || "";
  if (isLocalNoteHref(href)) {
    return helpers.createNode("markdownFileLink", {
      href,
      text: (token as { text?: string }).text || "",
      title: (token as { title?: string }).title || null,
    });
  }
  return helpers.applyMark("link", helpers.parseInline(token.tokens || []), {
    href,
    title: (token as { title?: string }).title || null,
  });
}

// ── Node ─────────────────────────────────────────────────────────────────

export const MarkdownFileLinkNode = Node.create({
  name: "markdownFileLink",
  group: "inline",
  atom: true,
  inline: true,

  addAttributes() {
    return {
      href: { default: "" },
      text: { default: "" },
      title: { default: null },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-md-file-link]",
        getAttrs: (el) => {
          const elem = el as HTMLElement;
          return {
            href: elem.getAttribute("data-md-file-link-href") || "",
            text: elem.getAttribute("data-md-file-link-text") || "",
            title: elem.getAttribute("data-md-file-link-title"),
          };
        },
      },
    ];
  },

  renderHTML({ node }) {
    const href = (node.attrs.href as string) || "";
    const text = (node.attrs.text as string) || "";
    const title = (node.attrs.title as string | null) || "";
    const { className, state } = getLinkStateAttrs(href);
    return [
      "span",
      {
        "data-md-file-link": "",
        "data-md-file-link-href": href,
        "data-md-file-link-text": text,
        ...(title ? { "data-md-file-link-title": title } : {}),
        "data-md-file-link-state": state,
        class: className,
      },
      getDisplayLabel(href, text),
    ];
  },

  // Rendering back to markdown preserves the ORIGINAL bracket text, never
  // the resolved title — the raw file is never rewritten just because the
  // target's heading changed.
  renderMarkdown: (node) => {
    const href = (node.attrs?.href as string) || "";
    const text = (node.attrs?.text as string) || "";
    const title = (node.attrs?.title as string | null) || "";
    return renderMarkdownLink(text, href, title);
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = document.createElement("span");
      const href = node.attrs.href as string;
      const text = node.attrs.text as string;
      const { className, state } = getLinkStateAttrs(href);

      dom.setAttribute("data-md-file-link", "");
      dom.setAttribute("data-md-file-link-href", href);
      dom.setAttribute("data-md-file-link-text", text);
      dom.setAttribute("data-md-file-link-state", state);
      dom.className = className;
      dom.textContent = getDisplayLabel(href, text);

      const vscodeApi = getVscodeApi();

      const navigate = () => {
        if (!vscodeApi) return;
        if (/\.(png|jpe?g|gif|svg|webp|bmp|ico|tiff?)$/i.test(href)) {
          vscodeApi.postMessage({ type: MessageType.OPEN_IMAGE, path: href });
          return;
        }
        vscodeApi.postMessage({ type: MessageType.OPEN_FILE_LINK, path: href });
      };

      const editLink = () => {
        const pos = getPos();
        if (pos !== undefined) {
          showMarkdownFileLinkEditDialog(editor.view, pos, node);
        }
      };

      const clickHandler = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.metaKey || event.ctrlKey) {
          navigate();
          return;
        }
        showLinkPopover({
          label: href,
          kind: "file",
          broken: getIsBrokenMarkdownFileLink(href),
          onNavigate: navigate,
          onEdit: editLink,
          onRemove: () => {
            const pos = getPos();
            if (pos === undefined || !text) return;
            editor.view.dispatch(
              editor.state.tr.replaceWith(
                pos,
                pos + node.nodeSize,
                editor.state.schema.text(text),
              ),
            );
            editor.view.focus();
          },
          copyText: href,
          anchorEl: dom,
          onDismissFocus: () => editor.view.focus(),
        });
      };
      dom.addEventListener("click", clickHandler);

      const debouncedPreview = debounce(
        () => emitExtensionEvent("markdownFileLink:preview", { path: href }),
        350,
      );

      const mouseEnterHandler = () => {
        cancelLinkDismiss();
        setLinkHover(href, dom.getBoundingClientRect());
        debouncedPreview();
      };
      dom.addEventListener("mouseenter", mouseEnterHandler);

      const mouseLeaveHandler = () => {
        debouncedPreview.cancel();
        scheduleLinkDismiss(() => {
          clearLinkHoverId();
          document.getElementById("wikilink-preview-tooltip")?.remove();
        });
      };
      dom.addEventListener("mouseleave", mouseLeaveHandler);

      return {
        dom,
        destroy() {
          debouncedPreview.cancel();
        },
      };
    };
  },

  addProseMirrorPlugins() {
    const pluginKey = new PluginKey("markdownFileLinkUpgrade");
    return [
      new Plugin({
        key: pluginKey,
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          if (transactions.some((tr) => tr.getMeta(pluginKey))) return null;

          const linkMarkType = newState.schema.marks.link;
          const nodeType = newState.schema.nodes.markdownFileLink;
          if (!linkMarkType || !nodeType) return null;

          const targets: Array<{
            from: number;
            to: number;
            href: string;
            text: string;
            title: string | null;
          }> = [];
          newState.doc.descendants((node: ProsemirrorNode, pos: number) => {
            if (!node.isText) return;
            const mark = node.marks.find((m) => m.type === linkMarkType);
            if (!mark) return;
            const href = (mark.attrs.href as string) || "";
            if (!isLocalNoteHref(href)) return;
            targets.push({
              from: pos,
              to: pos + node.nodeSize,
              href,
              text: node.text || "",
              title: (mark.attrs.title as string | null) || null,
            });
          });

          if (targets.length === 0) return null;

          let tr = newState.tr;
          // Replace from the end backwards so earlier positions stay valid.
          for (let i = targets.length - 1; i >= 0; i -= 1) {
            const { from, to, href, text, title } = targets[i];
            tr = tr.replaceWith(
              from,
              to,
              nodeType.create({ href, text, title }),
            );
          }
          tr.setMeta(pluginKey, true);
          return tr;
        },
      }),
    ];
  },
});

// ── Edit dialog ──────────────────────────────────────────────────────────

function showMarkdownFileLinkEditDialog(
  view: import("@tiptap/pm/view").EditorView,
  pos: number,
  node: ProsemirrorNode,
): void {
  document.getElementById("markdown-file-link-edit-dialog")?.remove();

  const handle = DialogSystem.openForm({
    title: "Edit link",
    primary: "Save",
    fields: [
      {
        name: "href",
        label: "Target file",
        required: true,
        placeholder: "e.g. ./notes.md",
        value: (node.attrs.href as string) || "",
      },
      {
        name: "text",
        label: "Fallback text",
        hint: "Shown until the title resolves",
        placeholder: "Link text",
        value: (node.attrs.text as string) || "",
      },
    ],
    destructive: {
      label: "Remove link",
      icon: "link-break",
      onClick: (ctx) => {
        const { tr } = view.state;
        tr.delete(pos, pos + node.nodeSize);
        view.dispatch(tr);
        ctx.close(null);
      },
    },
    onSubmit: (values) => {
      const hrefVal = values.href.trim();
      const { tr } = view.state;
      const newNode = view.state.schema.nodes.markdownFileLink.create({
        href: hrefVal,
        text: values.text.trim() || hrefVal,
        title: (node.attrs.title as string | null) || null,
      });
      tr.replaceWith(pos, pos + node.nodeSize, newNode);
      view.dispatch(tr);
    },
  });
  handle.dialog.id = "markdown-file-link-edit-dialog";

  const inputs = handle.dialog.querySelectorAll<HTMLInputElement>(
    ".ui-field-control > input",
  );
  adoptControlId(inputs[0], "markdown-file-link-href-input");
  adoptControlId(inputs[1], "markdown-file-link-text-input");

  void handle.result.then(() => view.focus());
  inputs[0].select();
}

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "markdownFileLinkNode",
  build(_ctx) {
    return MarkdownFileLinkNode;
  },
};
