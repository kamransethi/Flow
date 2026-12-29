/** @jest-environment jsdom */

import { PdfViewerApp } from "../../../webview/pdf-panel/pdfViewerApp";

jest.mock("../../../webview/pdf-panel/pdfjsGlobal", () => ({
  pdfjsLib: {
    GlobalWorkerOptions: {},
    AnnotationMode: { ENABLE: 2 },
    AnnotationEditorType: { NONE: 0, HIGHLIGHT: 9, FREETEXT: 3 },
  },
}));
jest.mock("../../../webview/pdf-panel/pdfWorker", () => ({
  getPdfWorker: jest.fn(),
  disposePdfWorker: jest.fn(),
}));
jest.mock("pdfjs-dist/web/pdf_viewer.mjs", () => {
  class EventBus {
    on = jest.fn();
    dispatch = jest.fn();
  }
  class PDFViewer {
    renderingQueue = null;
    currentScaleValue = "auto";
    currentPageNumber = 1;
    previousPage = jest.fn();
    nextPage = jest.fn();
    increaseScale = jest.fn();
    decreaseScale = jest.fn();
    setDocument = jest.fn();
    update = jest.fn();
  }
  class PDFLinkService {
    setViewer = jest.fn();
    setDocument = jest.fn();
  }
  return {
    EventBus,
    PDFViewer,
    PDFLinkService,
    PDFFindController: class {},
    GenericL10n: class {},
  };
});

function mount(): { app: PdfViewerApp; root: HTMLElement } {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const app = new PdfViewerApp(
    root,
    {
      workerSrc: "w",
      cMapUrl: "c",
      standardFontDataUrl: "s",
      wasmUrl: "x",
      title: "report.pdf",
    },
    { onExternalLink: jest.fn(), onDirty: jest.fn(), onDocInfo: jest.fn() },
  );
  return { app, root };
}

const slot = (root: HTMLElement, name: string) =>
  root.querySelector<HTMLElement>(`[data-slot="${name}"]`)!;
const names = (el: HTMLElement) =>
  Array.from(el.querySelectorAll("button")).map(
    (b) => b.getAttribute("aria-label") ?? b.textContent,
  );

