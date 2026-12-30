/**
 * Unified link popover for the markdown editor webview.
 *
 * Single click on any link (regular or wikilink) opens a small popover
 * offering Navigate, Edit, and Copy actions — consistent across all link types.
 * Cmd/Ctrl+Click is a shortcut for navigate (power-user accelerator).
 */

import type { Editor } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import type { Node as ProsemirrorNode } from "@tiptap/pm/model";
import { emitExtensionEvent } from "../core/extensionEventBus";
import { runEditorCommand } from "../core/editorCommands";
import { scrollEditorToSlug } from "../utils/scrollToHeading";
import { MessageType } from "../../shared/messageTypes";
import {
  convertMarkdownLinkToWikilink,
  convertWikilinkToMarkdownLink,
  markdownFromWikilink,
  wikilinkFromMarkdown,
} from "../utils/wikilinkConversion";
export { markdownFromWikilink, wikilinkFromMarkdown };
import { DialogSystem } from "../core/dialogSystem";
import { adoptControlId } from "../core/dialogFieldIds";
import { createButton, createIcon } from "../core/uiDomButtons";
import { createPopover, type PopoverHandle } from "../core/uiDomOverlays";
import {
  cancelLinkDismiss,
  clearLinkHoverId,
  scheduleLinkDismiss,
  setLinkHover,
  setLinkHoverElement,
  cancelHashtagDismiss,
  clearHashtagHover,
  scheduleHashtagDismiss,
  setHashtagHover,
} from "../core/hoverState";

// ── Types ────────────────────────────────────────────────────────────────────

type VscodeApi = { postMessage: (msg: unknown) => void };

// Any `scheme:` prefix (RFC 3986) — http, https, mailto, tel, obsidian,
// vscode, webexteams, anything — is an external/app link, never a local
// file path. Excludes Windows drive letters (`C:\...`, `C:/...`), which
// look like a one-letter scheme but are real local paths. Mirrors
// `isExternalSchemeHref` in `brokenLinkQuery.ts` (extension host, off-limits
// to import from a webview module per this repo's architecture boundary) —
// duplicated intentionally rather than shared across that boundary.
const EXTERNAL_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const WINDOWS_DRIVE_RE = /^[a-zA-Z]:[\\/]/;

/** True for a relative/local file reference — any extension, not just `.md`. */
export function isLocalFileHref(href: string): boolean {
  if (href.startsWith("#")) return false;
  return !EXTERNAL_SCHEME_RE.test(href) || WINDOWS_DRIVE_RE.test(href);
}

export interface WikilinkEditContext {
  view: EditorView;
  pos: number;
  node: ProsemirrorNode;
}

// ── Popover lifecycle ─────────────────────────────────────────────────────────

const POPOVER_ID = "link-popover";
const COPIED_LABEL_MS = 1500;
const TARGET_MAX_CHARS = 48;

let currentPopover: PopoverHandle | null = null;
let currentAnchor: HTMLElement | null = null;
let copiedTimer: ReturnType<typeof setTimeout> | undefined;

function removePopover(): void {
  clearTimeout(copiedTimer);
  currentPopover?.destroy();
  currentPopover = null;
  currentAnchor = null;
  document.getElementById(POPOVER_ID)?.remove();
}

function isPopoverOpen(): boolean {
  return document.getElementById(POPOVER_ID) !== null;
}

/** What the target points at; picks the icon in the popover. */
export type LinkKind = "web" | "mail" | "file" | "anchor" | "wiki";

const KIND_ICON: Record<LinkKind, string> = {
  web: "globe",
  mail: "mail",
  file: "file",
  anchor: "list-tree",
  wiki: "link",
};

export function linkKindOf(href: string): LinkKind {
  if (href.startsWith("#")) return "anchor";
  if (href.startsWith("mailto:")) return "mail";
  return isLocalFileHref(href) ? "file" : "web";
}

/** Keeps the start and the end of a long target, which tell links apart. */
export function middleEllipsis(
  text: string,
  max: number = TARGET_MAX_CHARS,
): string {
  if (text.length <= max) return text;
  const keep = max - 1;
  const head = Math.ceil(keep / 2);
  return `${text.slice(0, head)}…${text.slice(text.length - (keep - head))}`;
}

