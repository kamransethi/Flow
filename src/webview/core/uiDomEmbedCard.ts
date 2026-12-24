/**
 * Embed preview card: the one card model every inline embed in the editor
 * uses (Mermaid, Drawing/Excalidraw, BPMN, Spreadsheet, code blocks, table of
 * contents; UX review 6.9 "Embeds", P-25, P-27/28; content
 * review 7.4, headerless per ADR 0008). Styled by
 * `src/webview/shared/ui/embed-card.css`.
 *
 *   ┌ ui-embed-card ─────────────────────────────── [status] [toolbar] ┐
 *   │ ui-embed-card-body: preview | loading | empty | error | missing │
 *   │                     | editor                                    │
 *   └──────────────────────────────────────────────────────────────────┘
 *
 * - Hover toolbar (shown on hover, focus-within and node selection), fixed
 *   order: type actions, Open editor, Copy, Export (menu), More (menu).
 *   Every slot is optional; a menu slot with no entries is hidden.
 * - Save-status badge: none | unsaved | saving | saved | error, the shared
 *   `Badge` tones. "Saved" fades after EMBED_SAVED_HOLD_MS.
 * - Body states reuse the shared Spinner, EmptyState and InlineError, so
 *   loading/empty/error look the same on every embed and render text only.
 *
 * The card owns no document state. Callers (node views, content renderers)
 * drive it and register their own teardown with `onDestroy`.
 */

import { badgeClass } from "./uiButtonModel";
import {
  createButton,
  createIcon,
  createIconButton,
  createSpinner,
} from "./uiDomButtons";
import {
  createEmptyState,
  createInlineError,
  type EmptyStateOptions,
  type InlineErrorOptions,
} from "./uiDomFields";
import { openMenu, type MenuEntry, type OpenMenuHandle } from "./uiDomOverlays";
import { copyToClipboard } from "../utils/clipboardUtils";
import type { CliDiagramFormatId } from "../../shared/diagramRegistry.generated";

export type EmbedType =
  | "mermaid"
  | "ofk"
  | "drawing"
  | "bpmn"
  | "dmn"
  | "form"
  | "spreadsheet"
  | "code"
  | "toc"
  | "document"
  | CliDiagramFormatId;

export type EmbedSaveStatus = "none" | "unsaved" | "saving" | "saved" | "error";

export type EmbedViewState =
  "ready" | "loading" | "empty" | "error" | "missing" | "edit";

export const EMBED_SAVE_LABEL: Record<
  Exclude<EmbedSaveStatus, "none">,
  string
> = {
  unsaved: "Unsaved",
  saving: "Saving\u2026",
  saved: "Saved",
  error: "Save failed",
};

const SAVE_TONE = {
  unsaved: "warning",
  saving: "info",
  saved: "success",
  error: "danger",
} as const;

const SAVE_ICON = {
  unsaved: "circle-filled",
  saving: "loading",
  saved: "check",
  error: "error",
} as const;

/** How long "Saved" stays visible before the badge fades out. */
export const EMBED_SAVED_HOLD_MS = 1800;
/** How long the Copy button shows its Copied / Could not copy result. */
export const EMBED_COPY_FEEDBACK_MS = 1500;

export interface EmbedCardAction {
  id: string;
  label: string;
  /** Codicon name without the `codicon-` prefix. */
  icon?: string;
  danger?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onSelect: () => void;
}

export interface EmbedCardOptions {
  type: EmbedType;
  /** Accessible name of the card, e.g. "Mermaid diagram". */
  label: string;
  /**
   * Type-specific icon buttons placed first in the toolbar, before Open
   * editor. `data-action` is the id.
   * The set is fixed at creation; `refresh()` re-reads disabled state.
   */
  actions?: () => readonly EmbedCardAction[];
  /** Primary action: open the embed's editor (in place or a panel). */
  openEditor?: { label: string; icon?: string; onSelect: () => void };
  /** Copy the embed's source. `getText` returning null disables the button. */
  copy?: {
    label: string;
    getText: () => string | null;
    /** Tooltip while there is nothing to copy. */
    disabledReason?: string;
  };
  /** Export menu entries, evaluated on open and on `refresh()`. */
  exportActions?: () => readonly EmbedCardAction[];
  /** Type-specific actions for the More menu. */
  moreActions?: () => readonly EmbedCardAction[];
  /** Extra class(es) on the card root, e.g. a legacy per-type class. */
  extraClass?: string;
  /** Clipboard writer; defaults to the shared `copyToClipboard`. */
  copyText?: (text: string) => Promise<boolean>;
}

