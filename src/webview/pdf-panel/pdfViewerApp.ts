/**
 * The PDF viewer UI: PanelShell header, outline sidebar and the pdf.js `PDFViewer`.
 *
 * Built with plain DOM (no React) so the bundle stays small.
 *
 * Hardening choices:
 *  - no scripting manager is created, so PDF JavaScript never runs;
 *  - forms render non-interactive (`AnnotationMode.ENABLE`);
 *  - every `<a>` that would leave the document is intercepted in the capture
 *    phase and routed to the host, which asks the user before opening it.
 *
 * Editing: pdf.js's own annotation editors (highlight and free text only).
 * Edits live in the document's `annotationStorage` until the host asks for
 * the bytes (`serialize`), which writes them into the PDF as standard
 * annotations.
 */

import { pdfjsLib } from "./pdfjsGlobal";
import { disposePdfWorker, getPdfWorker } from "./pdfWorker";
import {
  EventBus,
  GenericL10n,
  PDFFindController,
  PDFLinkService,
  PDFViewer,
} from "pdfjs-dist/web/pdf_viewer.mjs";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { parsePdfFragment } from "../../shared/pdfLink";
import { createPanelShell, type PanelShellHandle } from "../core/uiDomPanels";
import { openMenu, type OpenMenuHandle } from "../core/uiDomOverlays";
import { ZOOM_LABELS, formatZoom, zoomMenuEntries } from "../core/panelZoom";
import {
  createPanelFindBar,
  type PanelFindBarHandle,
} from "../core/panelFindBar";
import { createButton, createIconButton } from "../core/uiDomButtons";
import {
  createInlineError,
  createInput,
  createPanelStatus,
} from "../core/uiDomFields";
import { deriveDocTitle } from "../shared/panelTitle";
import { pdfHeaderItems, setPressedState } from "./pdfHeaderItems";
import { showPdfOpenError } from "./pdfStatus";
import {
  clampPreRenderPages,
  extendPreRendering,
  type RenderingQueueLike,
} from "./preRender";

export interface PdfViewerConfig {
  workerSrc: string;
  cMapUrl: string;
  standardFontDataUrl: string;
  wasmUrl: string;
  /** File name shown next to the panel title. */
  title?: string;
}

export interface PdfDocInfo {
  /** pdf.js allows editing (the file grants MODIFY_CONTENTS). */
  editable: boolean;
  encrypted: boolean;
  signed: boolean;
}

export interface PdfViewerCallbacks {
  /** A link that leaves the document was clicked. */
  onExternalLink(url: string): void;
  /** The user changed the document since it was loaded or last serialised. */
  onDirty(): void;
  /** Facts about the loaded document that decide how it may be saved. */
  onDocInfo(info: PdfDocInfo): void;
}

interface EditorUiManager {
  undo(): void;
  redo(): void;
}

/** The subset of pdf.js editor modes this viewer offers. */
export type PdfEditMode = "none" | "highlight" | "text";

const HIGHLIGHT_COLOR_NAMES = ["yellow", "green", "blue", "pink", "red"];

/**
 * pdf.js `highlightEditorColors` config ("name=#hex,..."). The colour is
 * written into the PDF annotation (file data), so it has to be a hex string:
 * read it from the --pdf-highlight-* tokens (shared/tokens/semantic.css).
 * Returns undefined when the tokens are absent, so pdf.js keeps its defaults.
 */
export function pdfHighlightColors(
  style: CSSStyleDeclaration = getComputedStyle(document.documentElement),
): string | undefined {
  const entries: string[] = [];
  for (const name of HIGHLIGHT_COLOR_NAMES) {
    const value = style.getPropertyValue(`--pdf-highlight-${name}`).trim();
    if (value) entries.push(`${name}=${value}`);
  }
  return entries.length === HIGHLIGHT_COLOR_NAMES.length
    ? entries.join(",")
    : undefined;
}

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement
  );
}
interface OutlineNode {
  title: string;
  dest: string | unknown[] | null;
  url: string | null;
  items: OutlineNode[];
}
const SCALE_KEYWORDS = new Set([
  "page-fit",
  "page-width",
  "page-actual",
  "auto",
]);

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