describe("PDF panel PanelShell", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("renders exactly one PanelShell with the derived title and drops the restating file name", () => {
    const { root } = mount();
    expect(root.querySelectorAll(".ui-panel-shell")).toHaveLength(1);
    expect(root.querySelector(".ui-panel-shell-name")?.textContent).toBe(
      "Report",
    );
    expect(root.querySelector(".ui-panel-shell-file")?.textContent).toBe("");
    expect(
      root.querySelector<HTMLElement>(".ui-panel-shell-file")?.hidden,
    ).toBe(true);
    expect(root.querySelector<HTMLElement>(".ui-panel-shell-tag")?.hidden).toBe(
      true,
    );
    expect(root.querySelector(".pdf-toolbar")).toBeNull();
    expect(root.querySelector(".pdf-btn")).toBeNull();
  });

  it("follows the slot map and keeps find in a popover", () => {
    const { root } = mount();
    expect(names(slot(root, "leading"))).toEqual(["Toggle outline"]);
    expect(names(slot(root, "primary"))).toEqual([
      "Previous page",
      "Next page",
      "Find in PDF",
    ]);
    expect(names(slot(root, "zoom"))).toEqual(["Zoom out", "100%", "Zoom in"]);
    expect(slot(root, "fit").hidden).toBe(true);
    expect(names(slot(root, "actions"))).toEqual([
      "Highlight text",
      "Add a text note",
    ]);
    expect(
      slot(root, "primary").querySelector(".pdf-page-input"),
    ).not.toBeNull();
    expect(slot(root, "primary").querySelector(".pdf-find-input")).toBeNull();
    const popup = root.querySelector<HTMLElement>(".pdf-find-popup")!;
    expect(popup.hidden).toBe(true);
    expect(popup.querySelector(".pdf-find-input")).not.toBeNull();
    expect(names(popup)).toEqual([
      "Previous match",
      "Next match",
      "Close find",
    ]);
  });

  it("opens find from the header toggle and closes it with Escape, returning focus", () => {
    const { root } = mount();
    const findButton = slot(root, "primary").querySelector<HTMLButtonElement>(
      '[aria-label="Find in PDF"]',
    )!;
    const popup = root.querySelector<HTMLElement>(".pdf-find-popup")!;
    const input = popup.querySelector<HTMLInputElement>(".pdf-find-input")!;
    findButton.click();
    expect(popup.hidden).toBe(false);
    expect(findButton.getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(input);
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(popup.hidden).toBe(true);
    expect(findButton.getAttribute("aria-pressed")).toBe("false");
    expect(document.activeElement).toBe(findButton);
  });

  it("uses codicons, not text glyphs, for every icon-only header button", () => {
    const { root } = mount();
    const header = root.querySelector(".ui-panel-shell-header")!;
    for (const btn of Array.from(
      header.querySelectorAll<HTMLButtonElement>(".ui-icon-button"),
    )) {
      expect(btn.querySelector(".codicon")).not.toBeNull();
      expect(btn.textContent?.trim()).toBe("");
    }
  });

  it("shows a zoom readout that opens Fit width, Fit page and 50-200% presets", () => {
    const { app, root } = mount();
    const readout = root.querySelector<HTMLButtonElement>(".pdf-zoom-readout")!;
    expect(app.zoomLabel).toBe("100%");
    expect(readout.getAttribute("aria-haspopup")).toBe("menu");
    expect(readout.querySelector(".codicon-chevron-down")).not.toBeNull();

    readout.click();
    const menu = document.querySelector<HTMLElement>(".ui-menu-floating")!;
    const labels = Array.from(menu.querySelectorAll(".ui-menu-text")).map(
      (n) => n.textContent,
    );
    expect(labels).toEqual([
      "Fit width",
      "Fit page",
      "50%",
      "75%",
      "100%",
      "125%",
      "150%",
      "200%",
    ]);
    const viewer = (app as unknown as { viewer: { currentScaleValue: string } })
      .viewer;
    Array.from(menu.querySelectorAll<HTMLElement>(".ui-menu-item"))
      .find((n) => n.textContent?.includes("150%"))!
      .click();
    expect(viewer.currentScaleValue).toBe("1.5");
    expect(document.querySelector(".ui-menu-floating")).toBeNull();
  });

  it("updates the readout when pdf.js changes the scale", () => {
    const { app } = mount();
    const bus = (app as unknown as { eventBus: { on: jest.Mock } }).eventBus;
    const call = bus.on.mock.calls.find((c) => c[0] === "scalechanging");
    call?.[1]({ scale: 1.25 });
    expect(app.zoomLabel).toBe("125%");
  });

  it("toggles the outline with a pressed state", () => {
    const { root } = mount();
    const toggle = slot(root, "leading").querySelector("button")!;
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    toggle.click();
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector<HTMLElement>(".pdf-sidebar")?.hidden).toBe(false);
  });

  it("shows errors as an error PanelStatus with what happened and why", () => {
    const { app, root } = mount();
    expect(slot(root, "status").hidden).toBe(true);
    app.showError("Boom");
    const status = slot(root, "status");
    expect(status.hidden).toBe(false);
    expect(status.querySelector(".ui-panel-status-error")).not.toBeNull();
    expect(status.textContent).toContain("This PDF could not be opened");
    expect(status.textContent).toContain("Boom");
    const retry = status.querySelector<HTMLButtonElement>("button");
    expect(retry?.textContent).toBe("Retry");
    retry?.click();
    expect(root.querySelector(".ui-panel-status-loading")).not.toBeNull();
    expect(root.querySelector(".pdf-status-error")).toBeNull();
  });
});
