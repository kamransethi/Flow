/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * Renderer-agnostic card for text-based diagrams: the shared embed card with
 * the rendered SVG, copy/export actions, and an in-place split editor
 * (source | live preview, Cancel / Apply to note) with a debounced live preview
 * and a stale-render guard. The renderer (Mermaid today) is supplied by the
 * caller.
 */

import type { Editor } from "@tiptap/core";
import { formatShortcut } from "../core/editorCommands";
import { onExtensionEvent } from "../core/extensionEventBus";
import { createButton, createIcon } from "../core/uiDomButtons";
import {
  createEmbedCard,
  createEmbedErrorState,
  type EmbedCardAction,
  type EmbedCardHandle,
  type EmbedErrorOptions,
  type EmbedType,
} from "../core/uiDomEmbedCard";
import { createEmptyState, createTextarea } from "../core/uiDomFields";
import type { EmptyStateOptions } from "../core/uiDomFields";
import { onFlowThemeChange } from "../shared/flowTheme";
import { copyToClipboard } from "../utils/clipboardUtils";
import { saveEmbedFileAction } from "../core/embedExport";
import { openEditorLabel } from "./contentRenderers/rendererCard";
import { createDiagramCardHeader } from "./diagramCardHeader";

/** Debounce between a keystroke in the split editor and its live re-render. */
export const TEXT_DIAGRAM_PREVIEW_DEBOUNCE_MS = 300;

export type TextDiagramRenderResult<E, S extends { svg: string }> =
  { kind: "stale" } | { kind: "error"; error: E } | ({ kind: "svg" } & S);

export interface TextDiagramRerenderOptions {
  /** Ask the host to bypass CLI availability caches (manual install reload). */
  recheck?: boolean;
}

export interface TextDiagramCardConfig<E, S extends { svg: string }> {
  type: EmbedType;
  /** Card label, e.g. "Mermaid diagram". */
  label: string;
  /** Fence name shown in the inline chip tooltip. */
  fence?: string;
  /** CSS class prefix: `<prefix>-split-wrapper`, `-render-block`, `-source-editor`. */
  classPrefix: string;
  /** Accessible name of the source textarea, e.g. "Mermaid source". */
  sourceLabel: string;
  loadingLabel: string;
  copyLabel: string;
  emptyDiagram: Omit<EmptyStateOptions, "action">;
  render: (
    source: string,
    isStale: () => boolean,
    options?: TextDiagramRerenderOptions,
  ) => Promise<TextDiagramRenderResult<E, S>>;
  mountSvg: (target: HTMLElement, result: S) => void;
  /** Error card options; `onEdit` is set for the card, absent in the live pane. */
  errorOptions: (error: E, onEdit?: () => void) => EmbedErrorOptions;
  /** Extra entries for the More menu. */
  moreActions?: (getContent: () => string) => readonly EmbedCardAction[];
  /**
   * Show the rendered SVG in the diagram viewer tab (spec 170, spec 215).
   * When set, double-click and the primary button open the viewer, and More
   * gets "Edit inline"; an empty or broken diagram still opens the split
   * editor. The source travels with the snapshot for the viewer's source pane.
   */
  openViewer?: (svg: string, source: string) => void;
  /** Apply the edited source to the document. */
  commit: (next: string) => void;
  /** Select the host node (card click, after Cancel/Apply to note). */
  selectNode: () => void;
  /** Initial source. */
  content: string;
  /**
   * Identity for `diagram:edit-inline` requests (spec 252): an insert
   * command naming this editor and node position opens the split editor.
   */
  editInlineTarget?: { editor: Editor; getPos: () => number | undefined };
}

export interface TextDiagramCardHandle {
  card: EmbedCardHandle;
  root: HTMLElement;
  isEditing: () => boolean;
  /** Open the split editor focused; `selectAll` selects the whole source. */
  startEditing: (selectAll?: boolean) => void;
  /** The document changed under the card. */
  setContent: (next: string) => void;
  /** Re-render the preview or the live pane (theme or scheme change). */
  rerender: (options?: TextDiagramRerenderOptions) => void;
  destroy: () => void;
}