export class PdfViewerApp {
  private readonly eventBus = new EventBus();
  private readonly linkService: PDFLinkService;
  private readonly findController: PDFFindController;
  private readonly viewer: PDFViewer;
  private readonly container = el("div", "pdf-viewer-container");
  private readonly sidebar = el("nav", "pdf-sidebar");
  private readonly notice = el("div", "pdf-notice");
  private readonly pageInput = createInput({
    type: "number",
    size: "sm",
    className: "pdf-page-input",
    ariaLabel: "Page number",
  });
  private readonly pageCount = el("span", "pdf-page-count", "/ –");
  private shell!: PanelShellHandle;
  private readonly find: PanelFindBarHandle = createPanelFindBar({
    prefix: "pdf",
    ariaLabel: "Find in PDF",
    onPrev: () => this.dispatchFind("again", true),
    onNext: () => this.dispatchFind("again", false),
    onInput: () => this.dispatchFind(""),
    onOpen: () => {
      if (this.find.input.value.length > 0) this.dispatchFind("");
    },
    onClose: () => {
      this.find.result.textContent = "";
      this.dispatchFind("", false, "");
    },
  });
  private pdfDocument: PDFDocumentProxy | null = null;
  private loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private resizeFrame = 0;
  private preRenderPages = 3;
  private uiManager: EditorUiManager | null = null;
  private editable = false;
  private readonly highlightButton: HTMLButtonElement;
  private readonly textButton: HTMLButtonElement;
  /** "100%" readout that opens the zoom presets menu. */
  private readonly zoomReadout: HTMLButtonElement;
  private zoomMenu: OpenMenuHandle | null = null;

  constructor(
    private readonly root: HTMLElement,
    private readonly config: PdfViewerConfig,
    private readonly callbacks: PdfViewerCallbacks,
  ) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = config.workerSrc;

    const viewerEl = el("div", "pdfViewer");
    this.container.appendChild(viewerEl);

    this.highlightButton = createIconButton({
      icon: "edit",
      label: "Highlight text",
      pressed: false,
      onClick: () => this.toggleEditMode("highlight"),
    });
    this.textButton = createIconButton({
      icon: "symbol-string",
      label: "Add a text note",
      pressed: false,
      onClick: () => this.toggleEditMode("text"),
    });

    this.zoomReadout = createButton({
      label: formatZoom(1),
      variant: "ghost",
      size: "sm",
      iconEnd: "chevron-down",
      extraClass: "pdf-zoom-readout",
      title: "Zoom presets",
      onClick: () => this.toggleZoomMenu(),
    });
    this.zoomReadout.setAttribute("aria-haspopup", "menu");
    this.zoomReadout.setAttribute("aria-expanded", "false");

    this.linkService = new PDFLinkService({ eventBus: this.eventBus });
    this.findController = new PDFFindController({
      linkService: this.linkService,
      eventBus: this.eventBus,
    });
    // pdf.js's typings lag its options; this one is real (web/pdf_viewer.js).
    const options: ConstructorParameters<typeof PDFViewer>[0] & {
      enableHighlightFloatingButton: boolean;
    } = {
      container: this.container as HTMLDivElement,
      viewer: viewerEl as HTMLDivElement,
      eventBus: this.eventBus,
      linkService: this.linkService,
      findController: this.findController,
      l10n: new GenericL10n(undefined),
      annotationMode: pdfjsLib.AnnotationMode.ENABLE,
      annotationEditorMode: pdfjsLib.AnnotationEditorType.NONE,
      annotationEditorHighlightColors: pdfHighlightColors(),
      enableHighlightFloatingButton: true,
      imageResourcesPath: "",
    };
    this.viewer = new PDFViewer(options);
    this.linkService.setViewer(this.viewer);
    if (this.viewer.renderingQueue) {
      extendPreRendering(
        this.viewer.renderingQueue as unknown as RenderingQueueLike,
        () => this.preRenderPages,
      );
    }

