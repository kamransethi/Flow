/**
 * The Office Open XML viewer UI: Flow titlebar, ribbon, workspace with find
 * popup, statusbar and PPTX Present stage over `@silurus/ooxml`'s
 * continuous-scroll viewers (spec 180, spec 181).
 *
 * Plain DOM like the PDF viewer. Read-only: hyperlinks are rendered inert,
 * no element selection or AI context, no remote fonts. Parser WASM is fetched
 * by this page and handed to the library as a Blob URL so the parser worker
 * never fetches a VS Code resource itself.
 */

import {
  DocxScrollViewer,
  type DocxScrollViewerOptions,
} from "@silurus/ooxml/docx";
import {
  PptxScrollViewer,
  type PptxScrollViewerOptions,
} from "@silurus/ooxml/pptx";
import type { OfficeFileType } from "../../shared/payloads/officePayloads";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { createPanelStatus } from "../core/uiDomFields";
import { openMenu, type OpenMenuHandle } from "../core/uiDomOverlays";
import {
  ZOOM_LABELS,
  createZoomMenuEntries,
  formatZoom,
} from "../core/panelZoom";
import { buildOfficeChrome, type OfficeChrome } from "./officeChrome";
import { OfficePresentation } from "./officePresentation";

export interface OfficeViewerConfig {
  docxWasmUrl: string;
  pptxWasmUrl: string;
  /** Relative path shown next to the panel title. */
  title: string;
}

type OfficeViewer = DocxScrollViewer | PptxScrollViewer;

const ZOOM_PRESETS: readonly number[] = [1, 2];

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

/** Copy a view into an exact ArrayBuffer; the viewers reject pooled views. */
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

function describeLoadError(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  if (code === "encrypted" || code === "unsupported-encryption") {
    return "Password-protected documents are not supported.";
  }
  if (code === "not-ooxml") {
    return "This file is not a valid Office Open XML document.";
  }
  if (code === "ooxml-resource-limit") {
    return "This document is too large or complex to display.";
  }
  const message = err instanceof Error ? err.message : String(err ?? "");
  return message || "This document could not be displayed.";
}

export class OfficeViewerApp {
  private readonly chrome: OfficeChrome;
  private readonly statusHost = el("div", "office-status-overlay");
  private readonly presentation: OfficePresentation;
  private readonly wasmUrls = new Map<OfficeFileType, Promise<string>>();
  private viewer: OfficeViewer | null = null;
  private fileType: OfficeFileType | null = null;
  private fileName = "";
  private loadedBytes: Uint8Array | null = null;
  private zoomMenu: OpenMenuHandle | null = null;
  private zoomPreset: string | null = null;
  private findTotal = 0;
  private findRequest = 0;
  private findChain: Promise<void> = Promise.resolve();
  private destroyed = false;
  private readonly onWindowKeyDown = (event: KeyboardEvent) =>
    this.handleWindowKeyDown(event);

  constructor(
    private readonly root: HTMLElement,
    private readonly config: OfficeViewerConfig,
  ) {
    this.chrome = buildOfficeChrome({
      onPrev: () => this.navigateFind(true),
      onNext: () => this.navigateFind(false),
      onInput: () => this.searchFind(),
      canOpen: () => !this.destroyed && this.viewer !== null,
      onOpen: (wasHidden) => {
        this.updateFindStatus();
        if (wasHidden && this.chrome.findInput.value.length > 0) {
          this.searchFind();
        }
      },
      onClose: () => {
        this.findRequest++;
        this.findTotal = 0;
        this.viewer?.clearFind();
        this.updateFindStatus();
      },
    });
    this.statusHost.hidden = true;
    this.chrome.body.append(this.statusHost);
    this.presentation = new OfficePresentation(this.root);
    this.root.append(this.chrome.el);
    this.chrome.setDocument("docx", this.config.title);
    this.wireEvents();
  }

  // ── Public API ──────────────────────────────────────────────────────────