export interface LinkPopoverOptions {
  /** The target: path, URL or `[[wiki target]]`. Shown in full as the tooltip. */
  label: string;
  kind?: LinkKind;
  /** The target does not resolve: Create note replaces Open. */
  broken?: boolean;
  onNavigate: () => void;
  /** Open the target beside the current editor. Null hides it. */
  onOpenToSide?: (() => void) | null;
  /** Null hides Edit. */
  onEdit: (() => void) | null;
  /** Convert between Markdown link and wikilink. Null hides it. */
  onConvert?: (() => void) | null;
  convertLabel?: string;
  /** Remove link (danger, last). Null hides it. */
  onRemove?: (() => void) | null;
  onCreateNote?: (() => void) | null;
  copyText: string;
  /** Extra wikilink source the Copy button can put on the clipboard. */
  copyWikilinkText?: string;
  anchorEl: HTMLElement;
  /** Move focus to the first action (the keyboard route); default is to keep it in the editor. */
  focusFirst?: boolean;
  /** Called when the popover closes with focus inside it, so the caller can return it. */
  onDismissFocus?: () => void;
}

function copyToClipboard(text: string): void {
  void navigator.clipboard.writeText(text).catch(() => {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  });
}

/**
 * Show the link popover anchored to `anchorEl`: the target with a type icon,
 * then Open, Edit, Copy, a divider and Remove link (danger, last). A broken
 * link offers Create note, Edit and Remove link instead. The
 * popover does not take focus unless `focusFirst` is set.
 */
export function showLinkPopover(opts: LinkPopoverOptions): void {
  removePopover();

  const { label, onNavigate, onEdit, copyText, anchorEl, broken } = opts;
  const kind = opts.kind ?? linkKindOf(label);

  const handle = createPopover({
    anchor: anchorEl,
    label: "Link actions",
    placement: "bottom-start",
    className: "link-popover",
    onClose: () => {
      if (currentPopover !== handle) return;
      const hadFocus = handle.el.contains(document.activeElement);
      removePopover();
      if (hadFocus) opts.onDismissFocus?.();
    },
  });
  currentPopover = handle;
  currentAnchor = anchorEl;
  const popover = handle.el;
  popover.id = POPOVER_ID;

  const header = document.createElement("div");
  header.className = "link-popover-header";
  const icon = createIcon(KIND_ICON[kind], 14);
  icon.classList.add("link-popover-icon");
  const labelEl = document.createElement("span");
  labelEl.className = "link-popover-label";
  labelEl.textContent = middleEllipsis(label);
  labelEl.title = label;
  header.append(icon, labelEl);
  popover.appendChild(header);

  if (broken) {
    const status = document.createElement("div");
    status.className = "link-popover-status";
    status.textContent = "File not found";
    popover.appendChild(status);
  }

  const actions = document.createElement("div");
  actions.className = "link-popover-actions";

  const action = (
    text: string,
    onClick: () => void,
    extra: {
      danger?: boolean;
      icon?: string;
      hint?: string;
      aria?: string;
      keepOpen?: boolean;
    } = {},
  ): HTMLButtonElement => {
    const btn = createButton({
      label: text,
      variant: extra.danger ? "danger" : "ghost",
      iconStart: extra.icon ?? (extra.danger ? "trash" : undefined),
      size: "sm",
      onClick: () => {
        if (!extra.keepOpen) removePopover();
        onClick();
      },
    });
    if (extra.aria) btn.setAttribute("aria-label", extra.aria);
    if (extra.hint) btn.title = extra.hint;
    actions.appendChild(btn);
    return btn;
  };

  if (broken && opts.onCreateNote) {
    action("Create note", opts.onCreateNote);
  } else {
    action("Open", onNavigate, {
      hint: "Open (⌘-click)",
      aria: `Open ${label}`,
    });
    if (opts.onOpenToSide) {
      action("Open to side", opts.onOpenToSide, {
        hint: "Open beside the editor",
        aria: `Open ${label} to the side`,
      });
    }
  }

  if (onEdit) {
    action("Edit", onEdit, { hint: "Edit link (⌘K)", aria: "Edit link" });
  }

  if (opts.onConvert) {
    action(opts.convertLabel ?? "Convert", opts.onConvert, {
      aria: opts.convertLabel ?? "Convert link",
    });
  }

  const copyWithFeedback = (
    textToCopy: string,
    ariaLabel: string,
    originalLabel: string,
  ): HTMLButtonElement => {
    const btn = action(
      originalLabel,
      () => {
        copyToClipboard(textToCopy);
        const text = btn.querySelector(".ui-button-label");
        if (!text) return;
        text.textContent = "Copied";
        clearTimeout(copiedTimer);
        copiedTimer = setTimeout(() => {
          text.textContent = originalLabel;
        }, COPIED_LABEL_MS);
      },
      { aria: ariaLabel, keepOpen: true },
    );
    return btn;
  };

  if (!broken) {
    copyWithFeedback(copyText, "Copy link", "Copy");
    if (opts.copyWikilinkText) {
      copyWithFeedback(
        opts.copyWikilinkText,
        "Copy as wikilink",
        "Copy as wikilink",
      );
    }
  }

  if (opts.onRemove) {
    const divider = document.createElement("div");
    divider.className = "link-popover-divider";
    divider.setAttribute("role", "separator");
    actions.appendChild(divider);
    action("Remove link", opts.onRemove, {
      danger: true,
      icon: "link-break",
    });
  }

  popover.appendChild(actions);
  handle.open();

  if (opts.focusFirst) focusLinkPopover();
}

