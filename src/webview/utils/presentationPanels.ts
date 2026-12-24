/**
 * Presentation helpers and overlay panels (overview, presenter view).
 * Pure DOM builders for presentation stage features; no editor feature imports.
 */
import type { Editor } from "@tiptap/core";
import {
  cleanPreviewNode,
  formatPresentationTimer,
  renderOverviewPanel,
  renderPresenterPanel,
} from "./presentationOverlay";

export { formatPresentationTimer };

export type PresentationDividerType = "hr" | "h1" | "h12" | "none";

export interface PresentationSlideView {
  index: number;
  title: string;
  notes: string;
  nodes: HTMLElement[];
}

export function isPresentationSlideDivider(
  dividerType: PresentationDividerType,
  isHr: boolean,
): boolean {
  return dividerType !== "none" && isHr;
}

export function isPresentationSlideBoundary(
  dividerType: PresentationDividerType,
  isHr: boolean,
  isH1: boolean,
  isH2: boolean,
): boolean {
  if (dividerType === "none") return false;
  if (isHr) return true;
  if (dividerType === "h1") return isH1;
  if (dividerType === "h12") return isH1 || isH2;
  return false;
}

export function parseDirectivesFromComment(
  text: string,
): Record<string, string> {
  const result: Record<string, string> = {};
  const cleanText = text.replace(/^<!--+\s*/, "").replace(/\s*--+>$/, "");
  const lines = cleanText.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//"))
      continue;

    const colonIdx = trimmed.indexOf(":");
    if (colonIdx > 0) {
      const key = trimmed.slice(0, colonIdx).trim();
      const value = trimmed.slice(colonIdx + 1).trim();
      result[key] = value.replace(/^['"]|['"]$/g, "");
    }
  }
  return result;
}

const DIRECTIVE_KEY =
  /^(?:backgroundColor|color|class|paginate|_[A-Za-z][\w-]*)$/;

/** Speaker notes are HTML comments that are not MARP directives. */
export function parseSpeakerNotes(raw: string): string | null {
  const clean = raw
    .trim()
    .replace(/^<!--+/, "")
    .replace(/--+>$/, "")
    .trim();
  if (!clean) return null;
  const lines = clean.split(/\r?\n/);
  let allDirectives = true;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//"))
      continue;
    const colon = trimmed.indexOf(":");
    if (colon <= 0) {
      allDirectives = false;
      break;
    }
    const key = trimmed.slice(0, colon).trim();
    if (!DIRECTIVE_KEY.test(key)) {
      allDirectives = false;
      break;
    }
  }
  return allDirectives ? null : clean.replace(/^notes\s*:\s*/i, "").trim();
}

export function partitionSlides(
  editorEl: HTMLElement,
  dividerType: PresentationDividerType,
): number {
  const children = Array.from(editorEl.children) as HTMLElement[];
  if (children.length === 0) return 1;

  let currentSlide = 0;
  children.forEach((child) => {
    const tagName = child.tagName.toLowerCase();
    const isHr = tagName === "hr";
    const isH1 = tagName === "h1";
    const isH2 = tagName === "h2";
    const isNewSlide = isPresentationSlideBoundary(
      dividerType,
      isHr,
      isH1,
      isH2,
    );
    if (isNewSlide && child !== children[0]) currentSlide++;
    child.dataset.slideIndex = currentSlide.toString();
    child.dataset.slideDivider = isPresentationSlideDivider(dividerType, isHr)
      ? "true"
      : "false";
  });
  return currentSlide + 1;
}