export interface EmbedErrorOptions extends InlineErrorOptions {
  /** Raw parser/engine output, shown verbatim (as text) under the error. */
  detail?: string;
}

/** The missing-file state: a warning row with the path and its actions. */
export interface EmbedMissingOptions {
  /** Defaults to "Linked file not found". */
  message?: string;
  /** The path the embed points at, shown as text. */
  path: string;
  /** Buttons in order; the first is secondary, the rest ghost. */
  actions: ReadonlyArray<{ id: string; label: string; onSelect: () => void }>;
}

export interface EmbedCardHandle {
  root: HTMLElement;
  toolbar: HTMLElement;
  body: HTMLElement;
  showPreview: (content: Node) => void;
  showLoading: (label: string) => void;
  showEmpty: (o: EmptyStateOptions) => void;
  showError: (o: EmbedErrorOptions) => void;
  showMissing: (o: EmbedMissingOptions) => void;
  /** Put arbitrary content in the body in edit mode (toolbar hidden). */
  showEditor: (content: Node) => void;
  getState: () => EmbedViewState;
  setSaveStatus: (status: EmbedSaveStatus, message?: string) => void;
  getSaveStatus: () => EmbedSaveStatus;
  /** Re-evaluate copy availability and menu entries. */
  refresh: () => void;
  onDestroy: (fn: () => void) => void;
  destroy: () => void;
}

const handles = new WeakMap<HTMLElement, EmbedCardHandle>();

function div(className: string): HTMLDivElement {
  const d = document.createElement("div");
  d.className = className;
  return d;
}

function toMenuEntries(actions: readonly EmbedCardAction[]): MenuEntry[] {
  return actions.map((a) => ({
    type: "item",
    id: a.id,
    label: a.label,
    icon: a.icon,
    danger: a.danger,
    disabled: a.disabled,
    disabledReason: a.disabledReason,
    onSelect: () => a.onSelect(),
  }));
}

function swapIcon(btn: HTMLButtonElement, name: string): void {
  btn.querySelector(".codicon, svg")?.replaceWith(createIcon(name, 14));
}

const feedbackTimers = new WeakMap<
  HTMLButtonElement,
  ReturnType<typeof setTimeout>
>();

/** Swap a button icon to `check` (or another glyph), then restore it. */
export function flashIconFeedback(
  button: HTMLButtonElement,
  restoreIcon: string,
  feedbackIcon = "check",
): void {
  const previous = feedbackTimers.get(button);
  if (previous) clearTimeout(previous);
  swapIcon(button, feedbackIcon);
  feedbackTimers.set(
    button,
    setTimeout(() => {
      feedbackTimers.delete(button);
      swapIcon(button, restoreIcon);
    }, EMBED_COPY_FEEDBACK_MS),
  );
}

function setButtonLabel(btn: HTMLButtonElement, label: string): void {
  btn.setAttribute("aria-label", label);
  btn.title = label;
}

/**
 * The embed error state: the shared InlineError plus the raw engine output as
 * preformatted text. Everything is set through textContent, so a parser
 * message that echoes document markup can never inject HTML.
 */
export function createEmbedErrorState(o: EmbedErrorOptions): HTMLElement {
  const wrap = div("ui-embed-card-error");
  wrap.appendChild(createInlineError(o));
  if (o.detail) {
    const pre = document.createElement("pre");
    pre.className = "ui-embed-card-error-detail";
    pre.textContent = o.detail;
    wrap.appendChild(pre);
  }
  return wrap;
}

/**
 * The missing-file state: `warning` row, the path in mono, then actions
 * (e.g. Locate file, Try again). Text only, never markup.
 */
