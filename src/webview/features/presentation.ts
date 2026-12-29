import {
  emitExtensionEvent,
  onExtensionEvent,
} from "../core/extensionEventBus";
import { Extension, type Editor } from "@tiptap/core";
import { createRoot, type Root } from "react-dom/client";
import { createElement } from "react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { PresentationControls } from "../components/PresentationControls";
import { registerEditorFeature } from "../core/featureRegistry";
import { onHostMessage } from "../core/hostMessageRouter";
import { MessageType } from "../../shared/messageTypes";
import { pageViewPlugin } from "../core/pageViewPlugin";
import {
  createPresentationOverlay,
  isPresentationSlideBoundary as isSlideBoundary,
  isPresentationSlideDivider as isSlideDivider,
  parseDirectivesFromComment,
  partitionSlides,
  presentationKeyAction,
  type PresentationOverlayController,
} from "../utils/presentationPanels";
import "./presentation.css";

export { parseDirectivesFromComment, partitionSlides, presentationKeyAction };
export type { PresentationKeyAction } from "../utils/presentationPanels";
// ─── Module Level State ──────────────────────────────────────────────────────
let activeEditor: Editor | null = null;
let isPresentationActive = false;
let activeSlideIndex = 0;
let totalSlides = 1;
let renderControls: (() => void) | null = null;
let controlsRoot: Root | null = null;
/** Editable state before presenting; restored on exit. */
let wasEditable = true;
let fontSz = 1.0;
let pageWidthPct = 100; // % of the stage
let divType: DividerType = "hr";
let overlay: PresentationOverlayController | null = null;

export type DividerType = "hr" | "h1" | "h12" | "none";

// Text scales from 1.0x (editor's normal size) up to 1.5x — large enough to
// read from a distance without ballooning to the old 3.0x ("stupid big").
export const FONT_SIZE_MIN = 1.0;
export const FONT_SIZE_MAX = 1.5;
// Width floor is the midpoint of the old 30–100% range: below that the slide
// column was too narrow to be usable. Max stays 100% (full stage width).
export const PAGE_WIDTH_MIN = 65;
export const PAGE_WIDTH_MAX = 100;

/**
 * Settings persisted globally via VS Code configuration (all documents, all
 * workspaces) — pushed in on every SETTINGS_UPDATE by webviewSettings.ts,
 * applied the next time presentation mode is entered. Replaces the old
 * per-tab `vscode.getState()`/`setState()` approach, which reset whenever a
 * different document tab or workspace was opened.
 */
const persisted = {
  fontSize: fontSz,
  pageWidthPct,
  dividerType: divType as DividerType,
};

export function applyPersistedPresentationSettings(update: {
  fontSize?: number;
  pageWidthPct?: number;
  dividerType?: DividerType;
}): void {
  if (typeof update.fontSize === "number") persisted.fontSize = update.fontSize;
  if (typeof update.pageWidthPct === "number")
    persisted.pageWidthPct = update.pageWidthPct;
  if (update.dividerType) persisted.dividerType = update.dividerType;
}

/** Persist a single presentation setting globally (all documents, all workspaces). */
function persistSetting(key: string, value: number | string): void {
  emitExtensionEvent("updateSetting", {
    key: `flow.${key}`,
    value,
  });
}

interface Directives {
  backgroundColor?: string;
  color?: string;
  class?: string;
  paginate?: boolean;
  [key: string]: any;
}

const computedSlidesDirectives: Directives[] = [];

// ─── Native ProseMirror Decoration Plugin ────────────────────────────────────
export const presentationPluginKey = new PluginKey("presentationMode");

export const presentationPlugin = new Plugin({
  key: presentationPluginKey,
  state: {
    init() {
      return { activeSlideIndex: 0, dividerType: "hr" };
    },
    apply(tr, value) {
      const action = tr.getMeta(presentationPluginKey);
      if (action) {
        return { ...value, ...action };
      }
      return value;
    },
  },
  props: {
    decorations(state) {
      if (!isPresentationActive) return null;

      const pluginState = presentationPluginKey.getState(state);
      const currentActiveIdx =
        pluginState?.activeSlideIndex ?? activeSlideIndex;
      const currentDivType = pluginState?.dividerType ?? divType;

      const decos: Decoration[] = [];
      let currentSlide = 0;

      state.doc.forEach((node, pos) => {
        const isHr = node.type.name === "horizontalRule";
        const isH1 = node.type.name === "heading" && node.attrs.level === 1;
        const isH2 = node.type.name === "heading" && node.attrs.level === 2;

        const isDivider = isSlideDivider(currentDivType, isHr);
        const isNewSlide = isSlideBoundary(currentDivType, isHr, isH1, isH2);

        if (isNewSlide && pos > 0) {
          currentSlide++;
        }

        if (isDivider) {
          decos.push(
            Decoration.node(pos, pos + node.nodeSize, {
              class: "presentation-hidden slide-hidden",
            }),
          );
        } else if (currentSlide !== currentActiveIdx) {
          decos.push(
            Decoration.node(pos, pos + node.nodeSize, {
              class: "slide-hidden",
            }),
          );
        }
      });

      return DecorationSet.create(state.doc, decos);
    },
  },
});