/** Moves focus to the first action of the open popover. */
export function focusLinkPopover(): boolean {
  const first = document
    .getElementById(POPOVER_ID)
    ?.querySelector<HTMLButtonElement>("button:not(:disabled)");
  if (!first) return false;
  first.focus();
  return true;
}

/** The element the open popover hangs from, if any. */
export function linkPopoverAnchor(): HTMLElement | null {
  return currentAnchor;
}

// ── Navigation helper (shared by both link types) ────────────────────────────

export function navigateToLink(
  href: string,
  editor: Editor | null,
  vscodeApi: VscodeApi,
  openToSide = false,
): void {
  if (
    href.startsWith("http://") ||
    href.startsWith("https://") ||
    href.startsWith("mailto:")
  ) {
    vscodeApi.postMessage({ type: MessageType.OPEN_EXTERNAL_LINK, url: href });
    return;
  }
  if (href.startsWith("#")) {
    if (editor) scrollEditorToSlug(editor, href.slice(1));
    return;
  }
  if (/\.(png|jpe?g|gif|svg|webp|bmp|ico|tiff?)$/i.test(href)) {
    vscodeApi.postMessage({ type: MessageType.OPEN_IMAGE, path: href });
    return;
  }
  vscodeApi.postMessage({
    type: MessageType.OPEN_FILE_LINK,
    path: href,
    ...(openToSide ? { openToSide: true } : {}),
  });
}

// ── Regular link click handler ────────────────────────────────────────────────

/** Keeps the selection in `link`, so the link commands act on this link. */
function ensureCaretInLink(editor: Editor, link: HTMLElement): void {
  if (editor.isActive("link")) return;
  const from = editor.view.posAtDOM(link, 0);
  editor.commands.setTextSelection({
    from,
    to: from + (link.textContent?.length ?? 0),
  });
}

/** Everything the popover needs for a regular (mark) link. */
export function linkPopoverOptionsFor(
  editor: Editor | null,
  link: HTMLElement,
  href: string,
  vscodeApi: VscodeApi,
): LinkPopoverOptions {
  const onLinkCommand = (id: "link.edit" | "link.remove") =>
    editor
      ? () => {
          ensureCaretInLink(editor, link);
          runEditorCommand(id, editor);
        }
      : null;
  const linkText = link.textContent ?? "";
  const conversion = wikilinkFromMarkdown(href, linkText);
  const copyWikilink = conversion
    ? `[[${conversion.identifier}${conversion.alias ? `|${conversion.alias}` : ""}]]`
    : undefined;
  return {
    label: href,
    kind: linkKindOf(href),
    onNavigate: () => navigateToLink(href, editor, vscodeApi),
    onOpenToSide: () => navigateToLink(href, editor, vscodeApi, true),
    onEdit: onLinkCommand("link.edit"),
    onConvert:
      editor && conversion
        ? () => {
            convertMarkdownLinkToWikilink(editor, link, href);
          }
        : null,
    convertLabel: "Convert to wikilink",
    copyWikilinkText: copyWikilink,
    onRemove: onLinkCommand("link.remove"),
    copyText: href,
    anchorEl: link,
    onDismissFocus: () =>
      editor?.commands.focus(null, { scrollIntoView: false }),
  };
}