/** Clones the top-level nodes of each slide for overview and presenter previews. */
export function collectPresentationSlides(
  editor: Editor,
  dividerType: PresentationDividerType,
): PresentationSlideView[] {
  const slides: PresentationSlideView[] = [];
  let nodes: HTMLElement[] = [];
  let notes: string[] = [];
  let title = "";

  const push = (): void => {
    slides.push({
      index: slides.length,
      title: title || `Slide ${slides.length + 1}`,
      notes: notes.join("\n\n"),
      nodes,
    });
    nodes = [];
    notes = [];
    title = "";
  };

  editor.state.doc.forEach((node, pos) => {
    const isHr = node.type.name === "horizontalRule";
    const isH1 = node.type.name === "heading" && node.attrs.level === 1;
    const isH2 = node.type.name === "heading" && node.attrs.level === 2;
    if (isPresentationSlideBoundary(dividerType, isHr, isH1, isH2) && pos > 0) {
      push();
    }
    if (isPresentationSlideDivider(dividerType, isHr)) return;
    if (
      node.type.name === "obsidianCommentBlock" ||
      node.type.name === "obsidianCommentInline"
    ) {
      return;
    }
    if (node.type.name === "htmlCommentBlock") {
      const note = parseSpeakerNotes(node.textContent || "");
      if (note) notes.push(note);
      return;
    }
    const dom = editor.view.nodeDOM(pos);
    if (dom instanceof HTMLElement) {
      nodes.push(cleanPreviewNode(dom));
    }
    if (!title) {
      const text = (node.textContent || "").replace(/\s+/g, " ").trim();
      if (text) title = text.slice(0, 80);
    }
  });
  push();
  return slides;
}

export type PresentationKeyAction = "next" | "prev" | "first" | "last" | "exit";

/**
 * The standard presenter keys: → / Space / PageDown next, ← / Shift+Space /
 * PageUp previous, Home / End first and last, Esc exits. ↑ / ↓ and shortcuts
 * with Ctrl / Cmd / Alt are left alone.
 */
export function presentationKeyAction(
  e: Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey">,
): PresentationKeyAction | null {
  if (e.key === "Escape") return "exit";
  if (e.altKey) return null;
  if (e.ctrlKey || e.metaKey) {
    if (e.key === "ArrowRight") return "next";
    if (e.key === "ArrowLeft") return "prev";
    return null;
  }
  switch (e.key) {
    case "ArrowRight":
    case "PageDown":
      return "next";
    case "ArrowLeft":
    case "PageUp":
      return "prev";
    case " ":
    case "Spacebar":
      return e.shiftKey ? "prev" : "next";
    case "Home":
      return "first";
    case "End":
      return "last";
    default:
      return null;
  }
}

export type PresentationOverlayMode = "none" | "overview" | "presenter";

export interface PresentationOverlayDeps {
  isActive: () => boolean;
  getEditor: () => Editor | null;
  getDividerType: () => PresentationDividerType;
  getActiveSlide: () => number;
  getDocumentName: () => string;
  slideCount: () => number;
  goToSlide: (index: number) => void;
  exit: () => void;
}

export interface PresentationOverlayController {
  isOpen: () => boolean;
  openOverview: () => void;
  openPresenter: () => void;
  close: () => void;
  resetTimer: () => void;
  refresh: () => void;
  handleKeyDown: (e: KeyboardEvent) => boolean;
}