interface SplitEditorState {
  textarea: HTMLTextAreaElement;
  live: HTMLElement;
  lines: HTMLElement;
  status: HTMLElement;
  timer: ReturnType<typeof setTimeout> | null;
  /** The root's `draggable` before editing, restored when editing ends. */
  wasDraggable: boolean;
}

function syncSourceLines(state: SplitEditorState): void {
  const count = Math.max(1, state.textarea.value.split("\n").length);
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const line = document.createElement("span");
    line.className = "text-diagram-ln";
    line.textContent = String(i + 1);
    fragment.appendChild(line);
  }
  state.lines.replaceChildren(fragment);
  state.lines.scrollTop = state.textarea.scrollTop;
}

function setSourceState(
  state: SplitEditorState,
  valid: boolean,
  label = valid ? "Valid" : "Invalid",
): void {
  state.status.hidden = false;
  state.status.textContent = label;
  state.status.className = `text-diagram-status ${valid ? "is-valid" : "is-invalid"}`;
  state.status.dataset.state = valid ? "valid" : "invalid";
}

const APPLY_SHORTCUT = { mod: true, key: "Enter" } as const;
const CANCEL_SHORTCUT = { key: "Escape" } as const;
const EXPORT_DISABLED_REASON = "Fix the diagram before exporting it";

function div(className: string): HTMLDivElement {
  const d = document.createElement("div");
  d.className = className;
  return d;
}