/**
 * Create a click handler for `.markdown-link` anchors.
 * Plain click: the event is left alone, so the editor places the caret and keeps
 * focus; the popover appears beside it without taking focus.
 * Cmd/Ctrl+Click: open the target, no popover.
 */
export function createLinkClickHandler(
  getEditor: () => Editor | null,
  vscodeApi: VscodeApi,
): (e: MouseEvent) => void {
  return (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    const link = target.closest(".markdown-link") as HTMLAnchorElement | null;
    if (!link) return;

    const href = link.getAttribute("href");
    if (!href) return;

    const editor = getEditor();

    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      removePopover();
      navigateToLink(href, editor, vscodeApi);
      return;
    }

    showLinkPopover(linkPopoverOptionsFor(editor, link, href, vscodeApi));
  };
}

/**
 * VS Code's webview opens any clicked `<a href>` in the browser. A plain click
 * on a link in the editor is for placing the caret, so stop it reaching the
 * window without touching it for other listeners (it is not default-prevented).
 */
export function createHostLinkClickGuard(
  getEditor: () => Editor | null,
): (e: MouseEvent) => void {
  return (e: MouseEvent) => {
    const editor = getEditor();
    const target = e.target;
    if (!editor || !(target instanceof Node)) return;
    if (!editor.view.dom.contains(target)) return;
    if ((target as HTMLElement).closest?.("a[href]")) e.stopPropagation();
  };
}

// ── Keyboard: the popover follows the caret ───────────────────────────────────

export const CARET_POPOVER_DELAY_MS = 300;

/**
 * Shows the popover 300 ms after the caret moves into a link, hides it when the
 * caret leaves or the document changes, and lets Alt+ArrowDown move focus into
 * it. Escape (handled by the popover) hands focus back to the caret.
 */
export function createLinkCaretFollower(
  editor: Editor,
  vscodeApi: VscodeApi,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const linkAtCaret = (): { el: HTMLElement; href: string } | null => {
    const { selection } = editor.state;
    if (!selection.empty || !editor.isActive("link")) return null;
    const href = editor.getAttributes("link").href as string | undefined;
    const dom = editor.view.domAtPos(selection.from).node;
    const el = (
      dom instanceof Element ? dom : dom.parentElement
    )?.closest<HTMLElement>(".markdown-link");
    return href && el ? { el, href } : null;
  };

  const show = (focusFirst: boolean): void => {
    const found = linkAtCaret();
    if (!found) return;
    if (isPopoverOpen() && linkPopoverAnchor() === found.el) {
      if (focusFirst) focusLinkPopover();
      return;
    }
    showLinkPopover({
      ...linkPopoverOptionsFor(editor, found.el, found.href, vscodeApi),
      focusFirst,
    });
  };

  const onTransaction = ({ transaction }: { transaction: Transaction }) => {
    clearTimeout(timer);
    if (transaction.docChanged) {
      removePopover();
      return;
    }
    if (!transaction.selectionSet) return;
    if (!linkAtCaret()) {
      removePopover();
      return;
    }
    timer = setTimeout(() => show(false), CARET_POPOVER_DELAY_MS);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" || !e.altKey || e.ctrlKey || e.metaKey) return;
    if (!linkAtCaret() && !isPopoverOpen()) return;
    e.preventDefault();
    clearTimeout(timer);
    show(true);
  };

  editor.on("transaction", onTransaction);
  editor.view.dom.addEventListener("keydown", onKeyDown);
  return () => {
    clearTimeout(timer);
    editor.off("transaction", onTransaction);
    editor.view.dom.removeEventListener("keydown", onKeyDown);
  };
}

// ── Wikilink click handler ────────────────────────────────────────────────────

