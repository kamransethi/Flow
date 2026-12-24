/**
 * PPTX Present mode: a Flow stage over the Office viewer with the same quiet
 * top bar, progress, hints and bottom dock as the Markdown presentation. Opens
 * in browser fullscreen when the browser allows it, otherwise in-window.
 */
import { PptxViewer } from "@silurus/ooxml/pptx";
import {
  createButton,
  createIcon,
  createIconButton,
} from "../core/uiDomButtons";

export interface OfficePresentationOpenOptions {
  bytes: Uint8Array;
  wasmUrl: string;
  fileName: string;
  startIndex: number;
  onClose: () => void;
}

function exactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength &&
    bytes.buffer instanceof ArrayBuffer
  ) {
    return bytes.buffer;
  }
  return bytes.slice().buffer;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function kbd(text: string): HTMLElement {
  const node = document.createElement("kbd");
  node.textContent = text;
  return node;
}

function hint(...parts: Array<string | Node>): HTMLElement {
  const item = el("span", "office-present-hint");
  for (const part of parts) {
    item.append(
      typeof part === "string" ? document.createTextNode(part) : part,
    );
  }
  return item;
}

export class OfficePresentation {
  private overlay: HTMLElement | null = null;
  private viewer: PptxViewer | null = null;
  private canvasHost: HTMLElement | null = null;
  private counter: HTMLElement | null = null;
  private progress: HTMLElement | null = null;
  private prevButton: HTMLButtonElement | null = null;
  private nextButton: HTMLButtonElement | null = null;
  private errorBox: HTMLElement | null = null;
  private fullscreenWasActive = false;
  private slideCount = 0;
  private currentSlide = 0;
  private resizeTimer: number | null = null;
  private readonly onKeyDown = (event: KeyboardEvent) =>
    this.handleKeyDown(event);
  private readonly onFullscreenChange = () => this.handleFullscreenChange();
  private readonly onResize = () => {
    if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => {
      this.resizeTimer = null;
      const viewer = this.viewer;
      if (!viewer) return;
      void viewer.fitPage().catch(() => undefined);
    }, 80);
  };

  constructor(private readonly host: HTMLElement) {}

  get isOpen(): boolean {
    return this.overlay !== null;
  }

  async open(opts: OfficePresentationOpenOptions): Promise<void> {
    if (this.overlay) return;
    this.fullscreenWasActive = false;
    this.onClose = opts.onClose;
    this.buildOverlay(opts.fileName);
    const overlay = this.overlay!;
    this.host.append(overlay);
    overlay.dataset.fullscreen = "requested";
    this.requestFullscreen(overlay);
    window.addEventListener("keydown", this.onKeyDown, true);
    window.addEventListener("resize", this.onResize);
    document.addEventListener("fullscreenchange", this.onFullscreenChange);

    const canvas = document.createElement("canvas");
    canvas.className = "office-present-canvas";
    canvas.setAttribute("aria-label", `Slide from ${opts.fileName}`);
    this.canvasHost!.append(canvas);
    let viewer: PptxViewer | null = null;
    try {
      viewer = new PptxViewer(canvas, {
        wasmUrl: opts.wasmUrl,
        progressiveLayout: true,
        enableTextSelection: false,
        enableHyperlinks: false,
        onSlideChange: (index, total) => this.updateSlide(index, total),
        onError: (err) => this.showPresentError(err),
      });
      this.viewer = viewer;
      await viewer.load(exactArrayBuffer(opts.bytes.slice()));
      if (this.viewer !== viewer) return;
      await viewer.fitPage();
      if (this.viewer !== viewer) return;
      this.slideCount = viewer.slideCount;
      this.currentSlide = Math.max(
        0,
        Math.min(viewer.slideCount - 1, opts.startIndex),
      );
      await viewer.goToSlide(this.currentSlide);
      this.updateSlide(this.currentSlide, viewer.slideCount);
    } catch (err) {
      if (this.viewer === viewer) this.showPresentError(err);
    }
  }

  close(): void {
    const overlay = this.overlay;
    if (!overlay) return;
    const onClose = this.onClose;
    this.onClose = null;
    this.teardown();
    if (document.fullscreenElement === overlay && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => undefined);
    }
    onClose?.();
  }

  destroy(): void {
    this.onClose = null;
    this.teardown();
  }

  private onClose: (() => void) | null = null;

  private buildOverlay(fileName: string): void {
    const overlay = el("div", "office-present");
    overlay.setAttribute("data-theme", "dark");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Presentation mode");

    const chip = el("div", "office-present-chip");
    const mark = el("span", "office-present-mark");
    mark.append(createIcon("flow-logo", 16));
    chip.append(
      mark,
      el("b", undefined, "Presenting"),
      el("i", "office-present-dot"),
      el("span", "office-present-file", fileName),
    );
    const progress = el("div", "office-present-progress");
    progress.setAttribute("role", "img");
    progress.setAttribute("aria-label", "Slide 1 of 1");
    const hints = el("div", "office-present-hints");
    hints.append(hint(kbd("←"), kbd("→"), "Navigate"));
    const top = el("div", "office-present-top");
    top.append(chip, progress, hints);

    const canvasHost = el("div", "office-present-canvas-host");
    const stage = el("div", "office-present-stage");
    stage.append(canvasHost);
    const errorBox = el("p", "office-present-error");
    errorBox.hidden = true;
    errorBox.setAttribute("role", "alert");

    const prevButton = createIconButton({
      icon: "arrow-left",
      label: "Previous slide (←)",
      onClick: () => this.step(-1),
    });
    const nextButton = createIconButton({
      icon: "arrow-right",
      label: "Next slide (→)",
      extraClass: "office-present-next",
      onClick: () => this.step(1),
    });
    const counter = el("span", "office-present-counter", "1 / 1");
    counter.setAttribute("aria-live", "polite");
    const sep = el("span", "office-present-sep");
    sep.setAttribute("aria-hidden", "true");
    const exitButton = createButton({
      label: "Exit",
      iconStart: "screen-normal",
      variant: "ghost",
      size: "sm",
      extraClass: "office-present-exit",
      onClick: () => this.close(),
    });
    exitButton.setAttribute("aria-label", "Exit presentation (Esc)");
    exitButton.querySelector(".ui-button-label")?.append(kbd("Esc"));
    const dock = el("div", "office-present-dock");
    dock.setAttribute("role", "region");
    dock.setAttribute("aria-label", "Presentation controls");
    dock.append(prevButton, counter, nextButton, sep, exitButton);

    overlay.append(top, stage, errorBox, dock);
    this.overlay = overlay;
    this.canvasHost = canvasHost;
    this.counter = counter;
    this.progress = progress;
    this.prevButton = prevButton;
    this.nextButton = nextButton;
    this.errorBox = errorBox;
  }

  private requestFullscreen(overlay: HTMLElement): void {
    const request = overlay.requestFullscreen?.bind(overlay);
    if (!request) {
      overlay.dataset.fullscreen = "fallback";
      return;
    }
    void Promise.resolve(request())
      .then(() => {
        if (this.overlay === overlay) overlay.dataset.fullscreen = "active";
      })
      .catch(() => {
        if (this.overlay === overlay) overlay.dataset.fullscreen = "fallback";
      });
  }

  private handleFullscreenChange(): void {
    const overlay = this.overlay;
    if (!overlay) return;
    if (document.fullscreenElement === overlay) {
      this.fullscreenWasActive = true;
      overlay.dataset.fullscreen = "active";
    } else if (
      this.fullscreenWasActive &&
      document.fullscreenElement === null
    ) {
      this.close();
    }
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (!this.overlay) return;
    if (event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    const key = event.key;
    if (key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }
    if (key === "ArrowRight" || key === "PageDown" || key === " ") {
      event.preventDefault();
      event.stopPropagation();
      this.step(1);
      return;
    }
    if (key === "ArrowLeft" || key === "PageUp") {
      event.preventDefault();
      event.stopPropagation();
      this.step(-1);
      return;
    }
    if (key === "Home") {
      event.preventDefault();
      event.stopPropagation();
      void this.goTo(0);
      return;
    }
    if (key === "End") {
      event.preventDefault();
      event.stopPropagation();
      void this.goTo(this.slideCount - 1);
    }
  }

  private async goTo(index: number): Promise<void> {
    const viewer = this.viewer;
    if (!viewer) return;
    await viewer.goToSlide(index).catch((err) => this.showPresentError(err));
  }

  private step(delta: -1 | 1): void {
    const next = Math.max(
      0,
      Math.min(this.slideCount - 1, this.currentSlide + delta),
    );
    void this.goTo(next);
  }

  private updateSlide(index: number, total: number): void {
    this.slideCount = Math.max(0, total);
    this.currentSlide = Math.max(0, index);
    if (this.counter) {
      this.counter.textContent = `${this.currentSlide + 1} / ${Math.max(1, this.slideCount)}`;
    }
    if (this.progress) {
      this.progress.setAttribute(
        "aria-label",
        `Slide ${this.currentSlide + 1} of ${Math.max(1, this.slideCount)}`,
      );
      const steps = Math.max(1, this.slideCount);
      this.progress.replaceChildren();
      for (let i = 0; i < steps; i++) {
        const step = el("i");
        if (i < this.currentSlide) step.className = "is-done";
        else if (i === this.currentSlide) step.className = "is-current";
        this.progress.append(step);
      }
    }
    if (this.prevButton) this.prevButton.disabled = this.currentSlide <= 0;
    if (this.nextButton) {
      this.nextButton.disabled = this.currentSlide >= this.slideCount - 1;
    }
  }

  private showPresentError(err: unknown): void {
    if (!this.overlay || !this.errorBox) return;
    const code = (err as { code?: unknown } | null)?.code;
    const message =
      code === "not-ooxml"
        ? "This file is not a valid PowerPoint presentation."
        : err instanceof Error && err.message
          ? err.message
          : "This presentation could not be displayed.";
    this.errorBox.textContent = message;
    this.errorBox.hidden = false;
  }

  private teardown(): void {
    window.removeEventListener("keydown", this.onKeyDown, true);
    window.removeEventListener("resize", this.onResize);
    document.removeEventListener("fullscreenchange", this.onFullscreenChange);
    if (this.resizeTimer !== null) {
      window.clearTimeout(this.resizeTimer);
      this.resizeTimer = null;
    }
    this.viewer?.destroy();
    this.viewer = null;
    this.overlay?.remove();
    this.overlay = null;
    this.canvasHost = null;
    this.counter = null;
    this.progress = null;
    this.prevButton = null;
    this.nextButton = null;
    this.errorBox = null;
  }
}