export function createTextDiagramCard<E, S extends { svg: string }>(
  config: TextDiagramCardConfig<E, S>,
): TextDiagramCardHandle {
  let currentContent = config.content;
  let lastSvg: string | null = null;
  let renderVersion = 0;
  let liveVersion = 0;
  let editing: SplitEditorState | null = null;

  const card = createEmbedCard({
    type: config.type,
    label: config.label,
    extraClass: `${config.classPrefix}-split-wrapper`,
    openEditor: config.openViewer
      ? {
          label: openEditorLabel("diagram viewer"),
          icon: "screen-full",
          onSelect: () => openViewerOrEdit(),
        }
      : {
          label: openEditorLabel("text editor"),
          icon: "edit",
          onSelect: () => startEditing(),
        },
    copy: {
      label: config.copyLabel,
      getText: () => (currentContent.trim() ? currentContent : null),
      disabledReason: "The diagram is empty",
    },
    exportActions: () => [
      {
        id: "copy-svg",
        label: "Copy as SVG",
        icon: "file-media",
        disabled: !lastSvg,
        disabledReason: EXPORT_DISABLED_REASON,
        onSelect: () => {
          if (lastSvg) void copyToClipboard(lastSvg);
        },
      },
      saveEmbedFileAction({
        format: "svg",
        data: lastSvg,
        name: "diagram",
        disabledReason: EXPORT_DISABLED_REASON,
      }),
    ],
    moreActions: () => [
      ...(config.openViewer
        ? [
            {
              id: "edit-inline",
              label: "Edit inline",
              icon: "edit",
              onSelect: () => startEditing(),
            },
          ]
        : []),
      ...(config.moreActions?.(() => currentContent) ?? []),
    ],
  });
  const root = card.root;
  const headerHandle = createDiagramCardHeader({
    formatId: config.type,
    mode: "inline",
    fence: config.fence,
  });
  root.prepend(headerHandle.header);
  root.setAttribute("aria-label", `${headerHandle.label} \u00b7 Inline`);

  // ── Preview ────────────────────────────────────────────────────────────
  const renderPreview = async (options: TextDiagramRerenderOptions = {}) => {
    const version = ++renderVersion;
    if (editing) return;
    if (!currentContent.trim()) {
      lastSvg = null;
      card.showEmpty({
        ...config.emptyDiagram,
        action: { label: "Edit diagram", onClick: () => startEditing() },
      });
      card.refresh();
      return;
    }
    if (card.getState() !== "ready") card.showLoading(config.loadingLabel);
    const result = await config.render(
      currentContent,
      () => version !== renderVersion || editing !== null,
      options,
    );
    if (version !== renderVersion || editing || result.kind === "stale") {
      return;
    }
    if (result.kind === "error") {
      lastSvg = null;
      card.showError(config.errorOptions(result.error, () => startEditing()));
    } else {
      lastSvg = result.svg;
      const block = div(`${config.classPrefix}-render-block`);
      config.mountSvg(block, result);
      card.showPreview(block);
    }
    card.refresh();
  };

  // ── Split editor ───────────────────────────────────────────────────────
  const renderLive = async (options: TextDiagramRerenderOptions = {}) => {
    const state = editing;
    if (!state) return;
    const version = ++liveVersion;
    const code = state.textarea.value;
    if (!code.trim()) {
      state.textarea.removeAttribute("aria-invalid");
      setSourceState(state, true, "Empty");
      state.live.replaceChildren(
        createEmptyState({ title: "Nothing to preview yet" }),
      );
      return;
    }
    const result = await config.render(
      code,
      () => version !== liveVersion || editing !== state,
      options,
    );
    if (version !== liveVersion || editing !== state) return;
    if (result.kind === "stale") return;
    if (result.kind === "error") {
      state.textarea.setAttribute("aria-invalid", "true");
      setSourceState(state, false);
      state.live.replaceChildren(
        createEmbedErrorState(config.errorOptions(result.error)),
      );
    } else {
      state.textarea.removeAttribute("aria-invalid");
      setSourceState(state, true);
      config.mountSvg(state.live, result);
    }
  };

  const scheduleLive = () => {
    const state = editing;
    if (!state) return;
    if (state.timer) clearTimeout(state.timer);
    state.timer = setTimeout(() => {
      state.timer = null;
      void renderLive();
    }, TEXT_DIAGRAM_PREVIEW_DEBOUNCE_MS);
  };

  const finishEditing = (apply: boolean) => {
    const state = editing;
    if (!state) return;
    if (state.timer) clearTimeout(state.timer);
    editing = null;
    root.draggable = state.wasDraggable;
    liveVersion++;
    const next = state.textarea.value;
    if (apply && next !== currentContent) {
      currentContent = next;
      config.commit(next);
    }
    void renderPreview();
    config.selectNode();
  };

  /** The viewer when there is a drawing to show, else the split editor. */
  function openViewerOrEdit() {
    if (config.openViewer && lastSvg && !editing)
      config.openViewer(lastSvg, currentContent);
    else startEditing();
  }

  function startEditing(selectAll = false) {
    if (editing) {
      editing.textarea.focus();
      if (selectAll) editing.textarea.select();
      return;
    }
    const source = div("ui-embed-card-source");
    const paneHead = div("text-diagram-panehead");
    const fileTab = document.createElement("span");
    fileTab.className = "text-diagram-filetab";
    fileTab.append(
      createIcon("file-code", 14),
      document.createTextNode(config.label),
    );
    const sourceLabel = document.createElement("span");
    sourceLabel.textContent = "Source";
    const spacer = document.createElement("span");
    spacer.className = "text-diagram-spacer";
    const status = document.createElement("span");
    status.className = "text-diagram-status";
    status.hidden = true;
    paneHead.append(fileTab, sourceLabel, spacer, status);

    const codeWrap = div("text-diagram-code");
    const lines = div("text-diagram-lines");
    lines.setAttribute("aria-hidden", "true");
    const textarea = createTextarea({
      value: currentContent,
      rows: 12,
      ariaLabel: config.sourceLabel,
      className: `${config.classPrefix}-source-editor`,
    });
    textarea.spellcheck = false;
    textarea.setAttribute("autocapitalize", "off");
    codeWrap.append(lines, textarea);
    source.append(paneHead, codeWrap);

    const live = div("ui-embed-card-live");
    live.setAttribute("aria-live", "polite");
    live.setAttribute("aria-label", "Live preview");

    const split = div("ui-embed-card-split");
    split.append(source, live);

    const footer = div("ui-embed-card-footer");
    const hint = document.createElement("span");
    hint.className = "ui-embed-card-footer-hint";
    hint.textContent = `${formatShortcut(APPLY_SHORTCUT)} to apply · ${formatShortcut(CANCEL_SHORTCUT)} to cancel`;
    footer.append(
      hint,
      createButton({
        label: "Cancel",
        variant: "ghost",
        size: "sm",
        onClick: () => finishEditing(false),
      }),
      createButton({
        label: "Apply to note",
        variant: "primary",
        size: "sm",
        iconStart: "check",
        onClick: () => finishEditing(true),
      }),
    );

    const wrapper = div("ui-embed-card-editor");
    wrapper.append(split, footer);

    // ProseMirror makes a draggable node's root draggable, and a draggable
    // ancestor turns a mouse drag in the textarea into a drag of the whole
    // card. While editing, a drag selects text instead.
    editing = {
      textarea,
      live,
      lines,
      status,
      timer: null,
      wasDraggable: root.draggable,
    };
    root.draggable = false;
    syncSourceLines(editing);
    textarea.addEventListener("input", () => {
      if (editing) syncSourceLines(editing);
      scheduleLive();
    });
    textarea.addEventListener("scroll", () => {
      if (editing) editing.lines.scrollTop = editing.textarea.scrollTop;
    });
    textarea.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        finishEditing(false);
      } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        e.stopPropagation();
        finishEditing(true);
      }
    });

    card.showEditor(wrapper);
    void renderLive();
    textarea.focus();
    if (selectAll) textarea.select();
  }

  // An insert command for this card opens the source editor straight away,
  // template selected, so typing edits the diagram (spec 252).
  const offEditInline = config.editInlineTarget
    ? onExtensionEvent("diagram:edit-inline", ({ editor, pos }) => {
        const target = config.editInlineTarget;
        if (target && editor === target.editor && target.getPos() === pos) {
          startEditing(true);
        }
      })
    : null;

  // ── Events ─────────────────────────────────────────────────────────────
  // Everything interactive inside the card belongs to the card, not to
  // ProseMirror (keys in the source, clicks on toolbar/footer/state buttons).
  root.addEventListener("click", (e) => {
    if (isCardControl(e.target) || editing) return;
    config.selectNode();
  });
  root.addEventListener("dblclick", (e) => {
    if (isCardControl(e.target) || editing) return;
    openViewerOrEdit();
  });
  // Belt and braces for the draggable switch above: no drag of the card, or
  // of text into the document, starts from the split editor.
  root.addEventListener("dragstart", (e) => {
    if (editing && e.target instanceof Node && root.contains(e.target)) {
      e.preventDefault();
    }
  });

  const rerender = (options: TextDiagramRerenderOptions = {}): void => {
    if (editing) void renderLive(options);
    else void renderPreview(options);
  };
  const offThemeChange = onFlowThemeChange(() => rerender());

  card.showLoading(config.loadingLabel);
  void renderPreview();

  return {
    card,
    root,
    isEditing: () => editing !== null,
    startEditing,
    setContent: (next) => {
      if (currentContent === next) return;
      currentContent = next;
      if (editing) card.refresh();
      else void renderPreview();
    },
    rerender,
    destroy: () => {
      offEditInline?.();
      renderVersion++;
      liveVersion++;
      if (editing?.timer) clearTimeout(editing.timer);
      editing = null;
      offThemeChange();
      card.destroy();
    },
  };
}

/** True for events that belong to the card chrome, not to ProseMirror. */
export function isCardControl(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    Boolean(
      target.closest(
        ".ui-embed-card-chrome, .ui-embed-card-editor, .ui-embed-card-body button",
      ),
    )
  );
}

/** 1-based index of the node at `getPos()` among nodes of `typeName`. */
export function linkedDiagramIndex(
  editor: { state: { doc: Parameters<typeof diagramIndex>[0] } },
  getPos: () => number | undefined,
  typeName = "linkedContent",
): number {
  const pos = getPos();
  return typeof pos === "number"
    ? diagramIndex(editor.state.doc, typeName, pos)
    : 1;
}

/**
 * 1-based position of the node at `pos` among the document's nodes of the
 * same type (spec 170: names the diagram viewer tab, "Mermaid 2").
 */
export function diagramIndex(
  doc: {
    descendants: (
      f: (node: { type: { name: string } }, pos: number) => boolean | void,
    ) => void;
  },
  typeName: string,
  pos: number,
): number {
  let index = 0;
  doc.descendants((node, at) => {
    if (at > pos) return false;
    if (node.type.name === typeName) index++;
    return true;
  });
  return Math.max(1, index);
}