export interface WikilinkPopoverExtras {
  /** True while the target note does not exist. Defaults to `node.attrs.broken`. */
  isBroken?: () => boolean;
}

/**
 * Create a click handler for wikilink DOM nodes.
 * Click → popover with Open, Edit, Copy and Remove link (Create note, Edit
 * and Remove link when the note is missing).
 * Cmd/Ctrl+Click → open immediately.
 */
export function createWikilinkClickHandler(
  identifier: string,
  getPos: (() => number | undefined) | boolean,
  node: ProsemirrorNode,
  view: EditorView,
  /** Called when the user navigates to the wikilink target. */
  onNavigate: (openToSide?: boolean) => void,
  extras: WikilinkPopoverExtras = {},
): (event: MouseEvent) => void {
  const posOf = (): number | undefined =>
    typeof getPos === "function" ? getPos() : undefined;
  return (event: MouseEvent) => {
    const isMod = event.metaKey || event.ctrlKey;
    event.preventDefault();
    event.stopPropagation();

    if (isMod) {
      removePopover();
      onNavigate();
      return;
    }

    const embedded = Boolean(node.attrs.embedded);
    const nodeAlias = (node.attrs.alias as string) || "";
    const copyText = nodeAlias
      ? `[[${identifier}|${nodeAlias}]]`
      : `[[${identifier}]]`;
    showLinkPopover({
      label: `[[${identifier}]]`,
      kind: "wiki",
      broken: extras.isBroken?.() ?? Boolean(node.attrs.broken),
      onNavigate,
      onOpenToSide: () => onNavigate(true),
      onEdit: () => {
        const pos = posOf();
        if (pos !== undefined) showWikilinkEditDialog(view, pos, node);
      },
      onConvert: embedded
        ? null
        : () => {
            const pos = posOf();
            if (pos !== undefined)
              convertWikilinkToMarkdownLink(view, pos, node);
          },
      convertLabel: "Convert to Markdown link",
      onRemove: () => {
        const pos = posOf();
        if (pos === undefined) return;
        const text = (node.attrs.alias as string) || identifier;
        view.dispatch(
          view.state.tr.replaceWith(
            pos,
            pos + node.nodeSize,
            view.state.schema.text(text),
          ),
        );
        view.focus();
      },
      onCreateNote: () => emitExtensionEvent("wikilink:create", { identifier }),
      copyText,
      anchorEl: event.currentTarget as HTMLElement,
      onDismissFocus: () => view.focus(),
    });
  };
}

// ── Wikilink edit dialog (moved here from WikilinkNode.ts) ────────────────────