  async load(
    bytes: Uint8Array,
    fileType: OfficeFileType,
    fileName: string,
  ): Promise<void> {
    if (this.destroyed) return;
    this.presentation.close();
    this.closeViewer();
    this.fileType = fileType;
    this.fileName = fileName;
    this.loadedBytes = bytes.slice();
    this.resetFindState();
    this.chrome.setDocument(fileType, fileName);
    this.showLoading();

    let viewer: OfficeViewer;
    try {
      const wasmUrl = await this.wasmBlobUrl(fileType);
      if (this.destroyed) return;
      this.chrome.pageInput.value = "1";
      this.chrome.pageInput.max = "1";
      this.chrome.pageCount.textContent = "/ –";
      const buffer = exactArrayBuffer(this.loadedBytes.slice());
      const common: Pick<
        DocxScrollViewerOptions & PptxScrollViewerOptions,
        | "wasmUrl"
        | "progressiveLayout"
        | "enableTextSelection"
        | "enableHyperlinks"
        | "refitOnResize"
        | "background"
        | "pageShadow"
        | "findHighlightColors"
        | "onScaleChange"
        | "onError"
      > = {
        wasmUrl,
        progressiveLayout: true,
        enableTextSelection: true,
        enableHyperlinks: false,
        refitOnResize: true,
        background: "var(--color-bg-controls)",
        pageShadow:
          "0 0 0 1px var(--color-border), 0 2px 12px var(--shadow-color)",
        findHighlightColors: {
          match: "var(--search-result-bg)",
          active: "var(--search-result-current-bg)",
        },
        onScaleChange: (scale: number) => this.setZoomReadout(scale),
        onError: (err: Error) => this.showError(err.message),
      };
      this.chrome.viewerHost.replaceChildren();
      if (fileType === "docx") {
        const docx = new DocxScrollViewer(this.chrome.viewerHost, {
          ...common,
          onVisiblePageChange: (topIndex, total, layoutComplete) =>
            this.onVisibleChange(topIndex, total, layoutComplete),
        });
        viewer = docx;
        this.viewer = docx;
        await docx.load(buffer);
      } else {
        const pptx = new PptxScrollViewer(this.chrome.viewerHost, {
          ...common,
          onVisibleSlideChange: (topIndex, total, layoutComplete) =>
            this.onVisibleChange(topIndex, total, layoutComplete),
        });
        viewer = pptx;
        this.viewer = pptx;
        await pptx.load(buffer);
      }
      if (this.destroyed || this.viewer !== viewer) return;
      this.clearStatus();
      this.chrome.setControlsEnabled(true);
      this.setZoomReadout(viewer.getScale());
      this.updatePageIndicator(
        viewerTopIndex(this.viewer, fileType),
        this.pageTotal(this.viewer, fileType),
      );
    } catch (err) {
      if (this.destroyed) return;
      this.closeViewer();
      this.showError(
        describeLoadError(err),
        "This document could not be displayed",
      );
    }
  }

  showError(
    message: string,
    title = "This document could not be displayed",
  ): void {
    this.presentation.close();
    this.closeViewer();
    this.resetFindState();
    this.chrome.setControlsEnabled(false);
    this.showStatus(
      createPanelStatus({
        state: "error",
        title,
        description: message,
        action: {
          label: "Retry",
          onClick: () => {
            this.showLoading();
            postTypedMessage(MessageType.OFFICE_PANEL_READY, {});
          },
        },
      }),
    );
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener("keydown", this.onWindowKeyDown, true);
    this.zoomMenu?.close();
    this.presentation.destroy();
    this.closeViewer();
  }

  // ── Layout and chrome events ────────────────────────────────────────────