export const PresentationModeExtension = Extension.create({
  name: "presentationMode",
  addProseMirrorPlugins() {
    return [presentationPlugin, pageViewPlugin];
  },
});

function getSlideCount(doc: any, dividerType: DividerType): number {
  let currentSlide = 0;
  doc.forEach((node: any, pos: any) => {
    const isHr = node.type.name === "horizontalRule";
    const isH1 = node.type.name === "heading" && node.attrs.level === 1;
    const isH2 = node.type.name === "heading" && node.attrs.level === 2;

    const isNewSlide = isSlideBoundary(dividerType, isHr, isH1, isH2);

    if (isNewSlide && pos > 0) {
      currentSlide++;
    }
  });
  return currentSlide + 1;
}

function compileDocDirectives(doc: any, dividerType: DividerType) {
  const globalState: Record<string, string> = {};
  computedSlidesDirectives.length = 0;

  let currentSlide = 0;
  computedSlidesDirectives[0] = {};

  doc.forEach((node: any, pos: any) => {
    const isHr = node.type.name === "horizontalRule";
    const isH1 = node.type.name === "heading" && node.attrs.level === 1;
    const isH2 = node.type.name === "heading" && node.attrs.level === 2;

    const isNewSlide = isSlideBoundary(dividerType, isHr, isH1, isH2);

    if (isNewSlide && pos > 0) {
      computedSlidesDirectives[currentSlide] = {
        ...globalState,
        ...computedSlidesDirectives[currentSlide],
      };

      currentSlide++;
      computedSlidesDirectives[currentSlide] = {};
    }

    if (node.type.name === "htmlCommentBlock") {
      const text = node.textContent || "";
      const parsed = parseDirectivesFromComment(text);

      Object.entries(parsed).forEach(([key, value]) => {
        if (key.startsWith("_")) {
          computedSlidesDirectives[currentSlide][key.slice(1)] = value;
        } else {
          globalState[key] = value;
        }
      });
    }
  });

  computedSlidesDirectives[currentSlide] = {
    ...globalState,
    ...computedSlidesDirectives[currentSlide],
  };
}
// ─── Slide Visibility Toggler ────────────────────────────────────────────────
function applySlideDirectives(activeSlideIdx: number) {
  const editorEl = document.querySelector(".ProseMirror") as HTMLElement | null;
  if (!editorEl) return;

  const dirs = computedSlidesDirectives[activeSlideIdx] || {};

  // 1. Background Color
  if (dirs.backgroundColor) {
    editorEl.style.setProperty("--presentation-bg", dirs.backgroundColor);
  } else {
    editorEl.style.removeProperty("--presentation-bg");
  }
  // 2. Text Color
  if (dirs.color) {
    editorEl.style.setProperty("--presentation-color", dirs.color);
  } else {
    editorEl.style.removeProperty("--presentation-color");
  }

  // 3. Class (lead)
  if (dirs.class === "lead") {
    editorEl.classList.add("slide-lead-active");
  } else {
    editorEl.classList.remove("slide-lead-active");
  }
}

// ─── Repartition & Refresh ───────────────────────────────────────────────────
function repartitionAndRefresh() {
  if (!activeEditor) return;

  const { doc } = activeEditor.state;
  totalSlides = getSlideCount(doc, divType);

  compileDocDirectives(doc, divType);

  if (activeSlideIndex >= totalSlides) {
    // DIAGNOSTIC (spec 103 known issue): entering presentation sometimes lands
    // on the last page instead of the caret's page. If this fires right after
    // enterPresentationMode, the initial cursor->slide lookup produced an
    // out-of-range index and got clamped here — that's the smoking gun.
    console.warn("[Flow] presentation: clamping out-of-range slide index", {
      activeSlideIndex,
      totalSlides,
    });
    activeSlideIndex = Math.max(0, totalSlides - 1);
  }

  // Dispatch transaction to redraw native ProseMirror decorations with updated config
  const tr = activeEditor.state.tr.setMeta(presentationPluginKey, {
    activeSlideIndex,
    dividerType: divType,
  });
  activeEditor.view.dispatch(tr);

  applySlideDirectives(activeSlideIndex);
  renderControls?.();
  overlay?.refresh();
}