    this.buildLayout();
    this.wireEvents();
  }

  // ── Public API ──────────────────────────────────────────────────────────

  async load(bytes: Uint8Array, fragment: string): Promise<void> {
    await this.closeDocument();
    this.showLoading();

    const worker = await getPdfWorker(this.config.workerSrc);
    const task = pdfjsLib.getDocument({
      data: bytes,
      worker,
      cMapUrl: this.config.cMapUrl,
      cMapPacked: true,
      standardFontDataUrl: this.config.standardFontDataUrl,
      wasmUrl: this.config.wasmUrl,
      // The worker must never load anything by URL itself. Its requests skip
      // VS Code's resource service worker and hang ~30s: the ICC colour
      // decoder does a synchronous XHR for its wasm, which froze any page with
      // an ICC-tagged image. With this off, the page fetches CMaps, fonts and
      // decoder wasm on the worker's behalf; ICC profiles fall back to the
      // alternate colour space.
      useWorkerFetch: false,
      enableXfa: false,
    });
    this.loadingTask = task;
    task.onPassword = (
      updatePassword: (password: string) => void,
      reason: number,
    ) => {
      this.promptForPassword(
        reason === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD,
        updatePassword,
      );
    };

    try {
      const doc = await task.promise;
      if (this.loadingTask !== task) {
        void task.destroy();
        return;
      }
      this.pdfDocument = doc;
      // Typed as `null` in pdf.js's declarations; it is a callback slot.
      (
        doc.annotationStorage as unknown as {
          onSetModified: (() => void) | null;
        }
      ).onSetModified = () => {
        if (this.pdfDocument === doc) this.callbacks.onDirty();
      };
      this.viewer.setDocument(doc);
      this.linkService.setDocument(doc, null);
      this.pageCount.textContent = `/ ${doc.numPages}`;
      this.pageInput.max = String(doc.numPages);
      this.clearStatus();
      void this.buildOutline(doc);
      this.pendingFragment = fragment;
    } catch (err) {
      if (this.loadingTask !== task) return;
      const name = (err as { name?: string })?.name;
      if (name === "PasswordException") {
        this.showError(
          "Open the file again and enter its password.",
          "A password is required to open this PDF",
        );
      } else {
        this.showError(
          String((err as Error)?.message ?? err),
          "This PDF could not be displayed",
        );
      }
    }
  }

  /** The current page as a `page=N` fragment, to keep the place on reload. */
  get currentPageFragment(): string {
    return this.pdfDocument ? `page=${this.viewer.currentPageNumber}` : "";
  }

  /**
   * The PDF with every edit written in as a standard annotation. pdf.js
   * clears its "modified" flag while saving; an edit made during the save
   * would be lost from the host's dirty state, so compare before and after.
   */
  async serialize(): Promise<Uint8Array> {
    const doc = this.pdfDocument;
    if (!doc) throw new Error("No PDF is loaded.");
    const storage = doc.annotationStorage;
    const before = storage.serializable.hash;
    const bytes =
      storage.size > 0 ? await doc.saveDocument() : await doc.getData();
    if (this.pdfDocument === doc && storage.serializable.hash !== before) {
      this.callbacks.onDirty();
    }
    return bytes;
  }

  get editMode(): PdfEditMode {
    if (!this.uiManager) return "none";
    // The getter returns the mode number; the declarations reuse the setter's type.
    switch (this.viewer.annotationEditorMode as unknown as number) {
      case pdfjsLib.AnnotationEditorType.HIGHLIGHT:
        return "highlight";
      case pdfjsLib.AnnotationEditorType.FREETEXT:
        return "text";
      default:
        return "none";
    }
  }

  setEditMode(mode: PdfEditMode): void {
    if (!this.uiManager || !this.pdfDocument) return;
    const T = pdfjsLib.AnnotationEditorType;
    this.viewer.annotationEditorMode = {
      mode:
        mode === "highlight"
          ? T.HIGHLIGHT
          : mode === "text"
            ? T.FREETEXT
            : T.NONE,
    };
  }

  undo(): void {
    this.uiManager?.undo();
  }

  redo(): void {
    this.uiManager?.redo();
  }

  /** Pages drawn ahead of the visible ones; applies immediately. */
  setPreRenderPages(value: unknown): void {
    this.preRenderPages = clampPreRenderPages(value);
    if (this.pdfDocument) this.viewer.update();
  }

  showError(message: string, title = "This PDF could not be opened"): void {
    showPdfOpenError(this.shell, message, title, () => this.showLoading());
  }

  /** Apply `#page=N`-style open parameters to the loaded document. */
  applyFragment(fragment: string): void {
    if (!this.pdfDocument) {
      this.pendingFragment = fragment;
      return;
    }
    const params = parsePdfFragment(fragment);
    if (params.zoom) {
      const value = params.zoom.split(",")[0].toLowerCase();
      if (SCALE_KEYWORDS.has(value)) {
        this.viewer.currentScaleValue = value;
      } else if (Number(value) > 0) {
        this.viewer.currentScaleValue = String(Number(value) / 100);
      }
    }
    if (params.page) {
      this.viewer.currentPageNumber = Math.min(
        params.page,
        this.pdfDocument.numPages,
      );
    }
    if (params.nameddest) {
      void Promise.resolve(
        this.linkService.goToDestination(params.nameddest),
      ).catch(() =>
        this.showNotice(
          "That location is not in this PDF.",
          "The link points to a destination that no longer exists.",
        ),
      );
    }
    if (params.search) {
      this.find.input.value = params.search;
      this.find.open();
    }
  }

  async destroy(): Promise<void> {
    this.resizeObserver?.disconnect();
    cancelAnimationFrame(this.resizeFrame);
    await this.closeDocument();
    disposePdfWorker();
  }

  // ── Layout ──────────────────────────────────────────────────────────────
  private pendingFragment = "";
  private buildLayout(): void {
    const sidebarToggle = createIconButton({
      icon: "list-tree",
      label: "Toggle outline",
      pressed: false,
      onClick: () => {
        this.sidebar.hidden = !this.sidebar.hidden;
        setPressedState(sidebarToggle, !this.sidebar.hidden);
        this.scheduleResize();
      },
    });

    this.pageInput.min = "1";
    this.pageInput.value = "1";
    this.pageInput.title = "Page number";

    this.sidebar.hidden = true;
    this.sidebar.setAttribute("aria-label", "Document outline");

    const body = el("div", "pdf-body");
    const main = el("div", "pdf-main");
    main.append(this.container, this.notice, this.find.el);
    body.append(this.sidebar, main);
    this.notice.hidden = true;

    const prevPage = createIconButton({
      icon: "chevron-left",
      label: "Previous page",
      onClick: () => this.viewer.previousPage(),
    });
    const nextPage = createIconButton({
      icon: "chevron-right",
      label: "Next page",
      onClick: () => this.viewer.nextPage(),
    });
    const zoomOut = createIconButton({
      icon: "zoom-out",
      label: ZOOM_LABELS.zoomOut,
      onClick: () => this.viewer.decreaseScale(),
    });
    const zoomIn = createIconButton({
      icon: "zoom-in",
      label: ZOOM_LABELS.zoomIn,
      onClick: () => this.viewer.increaseScale(),
    });
    this.shell = createPanelShell({
      title: this.config.title ? deriveDocTitle(this.config.title) : "PDF",
      fileName: this.config.title,
      mark: "file-pdf",
      items: pdfHeaderItems({
        sidebarToggle,
        prevPage,
        nextPage,
        pageInput: this.pageInput,
        pageCount: this.pageCount,
        findToggle: this.find.toggle,
        zoomOut,
        zoomReadout: this.zoomReadout,
        zoomIn,
        highlightButton: this.highlightButton,
        textButton: this.textButton,
      }),
      body,
    });

    this.root.append(this.shell.el);
  }

  private wireEvents(): void {
    this.eventBus.on(
      "annotationeditoruimanager",
      (evt: { uiManager: EditorUiManager }) => {
        this.uiManager = evt.uiManager;
      },
    );
    this.eventBus.on("annotationeditormodechanged", () =>
      this.syncEditButtons(),
    );

    this.eventBus.on("pagesinit", () => {
      this.syncEditButtons();
      void this.reportDocInfo();
      this.viewer.currentScaleValue = "page-width";
      const fragment = this.pendingFragment;
      this.pendingFragment = "";
      if (fragment) this.applyFragment(fragment);
    });

    this.eventBus.on("scalechanging", (evt: { scale: number }) =>
      this.setZoomReadout(evt.scale),
    );

    this.eventBus.on("pagechanging", (evt: { pageNumber: number }) => {
      this.pageInput.value = String(evt.pageNumber);
    });

    this.eventBus.on("findfromurlhash", (evt: { query: string | string[] }) => {
      const q = Array.isArray(evt.query) ? evt.query.join(" ") : evt.query;
      this.find.input.value = q;
      this.dispatchFind("");
    });

    const showCount = (evt: {
      matchesCount?: { current: number; total: number };
    }) => {
      const c = evt.matchesCount;
      this.find.result.textContent =
        c && c.total > 0 ? `${c.current} of ${c.total}` : "";
    };
    this.eventBus.on("updatefindmatchescount", showCount);
    this.eventBus.on(
      "updatefindcontrolstate",
      (evt: {
        state: number;
        matchesCount?: { current: number; total: number };
      }) => {
        if (evt.state === 1 /* FindState.NOT_FOUND */) {
          this.find.result.textContent = "Not found";
        } else {
          showCount(evt);
        }
      },
    );

    this.pageInput.addEventListener("change", () => {
      const n = Math.trunc(Number(this.pageInput.value));
      if (this.pdfDocument && n >= 1 && n <= this.pdfDocument.numPages) {
        this.viewer.currentPageNumber = n;
      } else {
        this.pageInput.value = String(this.viewer.currentPageNumber);
      }
    });

    // Capture phase on window, ahead of both pdf.js's undo handler and VS
    // Code's webview shim (which would forward the key to the workbench),
    // so exactly one undo runs. Text being typed keeps native undo.
    window.addEventListener(
      "keydown",
      (e) => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
        const key = e.key.toLowerCase();
        const isUndo = key === "z" && !e.shiftKey;
        const isRedo = (key === "z" && e.shiftKey) || key === "y";
        if (!isUndo && !isRedo) return;
        e.stopImmediatePropagation();
        if (isTextEntry(e.target)) return;
        e.preventDefault();
        if (isUndo) this.undo();
        else this.redo();
      },
      true,
    );

    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        this.find.open();
      }
    });

    // Capture phase so we run before pdf.js's own anchor handling and before
    // VS Code's webview-level link opener, which would open the URL unprompted.
    this.container.addEventListener(
      "click",
      (e) => {
        const anchor = (e.target as Element | null)?.closest?.("a[href]");
        if (!anchor) return;
        const href = anchor.getAttribute("href") ?? "";
        if (href === "" || href.startsWith("#")) return;
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onExternalLink((anchor as HTMLAnchorElement).href);
      },
      true,
    );

    this.container.tabIndex = 0;
    this.resizeObserver = new ResizeObserver(() => this.scheduleResize());
    this.resizeObserver.observe(this.container);
  }

  /** The zoom readout's current text, e.g. "100%". */
  get zoomLabel(): string {
    return (
      this.zoomReadout.querySelector(".ui-button-label")?.textContent ?? ""
    );
  }

  private setZoomReadout(scale: number): void {
    const label = this.zoomReadout.querySelector(".ui-button-label");
    if (label) label.textContent = formatZoom(scale);
  }

  private toggleZoomMenu(): void {
    if (this.zoomMenu) {
      this.zoomMenu.close();
      return;
    }
    this.zoomMenu = openMenu(
      this.zoomReadout,
      zoomMenuEntries(this.viewer.currentScaleValue, (value) => {
        this.viewer.currentScaleValue = value;
      }),
      {
        placement: "bottom-start",
        label: ZOOM_LABELS.menu,
        keepOrder: true,
        onClose: () => {
          this.zoomMenu = null;
        },
      },
    );
  }

  private toggleEditMode(mode: Exclude<PdfEditMode, "none">): void {
    this.setEditMode(this.editMode === mode ? "none" : mode);
  }

  private syncEditButtons(): void {
    this.editable = this.uiManager !== null && !!this.pdfDocument;
    const mode = this.editMode;
    for (const [btn, m] of [
      [this.highlightButton, "highlight"],
      [this.textButton, "text"],
    ] as const) {
      btn.disabled = !this.editable;
      setPressedState(btn, mode === m);
    }
  }

  private async reportDocInfo(): Promise<void> {
    const doc = this.pdfDocument;
    if (!doc) return;
    let info: {
      EncryptFilterName?: string | null;
      IsSignaturesPresent?: boolean;
    } = {};
    try {
      info = ((await doc.getMetadata()).info ?? {}) as typeof info;
    } catch {
      // Metadata is optional; treat the file as plain.
    }
    if (this.pdfDocument !== doc) return;
    this.callbacks.onDocInfo({
      editable: this.editable,
      encrypted: !!info.EncryptFilterName,
      signed: !!info.IsSignaturesPresent,
    });
  }

  /** Re-fit keyword zoom levels when the tab or sidebar changes size. */
  private scheduleResize(): void {
    cancelAnimationFrame(this.resizeFrame);
    this.resizeFrame = requestAnimationFrame(() => {
      if (!this.pdfDocument || this.container.clientWidth === 0) return;
      const value = this.viewer.currentScaleValue;
      if (SCALE_KEYWORDS.has(value)) this.viewer.currentScaleValue = value;
    });
  }

  private dispatchFind(
    type: "" | "again",
    findPrevious = false,
    query = this.find.input.value,
  ): void {
    this.eventBus.dispatch("find", {
      source: this,
      type,
      query,
      caseSensitive: false,
      entireWord: false,
      highlightAll: true,
      findPrevious,
      matchDiacritics: true,
    });
  }

  // ── Outline ─────────────────────────────────────────────────────────────

  private async buildOutline(doc: PDFDocumentProxy): Promise<void> {
    this.sidebar.replaceChildren();
    let outline: OutlineNode[] | null;
    try {
      outline = (await doc.getOutline()) as OutlineNode[] | null;
    } catch {
      outline = null;
    }
    if (this.pdfDocument !== doc) return;
    if (!outline || outline.length === 0) {
      this.sidebar.appendChild(
        el("p", "pdf-outline-empty", "No outline in this PDF."),
      );
      return;
    }
    this.sidebar.appendChild(this.renderOutline(outline));
  }

  private renderOutline(nodes: OutlineNode[]): HTMLUListElement {
    const list = el("ul", "pdf-outline");
    for (const node of nodes) {
      const item = el("li");
      const link = el("button", "pdf-outline-item", node.title || "(untitled)");
      link.type = "button";
      link.addEventListener("click", () => {
        if (node.dest) {
          void Promise.resolve(
            this.linkService.goToDestination(node.dest),
          ).catch(() => undefined);
        } else if (node.url) {
          this.callbacks.onExternalLink(node.url);
        }
      });
      item.appendChild(link);
      if (node.items?.length) item.appendChild(this.renderOutline(node.items));
      list.appendChild(item);
    }
    return list;
  }

  // ── Status / password ───────────────────────────────────────────────────

  private showLoading(): void {
    this.shell.setStatus(
      createPanelStatus({ state: "loading", title: "Loading PDF…" }),
    );
  }

  private clearStatus(): void {
    this.shell.setStatus(null);
  }

  /** A non-fatal problem; the document stays visible underneath. */
  private showNotice(message: string, hint: string): void {
    this.notice.replaceChildren(
      createInlineError({
        message,
        hint,
        onDismiss: () => {
          this.notice.replaceChildren();
          this.notice.hidden = true;
        },
      }),
    );
    this.notice.hidden = false;
  }

  private promptForPassword(
    incorrect: boolean,
    submit: (password: string) => void,
  ): void {
    const status = createPanelStatus({
      state: "empty",
      icon: "lock",
      title: "This PDF is password protected",
      description: incorrect
        ? "That password was incorrect. Try again."
        : "Enter the password to open it.",
    });
    const form = el("form", "pdf-password");
    const input = createInput({
      type: "password",
      size: "sm",
      ariaLabel: "PDF password",
    });
    input.autocomplete = "off";
    const ok = createButton({ label: "Open", variant: "primary", size: "sm" });
    ok.type = "submit";
    form.append(input, ok);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const value = input.value;
      this.showLoading();
      submit(value);
    });
    status.append(form);
    this.shell.setStatus(status);
    input.focus();
  }

  // ── Teardown ────────────────────────────────────────────────────────────

  private async closeDocument(): Promise<void> {
    const task = this.loadingTask;
    this.loadingTask = null;
    this.pdfDocument = null;
    this.uiManager = null;
    this.syncEditButtons();
    this.pendingFragment = "";
    this.viewer.setDocument(null as never);
    this.linkService.setDocument(null as never, null);
    this.sidebar.replaceChildren();
    this.find.reset();
    if (task) {
      try {
        await task.destroy();
      } catch {
        // Already destroyed.
      }
    }
  }
}