export function showWikilinkEditDialog(
  view: EditorView,
  pos: number,
  node: ProsemirrorNode,
): void {
  // Remove any stale instance
  document.getElementById("wikilink-edit-dialog")?.remove();

  const handle = DialogSystem.openForm({
    title: "Edit wikilink",
    primary: "Save",
    fields: [
      {
        name: "identifier",
        label: "Target note",
        required: true,
        placeholder: "e.g. note-name",
        value: (node.attrs.identifier as string) || "",
      },
      {
        name: "alias",
        label: "Display label (optional)",
        placeholder: "Custom text to show",
        value: (node.attrs.alias as string) || "",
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
      const { tr } = view.state;
      const newNode = view.state.schema.nodes.wikilink.create({
        identifier: values.identifier.trim(),
        alias: values.alias.trim(),
        broken: false,
        embedded: node.attrs.embedded as boolean,
      });
      tr.replaceWith(pos, pos + node.nodeSize, newNode);
      view.dispatch(tr);
    },
  });

  // Tag for external selectors
  handle.dialog.id = "wikilink-edit-dialog";
  const inputs = handle.dialog.querySelectorAll<HTMLInputElement>(
    ".ui-field-control > input",
  );
  adoptControlId(inputs[0], "wikilink-identifier-input");
  adoptControlId(inputs[1], "wikilink-alias-input");
  handle.dialog
    .querySelectorAll<HTMLButtonElement>(".ui-dialog-footer button")
    .forEach((btn) => {
      if (btn.type === "submit") btn.id = "wikilink-ok-btn";
      else if (btn.textContent === "Cancel") btn.id = "wikilink-cancel-btn";
      else btn.id = "wikilink-remove-btn";
    });

  void handle.result.then(() => view.focus());
  inputs[0].select();
}

// ── Hover preview for relative .md links ─────────────────────────────────────

/**
 * Create mouseover/mouseout event handlers for `.markdown-link` anchors that
 * point to local `.md` files. Shows the same hover preview tooltip as wikilinks.
 *
 * Attach both handlers via event delegation on the editor view DOM:
 *   dom.addEventListener("mouseover", handlers.over);
 *   dom.addEventListener("mouseout",  handlers.out);
 */
export function createLinkHoverHandler(vscodeApi: VscodeApi): {
  over: (e: MouseEvent) => void;
  out: (e: MouseEvent) => void;
} {
  let hoverTimer: ReturnType<typeof setTimeout> | null = null;
  let currentLink: HTMLElement | null = null;

  const over = (e: MouseEvent) => {
    const link = (e.target as HTMLElement).closest<HTMLAnchorElement>(
      ".markdown-link",
    );
    if (!link) return;
    if (link === currentLink) return; // Already hovering this exact link

    const href = link.getAttribute("href");
    if (!href) return;

    // Any local file reference, any extension — skip external/app links
    // (http, mailto, obsidian://, webexteams://, ...) and anchor-only hrefs.
    if (!isLocalFileHref(href)) return;
    // Restrict to links inside the ProseMirror editor (not other UI)
    if (!link.closest(".ProseMirror")) return;

    currentLink = link;

    cancelLinkDismiss();
    setLinkHover(href, link.getBoundingClientRect());
    setLinkHoverElement(link);

    if (hoverTimer) clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
      hoverTimer = null;
      vscodeApi.postMessage({
        type: MessageType.GET_MARKDOWN_LINK_PREVIEW,
        path: href,
      });
    }, 350);
  };

  const out = (e: MouseEvent) => {
    if (!currentLink) return;
    // Only act when truly leaving the link (not bubbling from a child)
    const related = e.relatedTarget as HTMLElement | null;
    if (related && currentLink.contains(related)) return;

    currentLink = null;
    if (hoverTimer) {
      clearTimeout(hoverTimer);
      hoverTimer = null;
    }

    scheduleLinkDismiss(() => {
      clearLinkHoverId();
      document.getElementById("wikilink-preview-tooltip")?.remove();
    });
  };

  return { over, out };
}

// ── Hover preview for #hashtags ───────────────────────────────────────────────

/**
 * Create mouseover/mouseout event handlers for `.hashtag` spans.
 * On hover (after 350 ms), sends `getTagPreview` to the extension host.
 * Attach both handlers via event delegation on the editor view DOM.
 */
export function createTagHoverHandler(vscodeApi: VscodeApi): {
  over: (e: MouseEvent) => void;
  out: (e: MouseEvent) => void;
} {
  let hoverTimer: ReturnType<typeof setTimeout> | null = null;
  let currentTag: string | null = null;

  const over = (e: MouseEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-hashtag]");
    if (!el) return;
    const tag = el.getAttribute("data-hashtag");
    if (!tag || tag === currentTag) return;
    if (!el.closest(".ProseMirror")) return;

    currentTag = tag;

    cancelHashtagDismiss();
    setHashtagHover(tag, el.getBoundingClientRect());

    if (hoverTimer) clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
      hoverTimer = null;
      vscodeApi.postMessage({ type: MessageType.GET_TAG_PREVIEW, tag });
    }, 350);
  };

  const out = (e: MouseEvent) => {
    if (!currentTag) return;
    const related = e.relatedTarget as HTMLElement | null;
    if (related && (e.target as HTMLElement).contains(related)) return;

    currentTag = null;
    if (hoverTimer) {
      clearTimeout(hoverTimer);
      hoverTimer = null;
    }

    scheduleHashtagDismiss(() => {
      clearHashtagHover();
      document.getElementById("hashtag-preview-tooltip")?.remove();
    }, 1200);
  };

  return { over, out };
}

export {
  removePopover as removeLinkPopover,
  isPopoverOpen as isLinkPopoverOpen,
};