// ─── Slide Navigation Callback ───────────────────────────────────────────────
function focusCursorOnSlide(slideIdx: number) {
  if (!activeEditor) return;

  const { doc } = activeEditor.state;
  let currentSlide = 0;
  let targetPos = -1;

  doc.forEach((node, pos) => {
    if (targetPos !== -1) return;

    const isHr = node.type.name === "horizontalRule";
    const isH1 = node.type.name === "heading" && node.attrs.level === 1;
    const isH2 = node.type.name === "heading" && node.attrs.level === 2;

    const isNewSlide = isSlideBoundary(divType, isHr, isH1, isH2);

    if (isNewSlide && pos > 0) {
      currentSlide++;
    }

    const isComment = /^(?:html|obsidian)Comment/.test(node.type.name);

    if (currentSlide === slideIdx && !isHr && !isComment) {
      targetPos = pos;
    }
  });

  if (targetPos !== -1) {
    try {
      activeEditor.commands.setTextSelection(targetPos + 1);
      activeEditor.commands.focus();

      const domNode = activeEditor.view.nodeDOM(
        targetPos,
      ) as HTMLElement | null;
      domNode?.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (err) {
      console.warn("[Flow] Failed to position selection:", err);
    }
  }
}

function goToSlide(slideIdx: number) {
  if (slideIdx < 0 || slideIdx >= totalSlides || !activeEditor) return;
  activeSlideIndex = slideIdx;

  const tr = activeEditor.state.tr.setMeta(presentationPluginKey, {
    activeSlideIndex,
    dividerType: divType,
  });
  activeEditor.view.dispatch(tr);

  applySlideDirectives(activeSlideIndex);
  renderControls?.();
  overlay?.refresh();

  focusCursorOnSlide(activeSlideIndex);
}

// ─── Selection → Slide Sync ──────────────────────────────────────────────────
// Follow the cursor so that clicking a heading in the navigation pane, clicking
// into slide content, or arrowing past a slide boundary reveals the matching
// slide. The `!==` guard makes this safe against feedback from goToSlide's own
// cursor move (same index → no-op), so there is no transition loop.
function handleSelectionUpdate() {
  if (!isPresentationActive || !activeEditor) return;

  const { state } = activeEditor;
  const { $from } = state.selection;
  if ($from.depth === 0) return;

  try {
    const cursorBoundaryPos = $from.before(1);
    let currentSlide = 0;
    let selectedSlideIdx = 0;

    state.doc.forEach((node, pos) => {
      const isHr = node.type.name === "horizontalRule";
      const isH1 = node.type.name === "heading" && node.attrs.level === 1;
      const isH2 = node.type.name === "heading" && node.attrs.level === 2;

      const isNewSlide = isSlideBoundary(divType, isHr, isH1, isH2);

      if (isNewSlide && pos > 0) currentSlide++;
      if (pos === cursorBoundaryPos) selectedSlideIdx = currentSlide;
    });

    if (selectedSlideIdx !== activeSlideIndex) {
      activeSlideIndex = selectedSlideIdx;
      const tr = activeEditor.state.tr.setMeta(presentationPluginKey, {
        activeSlideIndex,
        dividerType: divType,
      });
      activeEditor.view.dispatch(tr);
      applySlideDirectives(activeSlideIndex);
      renderControls?.();
      overlay?.refresh();
    }
  } catch {
    // ProseMirror can fail to map a position mid-transaction; ignore safely.
  }
}

// ─── Keyboard Event Listeners ────────────────────────────────────────────────
const CONTROLS_MOUNT_CLASS = "presentation-controls-mount";

function isInsideControls(target: EventTarget | null): boolean {
  return (
    target instanceof Element && !!target.closest(`.${CONTROLS_MOUNT_CLASS}`)
  );
}

function handleKeyDown(e: KeyboardEvent) {
  if (!isPresentationActive) return;
  if (overlay?.handleKeyDown(e)) return;
  const action = presentationKeyAction(e);
  if (!action) return;
  // Keys typed into the controls (slider arrows, select, focused buttons) are
  // theirs; only Escape still leaves the presentation from there.
  if (action !== "exit" && isInsideControls(e.target)) return;

  e.preventDefault();
  e.stopPropagation();
  switch (action) {
    case "exit":
      exitPresentationMode();
      return;
    case "first":
      goToSlide(0);
      return;
    case "last":
      goToSlide(totalSlides - 1);
      return;
    case "next":
      goToSlide(activeSlideIndex + 1);
      return;
    case "prev":
      goToSlide(activeSlideIndex - 1);
      return;
  }
}

// ─── Controls fade-out ───────────────────────────────────────────────────────
/** How long the controls stay up after the last mouse move. */
export const CONTROLS_HIDE_DELAY_MS = 2000;

let hideTimer: ReturnType<typeof setTimeout> | null = null;
let pointerOverControls = false;
let focusInControls = false;

function setControlsVisible(visible: boolean) {
  const mount = document.querySelector<HTMLElement>(`.${CONTROLS_MOUNT_CLASS}`);
  if (mount) mount.dataset.visible = visible ? "true" : "false";
  document.body.classList.toggle("presentation-idle", !visible);
}

function clearHideTimer() {
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = null;
}

/** Show the controls, then hide them after the delay unless they are in use. */
function revealControls() {
  if (!isPresentationActive) return;
  setControlsVisible(true);
  clearHideTimer();
  if (pointerOverControls || focusInControls) return;
  hideTimer = setTimeout(() => {
    hideTimer = null;
    setControlsVisible(false);
  }, CONTROLS_HIDE_DELAY_MS);
}

const onPointerEnterControls = () => {
  pointerOverControls = true;
  revealControls();
};
const onPointerLeaveControls = () => {
  pointerOverControls = false;
  revealControls();
};
const onFocusInControls = () => {
  focusInControls = true;
  revealControls();
};
const onFocusOutControls = (e: FocusEvent) => {
  if (isInsideControls(e.relatedTarget)) return;
  focusInControls = false;
  revealControls();
};

function startControlsAutoHide(mount: HTMLElement) {
  pointerOverControls = false;
  focusInControls = false;
  mount.addEventListener("mouseenter", onPointerEnterControls);
  mount.addEventListener("mouseleave", onPointerLeaveControls);
  mount.addEventListener("focusin", onFocusInControls);
  mount.addEventListener("focusout", onFocusOutControls);
  document.addEventListener("mousemove", revealControls);
  revealControls();
}

function stopControlsAutoHide(mount: HTMLElement | null) {
  clearHideTimer();
  document.removeEventListener("mousemove", revealControls);
  if (mount) {
    mount.removeEventListener("mouseenter", onPointerEnterControls);
    mount.removeEventListener("mouseleave", onPointerLeaveControls);
    mount.removeEventListener("focusin", onFocusInControls);
    mount.removeEventListener("focusout", onFocusOutControls);
  }
  document.body.classList.remove("presentation-idle");
}

// ─── Mount & Unmount Controls Overlay ────────────────────────────────────────
function mountControls() {
  let mount = document.querySelector<HTMLElement>(`.${CONTROLS_MOUNT_CLASS}`);
  if (!mount) {
    mount = document.createElement("div");
    mount.className = CONTROLS_MOUNT_CLASS;
    document.body.appendChild(mount);
  }

  const render = () => {
    if (!controlsRoot) {
      controlsRoot = createRoot(mount!);
    }
    controlsRoot.render(
      createElement(PresentationControls, {
        activeSlide: activeSlideIndex + 1,
        totalSlides,
        documentName: getPresentationDocumentName(),
        onNext: () => goToSlide(activeSlideIndex + 1),
        onPrev: () => goToSlide(activeSlideIndex - 1),
        onExit: exitPresentationMode,
        onOverview: () => overlay?.openOverview(),
        onPresenter: () => overlay?.openPresenter(),
        fontSize: fontSz,
        minFontSize: FONT_SIZE_MIN, // 1.0 == the editor's normal font size
        maxFontSize: FONT_SIZE_MAX,
        onFontSizeChange: (sz) => {
          fontSz = sz;
          persisted.fontSize = sz;
          applyFontScale(sz);
          persistSetting("presentationFontSize", sz);
          render(); // Trigger re-render so React receives the updated fontSize prop!
        },
        pageWidthPct,
        minPageWidthPct: PAGE_WIDTH_MIN,
        onPageWidthChange: (pct) => {
          pageWidthPct = pct;
          persisted.pageWidthPct = pct;
          applyPageWidth(pct);
          persistSetting("presentationPageWidthPct", pct);
          render();
        },
        dividerType: divType,
        onDividerTypeChange: (type) => {
          divType = type;
          persisted.dividerType = type;
          persistSetting("presentationDividerType", type);
          repartitionAndRefresh();
        },
      }),
    );
  };

  applyFontScale(fontSz);
  applyPageWidth(pageWidthPct);

  render();
  return render;
}

/** Scale slide text via the --presentation-scale custom property (1 == editor font). */
function applyFontScale(scale: number) {
  const editorEl = document.querySelector(
    ".markdown-editor",
  ) as HTMLElement | null;
  editorEl?.style.setProperty("--presentation-scale", String(scale));
}

/** Set the page width (% of the stage) via the --presentation-width custom property. */
function applyPageWidth(pct: number) {
  const editorEl = document.querySelector(
    ".markdown-editor",
  ) as HTMLElement | null;
  editorEl?.style.setProperty("--presentation-width", String(pct));
}

/**
 * The controls keep their own dark scope so they recede over any slide
 * (UX review 10.2: presentation chrome keeps its dark override). The rest of
 * the editor chrome is hidden by presentation.css while presenting.
 */
function setChromeTheme(dark: boolean) {
  const el = document.querySelector(`.${CONTROLS_MOUNT_CLASS}`);
  if (!el) return;
  if (dark) el.setAttribute("data-theme", "dark");
  else el.removeAttribute("data-theme");
}

// ─── Presentation Lifecycles ─────────────────────────────────────────────────
function enterPresentationMode() {
  if (isPresentationActive || !activeEditor) return;

  isPresentationActive = true;
  overlay?.close();
  overlay?.resetTimer();
  document.body.classList.add("presentation-mode-active");
  emitExtensionEvent("presentationModeChanged", { active: true });
  // A stage, not an editor: Space and the arrows advance slides instead of
  // typing or moving the caret. Restored on exit.
  wasEditable = activeEditor.isEditable;
  activeEditor.setEditable(false, false);

  // Apply the globally-persisted settings (all documents, all workspaces —
  // see `persisted` / applyPersistedPresentationSettings() above).
  fontSz = persisted.fontSize;
  pageWidthPct = persisted.pageWidthPct;
  divType = persisted.dividerType;

  const { doc } = activeEditor.state;
  totalSlides = getSlideCount(doc, divType);
  compileDocDirectives(doc, divType);

  // Determine starting slide index based on current cursor line
  const { state } = activeEditor;
  const { $from } = state.selection;
  activeSlideIndex = 0;

  if ($from.depth > 0) {
    try {
      const cursorBoundaryPos = $from.before(1);
      let currentSlide = 0;
      let matched = false;

      state.doc.forEach((node, pos) => {
        const isHr = node.type.name === "horizontalRule";
        const isH1 = node.type.name === "heading" && node.attrs.level === 1;
        const isH2 = node.type.name === "heading" && node.attrs.level === 2;

        const isNewSlide = isSlideBoundary(divType, isHr, isH1, isH2);

        if (isNewSlide && pos > 0) {
          currentSlide++;
        }

        if (pos === cursorBoundaryPos) {
          activeSlideIndex = currentSlide;
          matched = true;
        }
      });

      // DIAGNOSTIC (spec 103 known issue): entering presentation occasionally
      // lands on the wrong page instead of the caret's page. If this fires,
      // `cursorBoundaryPos` didn't line up with any top-level node — that's
      // the root cause to chase next.
      if (!matched) {
        console.warn(
          "[Flow] presentation: caret->slide lookup found no matching node; defaulting to slide 0",
          { cursorBoundaryPos, selectionFrom: state.selection.from, divType },
        );
      }
    } catch (err) {
      console.warn(
        "[Flow] Failed to resolve cursor slide on presentation startup:",
        err,
      );
    }
  } else {
    // DIAGNOSTIC (spec 103 known issue): selection was at the document root
    // (depth 0) when entering presentation, so we couldn't resolve a caret
    // slide at all and defaulted to slide 0.
    console.warn(
      "[Flow] presentation: selection depth is 0 on entry; defaulting to slide 0",
      { selectionFrom: state.selection.from },
    );
  }

  // Set up decoration active states on the ProseMirror Plugin state
  const tr = activeEditor.state.tr.setMeta(presentationPluginKey, {
    activeSlideIndex,
    dividerType: divType,
  });
  activeEditor.view.dispatch(tr);

  // Set up visual states
  applySlideDirectives(activeSlideIndex);
  renderControls = mountControls();

  // Re-partition slides on document edits (slide count / directives may change)
  // and keep the visible slide in sync with the cursor (nav-pane clicks, clicks
  // into content, arrowing past a boundary).
  activeEditor.on("update", repartitionAndRefresh);
  activeEditor.on("selectionUpdate", handleSelectionUpdate);

  // Dark controls that fade after a pause (controls mount now exists).
  setChromeTheme(true);
  const controlsMount = document.querySelector<HTMLElement>(
    `.${CONTROLS_MOUNT_CLASS}`,
  );
  if (controlsMount) startControlsAutoHide(controlsMount);

  // Focus the editor viewport, then reveal the starting slide.
  activeEditor.commands.focus();
  focusCursorOnSlide(activeSlideIndex);
}

function exitPresentationMode() {
  if (!isPresentationActive || !activeEditor) return;

  isPresentationActive = false;
  overlay?.close();
  overlay?.resetTimer();
  document.body.classList.remove("presentation-mode-active");
  emitExtensionEvent("presentationModeChanged", { active: false });
  stopControlsAutoHide(
    document.querySelector<HTMLElement>(`.${CONTROLS_MOUNT_CLASS}`),
  );
  activeEditor.setEditable(wasEditable, false);

  // Dispatch meta update to remove all slide-hidden decorations natively
  const tr = activeEditor.state.tr.setMeta(presentationPluginKey, {
    activeSlideIndex: 0,
    dividerType: "hr",
  });
  activeEditor.view.dispatch(tr);

  // Strip presentation layout styles and active variables
  const editorEl = document.querySelector(".ProseMirror") as HTMLElement | null;
  if (editorEl) {
    editorEl.style.removeProperty("--presentation-bg");
    editorEl.style.removeProperty("--presentation-color");
    editorEl.style.removeProperty("--presentation-scale");
    editorEl.style.removeProperty("--presentation-width");
    editorEl.classList.remove("slide-lead-active");
  }

  // Unmount floating controls React tree and overlay DOM
  if (controlsRoot) {
    controlsRoot.unmount();
    controlsRoot = null;
    renderControls = null;
  }
  document.querySelector(`.${CONTROLS_MOUNT_CLASS}`)?.remove();

  // Unhook TipTap events
  activeEditor.off("update", repartitionAndRefresh);
  activeEditor.off("selectionUpdate", handleSelectionUpdate);

  // Restore editor viewport focus
  activeEditor.commands.focus();
}

function getPresentationDocumentName(): string {
  const fsPath = window.__editorDocumentFsPath ?? "";
  const leaf = fsPath.split(/[\\/]/).filter(Boolean).pop();
  return leaf || "Document";
}

overlay = createPresentationOverlay({
  isActive: () => isPresentationActive,
  getEditor: () => activeEditor,
  getDividerType: () => divType,
  getActiveSlide: () => activeSlideIndex,
  getDocumentName: getPresentationDocumentName,
  slideCount: () => totalSlides,
  goToSlide: (index) => goToSlide(index),
  exit: () => exitPresentationMode(),
});

// ─── Global Event Listeners ──────────────────────────────────────────────────
// Both entry points run the same code: the toolbar's `view.present` action
// (appCommands.ts → togglePresentationMode) and the host "Start presentation"
// command (START_PRESENTATION, which only starts and never toggles off).
onExtensionEvent("togglePresentationMode", () => {
  if (isPresentationActive) {
    exitPresentationMode();
  } else {
    enterPresentationMode();
  }
});

onHostMessage(MessageType.START_PRESENTATION, () => {
  enterPresentationMode();
});

// Capture phase so the presenter keys win over ProseMirror and the toolbar.
window.addEventListener("keydown", handleKeyDown, true);

// ─── Feature Registration ────────────────────────────────────────────────────
registerEditorFeature("presentationMode", {
  onSettings(message) {
    applyPersistedPresentationSettings({
      fontSize:
        typeof message.presentationFontSize === "number"
          ? message.presentationFontSize
          : undefined,
      pageWidthPct:
        typeof message.presentationPageWidthPct === "number"
          ? message.presentationPageWidthPct
          : undefined,
      dividerType:
        typeof message.presentationDividerType === "string"
          ? (message.presentationDividerType as DividerType)
          : undefined,
    });
  },
  onInit(editor) {
    activeEditor = editor;
    return () => {
      exitPresentationMode();
      activeEditor = null;
    };
  },
});