/** Overview and presenter overlays, plus their timer and keyboard mode. */
export function createPresentationOverlay(
  deps: PresentationOverlayDeps,
): PresentationOverlayController {
  let mode: PresentationOverlayMode = "none";
  let selected = 0;
  let swapped = false;
  let elapsedMs = 0;
  let resumedAt = 0;
  let running = false;
  let ticker: ReturnType<typeof setInterval> | null = null;

  const elapsed = (): number =>
    elapsedMs + (running ? Date.now() - resumedAt : 0);

  const stopTicker = (): void => {
    if (ticker) clearInterval(ticker);
    ticker = null;
  };

  const startTicker = (): void => {
    stopTicker();
    ticker = setInterval(() => {
      const el = document.querySelector<HTMLElement>(
        ".presentation-presenter-clock",
      );
      if (el) el.textContent = formatPresentationTimer(elapsed());
    }, 1000);
  };

  const pauseTimer = (): void => {
    if (!running) return;
    elapsedMs = elapsed();
    running = false;
    stopTicker();
  };

  const resumeTimer = (): void => {
    if (running) return;
    resumedAt = Date.now();
    running = true;
    startTicker();
  };

  const close = (): void => {
    pauseTimer();
    mode = "none";
    document.querySelector(".presentation-overlay")?.remove();
    document.body.classList.remove(
      "presentation-overview-active",
      "presentation-presenter-active",
    );
  };

  const render = (): void => {
    const editor = deps.getEditor();
    if (!editor || mode === "none") {
      close();
      return;
    }
    const slides = collectPresentationSlides(editor, deps.getDividerType());
    let host = document.querySelector<HTMLElement>(".presentation-overlay");
    if (!host) {
      host = document.createElement("div");
      host.className = "presentation-overlay";
      host.setAttribute("data-theme", "dark");
      document.body.appendChild(host);
    }
    host.replaceChildren();
    host.dataset.mode = mode;
    if (mode === "overview") {
      selected = Math.max(0, Math.min(slides.length - 1, selected));
      host.appendChild(
        renderOverviewPanel({
          slides,
          selectedIndex: selected,
          activeIndex: deps.getActiveSlide(),
          documentName: deps.getDocumentName(),
          onPresent: (index) => {
            close();
            deps.goToSlide(index);
          },
          onClose: close,
        }),
      );
    } else {
      host.appendChild(
        renderPresenterPanel({
          slides,
          activeIndex: deps.getActiveSlide(),
          elapsedMs: elapsed(),
          running,
          swapped,
          documentName: deps.getDocumentName(),
          onPrev: () => deps.goToSlide(deps.getActiveSlide() - 1),
          onNext: () => deps.goToSlide(deps.getActiveSlide() + 1),
          onGo: (index) => deps.goToSlide(index),
          onOverview: openOverview,
          onSwapScreens: () => {
            swapped = !swapped;
            render();
          },
          onExit: deps.exit,
          onToggleTimer: () => {
            if (running) pauseTimer();
            else resumeTimer();
            render();
          },
          onResetTimer: () => {
            elapsedMs = 0;
            resumedAt = Date.now();
            render();
          },
        }),
      );
    }
    document.body.classList.toggle(
      "presentation-overview-active",
      mode === "overview",
    );
    document.body.classList.toggle(
      "presentation-presenter-active",
      mode === "presenter",
    );
  };

  function openOverview(): void {
    if (!deps.isActive() || !deps.getEditor()) return;
    if (mode === "overview") {
      close();
      return;
    }
    pauseTimer();
    mode = "overview";
    selected = deps.getActiveSlide();
    render();
  }

  function openPresenter(): void {
    if (!deps.isActive() || !deps.getEditor()) return;
    if (mode === "presenter") {
      close();
      return;
    }
    mode = "presenter";
    resumeTimer();
    render();
  }

  const handleOverviewKey = (e: KeyboardEvent): boolean => {
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    const key = e.key.toLowerCase();
    if (e.key === "Escape" || (plain && key === "o")) {
      e.preventDefault();
      e.stopPropagation();
      close();
      return true;
    }
    if (plain && key === "p") {
      e.preventDefault();
      e.stopPropagation();
      close();
      openPresenter();
      return true;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      const target = selected;
      close();
      deps.goToSlide(target);
      return true;
    }
    const step =
      e.key === "ArrowRight" ||
      e.key === "ArrowDown" ||
      e.key === "PageDown" ||
      (e.key === " " && !e.shiftKey)
        ? 1
        : e.key === "ArrowLeft" ||
            e.key === "ArrowUp" ||
            e.key === "PageUp" ||
            (e.key === " " && e.shiftKey)
          ? -1
          : 0;
    if (step === 0) return false;
    e.preventDefault();
    e.stopPropagation();
    selected = Math.max(0, Math.min(deps.slideCount() - 1, selected + step));
    render();
    return true;
  };

  return {
    isOpen: () => mode !== "none",
    openOverview,
    openPresenter,
    close,
    resetTimer: () => {
      elapsedMs = 0;
      running = false;
      swapped = false;
      stopTicker();
    },
    refresh: () => {
      if (mode !== "none") render();
    },
    handleKeyDown: (e: KeyboardEvent): boolean => {
      if (!deps.isActive()) return false;
      if (mode === "overview") return handleOverviewKey(e);
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
      const key = e.key.toLowerCase();
      if (plain && key === "o") {
        e.preventDefault();
        e.stopPropagation();
        openOverview();
        return true;
      }
      if (plain && key === "p") {
        e.preventDefault();
        e.stopPropagation();
        openPresenter();
        return true;
      }
      return false;
    },
  };
}