  private wireEvents(): void {
    const c = this.chrome;
    c.navPrev.addEventListener("click", () => this.step(-1));
    c.navNext.addEventListener("click", () => this.step(1));
    c.pageInput.addEventListener("change", () => {
      const viewer = this.viewer;
      const fileType = this.fileType;
      if (!viewer || !fileType) return;
      const total = this.pageTotal(viewer, fileType);
      const n = Math.trunc(Number(c.pageInput.value));
      if (n >= 1 && n <= total) {
        this.scrollToIndex(viewer, fileType, n - 1);
        c.pageInput.value = String(n);
      } else {
        c.pageInput.value = String(viewerTopIndex(viewer, fileType) + 1);
      }
    });
    c.zoomOutButton.addEventListener(
      "click",
      () => void this.zoomAction("out"),
    );
    c.zoomInButton.addEventListener("click", () => void this.zoomAction("in"));
    c.zoomReadout.addEventListener("click", () => this.toggleZoomMenu());
    c.fitButton.addEventListener("click", () => {
      const viewer = this.viewer;
      if (!viewer) return;
      this.applyZoomPreset("fit-width", () => viewer.fitWidth());
    });
    c.presentButton.addEventListener("click", () => void this.openPresent());
    window.addEventListener("keydown", this.onWindowKeyDown, true);
  }

  // ── Viewer plumbing ─────────────────────────────────────────────────────

  private wasmBlobUrl(fileType: OfficeFileType): Promise<string> {
    const cached = this.wasmUrls.get(fileType);
    if (cached) return cached;
    const promise = (async () => {
      const url =
        fileType === "docx" ? this.config.docxWasmUrl : this.config.pptxWasmUrl;
      let response: Response;
      try {
        response = await fetch(url);
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new Error(
          `The document parser could not be loaded: ${reason} (${url})`,
          { cause: err },
        );
      }
      if (!response.ok) {
        throw new Error(
          `The document parser could not be loaded (HTTP ${response.status}).`,
        );
      }
      const blob = new Blob([await response.arrayBuffer()], {
        type: "application/wasm",
      });
      // Never revoked: the parser re-instantiates from it after a worker trap.
      return URL.createObjectURL(blob);
    })();
    this.wasmUrls.set(fileType, promise);
    promise.catch(() => this.wasmUrls.delete(fileType));
    return promise;
  }

  private pageTotal(viewer: OfficeViewer, fileType: OfficeFileType): number {
    return fileType === "docx"
      ? (viewer as DocxScrollViewer).pageCount
      : (viewer as PptxScrollViewer).slideCount;
  }

  private scrollToIndex(
    viewer: OfficeViewer,
    fileType: OfficeFileType,
    index: number,
  ): void {
    if (fileType === "docx") {
      (viewer as DocxScrollViewer).scrollToPage(index, { behavior: "auto" });
    } else {
      (viewer as PptxScrollViewer).scrollToSlide(index, { behavior: "auto" });
    }
  }

  private step(delta: -1 | 1): void {
    const viewer = this.viewer;
    const fileType = this.fileType;
    if (!viewer || !fileType) return;
    const total = this.pageTotal(viewer, fileType);
    const next = Math.min(
      total - 1,
      Math.max(0, viewerTopIndex(viewer, fileType) + delta),
    );
    this.scrollToIndex(viewer, fileType, next);
  }

  private onVisibleChange(
    topIndex: number,
    total: number,
    _layoutComplete: boolean,
  ): void {
    this.updatePageIndicator(topIndex, total);
  }

  private updatePageIndicator(topIndex: number, total: number): void {
    const fileType = this.fileType;
    if (!fileType) return;
    const c = this.chrome;
    const safeTotal = Math.max(0, total);
    c.pageInput.max = String(Math.max(1, safeTotal));
    c.pageCount.textContent = `/ ${safeTotal}`;
    if (document.activeElement !== c.pageInput) {
      c.pageInput.value = String(Math.min(safeTotal, topIndex) + 1);
    }
    const atStart = topIndex <= 0;
    const atEnd = safeTotal === 0 || topIndex >= safeTotal - 1;
    c.navPrev.disabled = atStart;
    c.navNext.disabled = atEnd;
    const noun = fileType === "docx" ? "Page" : "Slide";
    c.setPageStatus(noun, Math.min(safeTotal, topIndex) + 1, safeTotal);
  }