export function createEmbedMissingState(o: EmbedMissingOptions): HTMLElement {
  const row = div("ui-embed-card-missing");
  row.setAttribute("role", "alert");
  row.appendChild(createIcon("warning", 16));
  const text = div("ui-embed-card-missing-text");
  const title = div("ui-embed-card-missing-title");
  title.textContent = o.message ?? "Linked file not found";
  const path = div("ui-embed-card-missing-path");
  path.textContent = o.path;
  text.append(title, path);
  row.appendChild(text);
  if (o.actions.length > 0) {
    const actions = div("ui-embed-card-missing-actions");
    o.actions.forEach((a, i) => {
      const btn = createButton({
        label: a.label,
        variant: i === 0 ? "secondary" : "ghost",
        size: "sm",
        onClick: (e) => {
          e.stopPropagation();
          a.onSelect();
        },
      });
      btn.dataset.action = a.id;
      actions.appendChild(btn);
    });
    row.appendChild(actions);
  }
  return row;
}

export function createEmbedCard(opts: EmbedCardOptions): EmbedCardHandle {
  const root = div("ui-embed-card");
  if (opts.extraClass) root.classList.add(...opts.extraClass.split(/\s+/));
  root.dataset.embedType = opts.type;
  root.dataset.state = "ready";
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", opts.label);

  const chrome = div("ui-embed-card-chrome");
  const status = document.createElement("span");
  status.className = "ui-embed-card-status";
  status.hidden = true;
  status.dataset.status = "none";

  const toolbar = div("ui-embed-card-toolbar");
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", `${opts.label} actions`);
  chrome.append(status, toolbar);

  const body = div("ui-embed-card-body");
  root.append(chrome, body);

  const cleanups: Array<() => void> = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let openHandle: OpenMenuHandle | null = null;
  let saveStatus: EmbedSaveStatus = "none";
  let destroyed = false;

  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
    return t;
  };

  // Toolbar clicks belong to the card, not to the block underneath (which
  // would select the node or open an editor on double-click).
  const isolate = (btn: HTMLButtonElement, run: () => void) => {
    btn.addEventListener("mousedown", (e) => e.stopPropagation());
    btn.addEventListener("dblclick", (e) => e.stopPropagation());
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!btn.disabled) run();
    });
  };

  const makeButton = (action: string, label: string, icon: string) => {
    const btn = createIconButton({
      label,
      icon,
      size: "sm",
      extraClass: "ui-embed-card-action",
    });
    btn.dataset.action = action;
    toolbar.appendChild(btn);
    return btn;
  };

  const actionButtons = new Map<string, HTMLButtonElement>();
  const syncActions = () => {
    for (const a of opts.actions?.() ?? []) {
      const btn = actionButtons.get(a.id);
      if (!btn) continue;
      btn.disabled = Boolean(a.disabled);
      btn.title = a.disabled && a.disabledReason ? a.disabledReason : a.label;
    }
  };
  for (const a of opts.actions?.() ?? []) {
    const btn = makeButton(a.id, a.label, a.icon ?? "circle-large-outline");
    actionButtons.set(a.id, btn);
    // Look the action up at click time so callers can swap behaviour.
    isolate(btn, () =>
      opts
        .actions?.()
        .find((x) => x.id === a.id)
        ?.onSelect(),
    );
  }

  if (opts.openEditor) {
    const o = opts.openEditor;
    isolate(makeButton("open", o.label, o.icon ?? "edit"), () => o.onSelect());
  }

  let copyBtn: HTMLButtonElement | null = null;
  let copyResetTimer: ReturnType<typeof setTimeout> | null = null;
  const writeClipboard = opts.copyText ?? copyToClipboard;
  const resetCopyButton = () => {
    if (!copyBtn || !opts.copy) return;
    swapIcon(copyBtn, "copy");
    const text = opts.copy.getText();
    copyBtn.disabled = text === null;
    if (text === null && opts.copy.disabledReason) {
      copyBtn.setAttribute("aria-label", opts.copy.label);
      copyBtn.title = opts.copy.disabledReason;
    } else {
      setButtonLabel(copyBtn, opts.copy.label);
    }
  };
  if (opts.copy) {
    const copy = opts.copy;
    copyBtn = makeButton("copy", copy.label, "copy");
    const btn = copyBtn;
    isolate(btn, () => {
      const text = copy.getText();
      if (text === null) return;
      void writeClipboard(text).then((ok) => {
        if (destroyed) return;
        swapIcon(btn, ok ? "check" : "error");
        setButtonLabel(btn, ok ? "Copied" : "Could not copy");
        if (copyResetTimer) clearTimeout(copyResetTimer);
        copyResetTimer = later(resetCopyButton, EMBED_COPY_FEEDBACK_MS);
      });
    });
  }

  const menuButton = (
    action: "export" | "more",
    label: string,
    icon: string,
    entries: () => readonly EmbedCardAction[],
  ) => {
    const btn = makeButton(action, label, icon);
    btn.setAttribute("aria-haspopup", "menu");
    btn.setAttribute("aria-expanded", "false");
    isolate(btn, () => {
      if (openHandle) {
        openHandle.close();
        return;
      }
      openHandle = openMenu(btn, toMenuEntries(entries()), {
        placement: "bottom-end",
        label,
        onClose: () => {
          openHandle = null;
        },
      });
    });
    return btn;
  };

  const exportBtn = opts.exportActions
    ? menuButton("export", "Export", "export", opts.exportActions)
    : null;
  const moreBtn = opts.moreActions
    ? menuButton("more", "More actions", "ellipsis", opts.moreActions)
    : null;

  const refresh = () => {
    syncActions();
    resetCopyButton();
    if (exportBtn && opts.exportActions) {
      const entries = opts.exportActions();
      exportBtn.hidden =
        entries.length === 0 || entries.every((e) => e.disabled === true);
    }
    if (moreBtn && opts.moreActions)
      moreBtn.hidden = opts.moreActions().length === 0;
    toolbar.hidden = !Array.from(toolbar.children).some(
      (c) => !(c as HTMLElement).hidden,
    );
  };
  refresh();

  const setState = (state: EmbedViewState, content: Node) => {
    root.dataset.state = state;
    body.replaceChildren(content);
  };

  const showLoading = (label: string) => {
    const loading = div("ui-embed-card-loading");
    loading.setAttribute("role", "status");
    loading.setAttribute("aria-live", "polite");
    const text = document.createElement("span");
    text.textContent = label;
    loading.append(createSpinner({ size: "sm" }), text);
    setState("loading", loading);
  };

  const showError = (o: EmbedErrorOptions) => {
    setState("error", createEmbedErrorState(o));
  };

  const setSaveStatus = (next: EmbedSaveStatus, message?: string) => {
    saveStatus = next;
    for (const t of timers) {
      if (t !== copyResetTimer) {
        clearTimeout(t);
        timers.delete(t);
      }
    }
    status.dataset.status = next;
    if (next === "none") {
      status.hidden = true;
      status.replaceChildren();
      status.removeAttribute("title");
      return;
    }
    status.className = badgeClass(
      SAVE_TONE[next],
      "sm",
      "badge",
      "ui-embed-card-status",
    );
    status.setAttribute("role", next === "error" ? "alert" : "status");
    const icon = createIcon(SAVE_ICON[next], 12);
    if (next === "saving") icon.classList.add("codicon-modifier-spin");
    const text = document.createElement("span");
    text.textContent = EMBED_SAVE_LABEL[next];
    status.replaceChildren(icon, text);
    if (message) status.title = message;
    else status.removeAttribute("title");
    status.hidden = false;
    if (next === "saved") {
      later(() => {
        status.hidden = true;
      }, EMBED_SAVED_HOLD_MS);
    }
  };

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    openHandle?.close();
    for (const t of timers) clearTimeout(t);
    timers.clear();
    for (const fn of cleanups.splice(0)) fn();
    handles.delete(root);
  };

  const handle: EmbedCardHandle = {
    root,
    toolbar,
    body,
    showPreview: (content) => setState("ready", content),
    showLoading,
    showEmpty: (o) => setState("empty", createEmptyState(o)),
    showError,
    showMissing: (o) => setState("missing", createEmbedMissingState(o)),
    showEditor: (content) => setState("edit", content),
    getState: () => root.dataset.state as EmbedViewState,
    setSaveStatus,
    getSaveStatus: () => saveStatus,
    refresh,
    onDestroy: (fn) => {
      cleanups.push(fn);
    },
    destroy,
  };
  handles.set(root, handle);
  return handle;
}

/** Destroys every embed card at or inside `element` (idempotent). */
export function disposeEmbedCards(element: HTMLElement): void {
  const roots = element.matches(".ui-embed-card")
    ? [element]
    : Array.from(element.querySelectorAll<HTMLElement>(".ui-embed-card"));
  for (const r of roots) handles.get(r)?.destroy();
}