  private setControlsEnabled(enabled: boolean): void {
    this.chrome.setControlsEnabled(enabled);
    if (!enabled) {
      this.chrome.navPrev.disabled = true;
      this.chrome.navNext.disabled = true;
    }
  }

  private closeViewer(): void {
    this.viewer?.destroy();
    this.viewer = null;
    this.fileType = null;
    this.loadedBytes = null;
    this.chrome.viewerHost.replaceChildren();
    this.chrome.pageCount.textContent = "/ –";
    this.chrome.pageInput.value = "1";
    this.chrome.pageInput.max = "1";
  }

  // ── Zoom ────────────────────────────────────────────────────────────────

  private setZoomReadout(scale: number): void {
    const label = this.chrome.zoomReadout.querySelector(".ui-button-label");
    const text = formatZoom(scale);
    if (label) label.textContent = text;
    this.chrome.setZoomStatus(text);
  }

  private async zoomAction(action: "in" | "out"): Promise<void> {
    const viewer = this.viewer;
    if (!viewer) return;
    this.zoomPreset = null;
    try {
      await (action === "in" ? viewer.zoomIn() : viewer.zoomOut());
      this.setZoomReadout(viewer.getScale());
    } catch (err) {
      this.showError(describeLoadError(err));
    }
  }

  private applyZoomPreset(id: string, run: () => void | Promise<void>): void {
    const viewer = this.viewer;
    if (!viewer) return;
    this.zoomPreset = id;
    void Promise.resolve(run())
      .then(() => this.setZoomReadout(viewer.getScale()))
      .catch((err) => this.showError(describeLoadError(err)));
  }

  private toggleZoomMenu(): void {
    if (this.zoomMenu) {
      this.zoomMenu.close();
      return;
    }
    const viewer = this.viewer;
    if (!viewer) return;
    const isPptx = this.fileType === "pptx";
    const entries = createZoomMenuEntries({
      group: "office-zoom",
      levels: ZOOM_PRESETS,
      fitWidthLabel: isPptx ? "Fit slide width" : "Fit width",
      fitPageLabel: isPptx ? "Fit slide" : "Fit page",
      fitWidthChecked: this.zoomPreset === "fit-width",
      fitPageChecked: this.zoomPreset === "fit-page",
      isLevelChecked: (level) =>
        this.zoomPreset === null && Math.abs(viewer.getScale() - level) < 0.01,
      onFitWidth: () =>
        this.applyZoomPreset("fit-width", () => viewer.fitWidth()),
      onFitPage: () => this.applyZoomPreset("fit-page", () => viewer.fitPage()),
      onLevel: (level) =>
        this.applyZoomPreset(`zoom-${Math.round(level * 100)}`, () =>
          viewer.setScale(level),
        ),
    });
    this.zoomMenu = openMenu(this.chrome.zoomReadout, entries, {
      placement: "bottom-start",
      label: ZOOM_LABELS.menu,
      keepOrder: true,
      onClose: () => {
        this.zoomMenu = null;
      },
    });
  }

  // ── Present (PPTX only) ─────────────────────────────────────────────────

  private async openPresent(): Promise<void> {
    const bytes = this.loadedBytes;
    const viewer = this.viewer;
    if (this.fileType !== "pptx" || !bytes || !viewer) return;
    try {
      const wasmUrl = await this.wasmBlobUrl("pptx");
      if (this.destroyed || this.loadedBytes !== bytes) return;
      await this.presentation.open({
        bytes,
        wasmUrl,
        fileName: this.fileName,
        startIndex: viewerTopIndex(viewer, "pptx"),
        onClose: () => this.chrome.presentButton.focus(),
      });
    } catch (err) {
      this.showError(describeLoadError(err));
    }
  }

  // ── Find ────────────────────────────────────────────────────────────────

  private handleWindowKeyDown(event: KeyboardEvent): void {
    if (this.presentation.isOpen) return;
    const key = event.key.toLowerCase();
    if (
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !event.shiftKey &&
      key === "f"
    ) {
      event.preventDefault();
      event.stopPropagation();
      this.openFind();
      return;
    }
    if (this.chrome.findPopup.hidden) return;
    if (key === "escape") {
      event.preventDefault();
      event.stopPropagation();
      this.closeFind();
      return;
    }
    if (key === "enter") {
      const target = event.target;
      if (
        target === this.chrome.findPrevButton ||
        target === this.chrome.findNextButton ||
        target === this.chrome.findCloseButton
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      this.navigateFind(event.shiftKey);
    }
  }

  private openFind(): void {
    if (!this.viewer) return;
    this.chrome.findBar.open();
  }

  private closeFind(): void {
    this.chrome.findBar.close();
  }

  private resetFindState(): void {
    this.findRequest++;
    this.findTotal = 0;
    this.chrome.findBar.reset();
    this.updateFindStatus();
  }

  private runFindTask(task: () => Promise<void>): void {
    this.findChain = this.findChain
      .then(task)
      .catch((err) => this.showError(describeLoadError(err)));
  }

  private searchFind(): void {
    const request = ++this.findRequest;
    const viewer = this.viewer;
    const query = this.chrome.findInput.value;
    this.runFindTask(async () => {
      if (request !== this.findRequest) return;
      if (!viewer || query.length === 0) {
        viewer?.clearFind();
        this.findTotal = 0;
        this.updateFindStatus();
        return;
      }
      const matches = await viewer.findText(query, { caseSensitive: false });
      if (request !== this.findRequest || viewer !== this.viewer) return;
      this.findTotal = matches.length;
      if (this.findTotal === 0) {
        this.updateFindStatus();
        return;
      }
      const active = await viewer.findNext();
      if (request !== this.findRequest || viewer !== this.viewer) return;
      this.updateFindStatus(active?.matchIndex ?? 0);
    });
  }

  private navigateFind(previous: boolean): void {
    const request = this.findRequest;
    const viewer = this.viewer;
    this.runFindTask(async () => {
      if (
        request !== this.findRequest ||
        !viewer ||
        viewer !== this.viewer ||
        this.findTotal === 0
      ) {
        return;
      }
      const active = previous
        ? await viewer.findPrev()
        : await viewer.findNext();
      if (request !== this.findRequest || viewer !== this.viewer) return;
      this.updateFindStatus(active?.matchIndex ?? -1);
    });
  }

  private updateFindStatus(activeIndex = -1): void {
    const c = this.chrome;
    c.findPrevButton.disabled = this.findTotal === 0;
    c.findNextButton.disabled = this.findTotal === 0;
    let text = "";
    if (c.findInput.value.length === 0) {
      c.findResult.textContent = "";
    } else if (this.findTotal === 0) {
      c.findResult.textContent = "No results";
      text = "Find: no results";
    } else {
      const current = Math.min(this.findTotal, Math.max(1, activeIndex + 1));
      const label = `${current} of ${this.findTotal}`;
      c.findResult.textContent = label;
      text = `Find: ${label} matches`;
    }
    c.setFindStatus(text, !c.findPopup.hidden || c.findInput.value.length > 0);
  }

  // ── Status ──────────────────────────────────────────────────────────────

  private showLoading(): void {
    this.setControlsEnabled(false);
    this.showStatus(
      createPanelStatus({ state: "loading", title: "Loading document…" }),
    );
  }

  private showStatus(content: HTMLElement): void {
    this.statusHost.hidden = false;
    this.statusHost.replaceChildren(content);
  }

  private clearStatus(): void {
    this.statusHost.hidden = true;
    this.statusHost.replaceChildren();
  }
}

function viewerTopIndex(
  viewer: OfficeViewer | null,
  fileType: OfficeFileType,
): number {
  if (!viewer) return 0;
  return fileType === "docx"
    ? (viewer as DocxScrollViewer).topVisiblePage
    : (viewer as PptxScrollViewer).topVisibleSlide;
}
