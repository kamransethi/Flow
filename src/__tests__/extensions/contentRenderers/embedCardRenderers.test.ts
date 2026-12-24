/** @jest-environment jsdom */

/**
 * Drawing, BPMN and Spreadsheet previews adopt the shared embed card
 * (UX review 6.9 "Embeds", P-25): one hover toolbar, one set of
 * loading/empty/error states, one save-status badge.
 */

const mountIronCalcEmbed = jest.fn(() => ({
  flush: jest.fn(),
  destroy: jest.fn(),
}));
jest.mock("../../../webview/extensions/contentRenderers/ironCalcEmbed", () => ({
  mountIronCalcEmbed,
}));
jest.mock("../../../webview/utils/clipboardUtils", () => ({
  copyToClipboard: jest.fn().mockResolvedValue(true),
}));

import { readFileSync } from "fs";
import { join } from "path";
import { copyToClipboard } from "../../../webview/utils/clipboardUtils";
import { excalidrawRenderer } from "../../../webview/extensions/contentRenderers/excalidrawRenderer";
import { contentRendererRegistry } from "../../../webview/extensions/contentRenderers";
import { spreadsheetRenderer } from "../../../webview/extensions/contentRenderers/spreadsheetRenderer";
import "../../../webview/extensions/contentRenderers/bpmnRenderer";
import "../../../webview/extensions/contentRenderers/dmnRenderer";
import { appendFlowPreview } from "../../../webview/extensions/bpmn";
import { DMN_STUB } from "../../../webview/extensions/dmn";
import {
  markExternalDraftConflict,
  resetExternalDraftsForTests,
  stageExternalDraft,
} from "../../../webview/core/pendingExternalWrites";
import type {
  ContentRenderer,
  ExternalRenderContext,
} from "../../../webview/extensions/contentRenderers/types";
import { MessageType } from "../../../shared/messageTypes";

const copy = copyToClipboard as jest.Mock;
const bpmnRenderer = contentRendererRegistry.get("bpmn") as ContentRenderer;
const dmnRenderer = contentRendererRegistry.get("dmn") as ContentRenderer;

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="120"><rect/></svg>';
const BPMN_XML =
  '<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"/>';
const DMN_XML =
  '<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/"/>';

async function flush(): Promise<void> {
  for (let i = 0; i < 4; i++) await Promise.resolve();
}

function render(
  renderer: ContentRenderer,
  raw: string,
  filePath: string | null = null,
  context: ExternalRenderContext = { draftId: "draft-1" },
) {
  const host = document.createElement("div");
  host.className = "drawing-block-preview";
  const el = renderer.renderPreview(
    renderer.parseContent(raw),
    filePath,
    context,
  );
  host.appendChild(el);
  document.body.appendChild(host);
  return { host, el };
}

const action = (el: HTMLElement, name: string) =>
  el.querySelector<HTMLButtonElement>(
    `.ui-embed-card-toolbar [data-action="${name}"]`,
  );

const posted: Array<Record<string, unknown>> = [];
(window as unknown as { vscode: unknown }).vscode = {
  postMessage: (msg: Record<string, unknown>) => posted.push(msg),
};

function menuItem(id: string): HTMLElement {
  const item = document.querySelector<HTMLElement>(
    `.ui-menu [data-id="${id}"]`,
  );
  if (!item) throw new Error(`no menu item ${id}`);
  return item;
}

beforeEach(() => {
  document.body.innerHTML = "";
  posted.length = 0;
  copy.mockClear();
  mountIronCalcEmbed.mockClear();
  resetExternalDraftsForTests();
});

describe.each([
  ["drawing", () => excalidrawRenderer],
  ["bpmn", () => bpmnRenderer],
  ["dmn", () => dmnRenderer],
  ["spreadsheet", () => spreadsheetRenderer],
])("%s preview", (type, getRenderer) => {
  const sample = () =>
    type === "drawing"
      ? JSON.stringify({ elements: [{ id: "a" }], __svgPreview: SVG })
      : type === "bpmn"
        ? appendFlowPreview(BPMN_XML, SVG)
        : type === "dmn"
          ? appendFlowPreview(DMN_XML, SVG)
          : "Name,Qty\nApple,3";

  it("is an embed card with the shared hover toolbar", () => {
    const { el } = render(getRenderer(), sample());
    expect(el.classList.contains("ui-embed-card")).toBe(true);
    expect(el.dataset.embedType).toBe(type);
    expect(action(el, "open")).not.toBeNull();
    expect(action(el, "copy")).not.toBeNull();
  });

  it("Open editor goes through the container", () => {
    const openEditor = jest.fn();
    const { el } = render(getRenderer(), sample(), null, {
      draftId: "d",
      openEditor,
    });
    action(el, "open")!.click();
    expect(openEditor).toHaveBeenCalledTimes(1);
  });

  it("falls back to the container's double-click entry point", () => {
    const { host, el } = render(getRenderer(), sample());
    const dbl = jest.fn();
    host.addEventListener("dblclick", dbl);
    action(el, "open")!.click();
    expect(dbl).toHaveBeenCalledTimes(1);
    // The toolbar click itself never reaches the block.
    const click = jest.fn();
    host.addEventListener("click", click);
    action(el, "open")!.click();
    expect(click).not.toHaveBeenCalled();
  });

  it("shows the shared save badge for a linked file's pending write", () => {
    const { el } = render(getRenderer(), sample(), "./x.file", {
      draftId: "draft-badge",
    });
    const badge = el.querySelector<HTMLElement>(".ui-embed-card-status")!;
    expect(badge.hidden).toBe(true);
    stageExternalDraft("draft-badge", {
      filePath: "./x.file",
      payload: { kind: "text", content: "x" },
    });
    expect(badge.hidden).toBe(false);
    expect(badge.dataset.status).toBe("unsaved");
    markExternalDraftConflict("draft-badge", "r2");
    expect(badge.dataset.status).toBe("error");
    expect(badge.title).toBe("The external file changed on disk.");
  });

  it("has one Open editor and lists the container's actions in More", () => {
    const onSelect = jest.fn();
    const { el } = render(getRenderer(), sample(), null, {
      draftId: "d-more",
      moreActions: () => [
        { id: "store-file", label: "Save to a file…", onSelect },
      ],
    });
    expect(el.querySelectorAll('[data-action="open"]')).toHaveLength(1);
    action(el, "more")!.click();
    menuItem("store-file").click();
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("hides More when neither the renderer nor the container has actions", () => {
    const { el } = render(getRenderer(), sample());
    const more = action(el, "more");
    expect(more === null || more.hidden).toBe(true);
  });

  it("disposePreview unsubscribes the badge", () => {
    const renderer = getRenderer();
    const { host, el } = render(renderer, sample(), "./x.file", {
      draftId: "draft-dispose",
    });
    renderer.disposePreview?.(host);
    stageExternalDraft("draft-dispose", {
      filePath: "./x.file",
      payload: { kind: "text", content: "x" },
    });
    expect(el.querySelector<HTMLElement>(".ui-embed-card-status")!.hidden).toBe(
      true,
    );
  });
});

describe("Drawing card", () => {
  it("renders the stored SVG preview at its natural width", () => {
    const { el } = render(
      excalidrawRenderer,
      JSON.stringify({ elements: [{ id: "a" }], __svgPreview: SVG }),
    );
    const preview = el.querySelector<HTMLElement>(
      ".drawing-block-svg-preview",
    )!;
    expect(preview.querySelector("svg")).not.toBeNull();
    expect(preview.style.maxWidth).toBe("120px");
    expect(el.dataset.state).toBe("ready");
  });

  it("adds a keyboard-accessible resize handle that changes width only, and removes it on dispose", () => {
    const { el } = render(
      excalidrawRenderer,
      JSON.stringify({ elements: [{ id: "a" }], __svgPreview: SVG }),
    );
    const preview = el.querySelector<HTMLElement>(
      ".drawing-block-svg-preview",
    )!;
    const handle = preview.querySelector<HTMLElement>(".width-resize-handle")!;
    expect(handle).not.toBeNull();
    expect(handle.getAttribute("aria-label")).toBe("Resize drawing");
    expect(handle.tabIndex).toBe(0);
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    expect(preview.style.width).not.toBe("");
    expect(preview.style.height).toBe("");
    expect(preview.querySelector("svg")!.getAttribute("width")).toBe("120");
    excalidrawRenderer.disposePreview?.(el);
    expect(el.querySelector(".width-resize-handle")).toBeNull();
  });

  it("shows a tall drawing in full: no height cap and no scroll container", () => {
    const css = readFileSync(
      join(__dirname, "../../../webview/extensions/linkedContent.css"),
      "utf8",
    );
    expect(css).not.toContain("max-height: 320px");
    expect(css).not.toContain("max-height: 70vh");
    expect(css).not.toContain("drawing-block-svg-scroll");
    const { el } = render(
      excalidrawRenderer,
      JSON.stringify({ elements: [{ id: "a" }], __svgPreview: SVG }),
    );
    expect(el.querySelector(".drawing-block-svg-scroll")).toBeNull();
    const preview = el.querySelector<HTMLElement>(
      ".drawing-block-svg-preview",
    )!;
    expect(preview.querySelector(":scope > svg")).not.toBeNull();
  });

  it("can be enlarged again after being shrunk, even though the block hugs its content", () => {
    const { el } = render(
      excalidrawRenderer,
      JSON.stringify({ elements: [{ id: "a" }], __svgPreview: SVG }),
    );
    const preview = el.querySelector<HTMLElement>(
      ".drawing-block-svg-preview",
    )!;
    // Put the preview inside an editor column of 1000px content width, with a
    // parent that hugs the preview (as .drawing-block-wrapper does).
    const column = document.createElement("div");
    column.className = "ProseMirror";
    Object.defineProperty(column, "clientWidth", { value: 1000 });
    const hugging = preview.parentElement!;
    column.appendChild(hugging);
    document.body.appendChild(column);
    const handle = preview.querySelector<HTMLElement>(".width-resize-handle")!;
    const press = (key: string, shiftKey = false) =>
      handle.dispatchEvent(
        new KeyboardEvent("keydown", { key, shiftKey, bubbles: true }),
      );
    // jsdom has no layout: report the preview's current inline width, and make
    // the hugging parent follow it (this is what broke the old max-width).
    const widthNow = () => parseFloat(preview.style.width) || 300;
    Object.defineProperty(preview, "getBoundingClientRect", {
      value: () => ({ width: widthNow() }),
    });
    Object.defineProperty(hugging, "clientWidth", {
      get: () => widthNow(),
    });
    press("ArrowLeft", true); // 300 -> 200
    press("ArrowLeft", true); // -> 120 (min)
    const shrunk = parseFloat(preview.style.width);
    expect(shrunk).toBe(120);
    press("ArrowRight", true);
    press("ArrowRight", true);
    press("ArrowRight", true);
    expect(parseFloat(preview.style.width)).toBeGreaterThan(shrunk);
    expect(parseFloat(preview.style.width)).toBe(420);
    column.remove();
  });

  it("copies the drawing as Excalidraw clipboard JSON without the cached SVG", async () => {
    const { el } = render(
      excalidrawRenderer,
      JSON.stringify({
        type: "excalidraw",
        elements: [{ id: "a" }],
        files: {},
        __svgPreview: SVG,
      }),
    );
    action(el, "copy")!.click();
    await flush();
    const text = copy.mock.calls[0][0] as string;
    expect(JSON.parse(text)).toEqual({
      type: "excalidraw/clipboard",
      elements: [{ id: "a" }],
      files: {},
    });
  });

  it("exports the preview as SVG from the Export menu", () => {
    const { el } = render(
      excalidrawRenderer,
      JSON.stringify({ elements: [{ id: "a" }], __svgPreview: SVG }),
    );
    action(el, "export")!.click();
    document
      .querySelector<HTMLElement>('.ui-menu [data-id="copy-svg"]')!
      .click();
    expect(copy).toHaveBeenCalledWith(SVG);
  });

  it("saves the preview as an SVG file through the host", () => {
    const { el } = render(
      excalidrawRenderer,
      JSON.stringify({ elements: [{ id: "a" }], __svgPreview: SVG }),
      null,
      { draftId: "d", exportName: "notes-drawing-1" },
    );
    action(el, "export")!.click();
    expect(menuItem("save-svg").textContent).toContain("Save as SVG…");
    menuItem("save-svg").click();
    expect(posted).toEqual([
      {
        type: MessageType.EXPORT_EMBED_FILE,
        format: "svg",
        suggestedName: "notes-drawing-1.svg",
        data: SVG,
      },
    ]);
  });

  it("an empty drawing shows the shared empty state with Open editor", () => {
    const { el, host } = render(
      excalidrawRenderer,
      JSON.stringify({ elements: [] }),
    );
    expect(el.dataset.state).toBe("empty");
    const empty = el.querySelector(".ui-empty-state")!;
    expect(empty.textContent).toContain("Empty drawing");
    const dbl = jest.fn();
    host.addEventListener("dblclick", dbl);
    empty.querySelector<HTMLButtonElement>("button")!.click();
    expect(dbl).toHaveBeenCalled();
  });

  it("a drawing without a cached preview says so instead of a stub canvas", () => {
    const { el } = render(
      excalidrawRenderer,
      JSON.stringify({ elements: [{ id: "a" }] }),
    );
    expect(el.dataset.state).toBe("empty");
    expect(el.textContent).toContain("No preview yet");
  });

  it("malformed drawing JSON shows the shared error state", () => {
    const { el } = render(excalidrawRenderer, "{not json");
    expect(el.dataset.state).toBe("error");
    expect(el.querySelector(".ui-inline-error")).not.toBeNull();
  });
});

describe("BPMN card", () => {
  it("renders the cached SVG and copies the XML without the preview comment", async () => {
    const { el } = render(bpmnRenderer, appendFlowPreview(BPMN_XML, SVG));
    expect(el.querySelector(".bpmn-block-svg-preview svg")).not.toBeNull();
    action(el, "copy")!.click();
    await flush();
    expect(copy).toHaveBeenCalledWith(BPMN_XML);
  });

  it("without a cached preview shows a pending state, not a stub", () => {
    const { el } = render(bpmnRenderer, BPMN_XML);
    expect(el.dataset.state).toBe("empty");
    expect(el.textContent).toContain("No preview yet");
    action(el, "export")!.click();
    const item = document.querySelector<HTMLElement>(
      '.ui-menu [data-id="copy-svg"]',
    )!;
    expect(item.getAttribute("aria-disabled")).toBe("true");
    expect(menuItem("save-svg").getAttribute("aria-disabled")).toBe("true");
  });

  it("shows an error branch for unreadable XML instead of No preview yet", () => {
    const { el } = render(bpmnRenderer, "<bpmn:definitions>");
    expect(el.dataset.state).toBe("error");
    expect(el.textContent).toContain("could not be read");
    expect(el.textContent).not.toContain("No preview yet");
    expect(
      el.querySelector<HTMLButtonElement>(".ui-inline-error-actions button")
        ?.textContent,
    ).toBe("Open editor");
  });

  it("uses the uniform open-editor tooltip wording and casing", () => {
    const { el } = render(bpmnRenderer, BPMN_XML);
    expect(action(el, "open")?.getAttribute("aria-label")).toBe(
      "Open in BPMN editor",
    );
    expect(bpmnRenderer.label).toBe("BPMN process");
  });

  it("uses the generic MODELER_* contract with the bpmn discriminator", () => {
    expect(bpmnRenderer.onSaved).toBe(MessageType.MODELER_SAVED);
    expect(bpmnRenderer.derivedPreview?.generatedMessageType).toBe(
      MessageType.MODELER_PREVIEW_GENERATED,
    );
    expect(bpmnRenderer.derivedPreview?.buildRequest("<x/>", "r1")).toEqual({
      format: "bpmn",
      content: "<x/>",
      requestId: "r1",
    });
    const opened: unknown[] = [];
    const onOpen = (event: Event) => opened.push((event as CustomEvent).detail);
    window.addEventListener("diagram:open-bpmn", onOpen);
    bpmnRenderer.openEditor("<bpmn/>", "r1");
    window.removeEventListener("diagram:open-bpmn", onOpen);
    expect(opened).toEqual([
      { format: "bpmn", requestId: "r1", content: "<bpmn/>" },
    ]);
  });

  it("saves the cached SVG without the XML", () => {
    const { el } = render(
      bpmnRenderer,
      appendFlowPreview(BPMN_XML, SVG),
      "./flows/order.bpmn",
    );
    action(el, "export")!.click();
    menuItem("save-svg").click();
    expect(posted).toEqual([
      expect.objectContaining({
        type: MessageType.EXPORT_EMBED_FILE,
        format: "svg",
        suggestedName: "order.svg",
        data: SVG,
      }),
    ]);
  });
});

describe("DMN card", () => {
  it("renders the cached DRD SVG and copies the DMN XML without the preview comment", async () => {
    const { el } = render(dmnRenderer, appendFlowPreview(DMN_XML, SVG));
    expect(el.getAttribute("role")).toBe("group");
    expect(el.getAttribute("aria-label")).toBe("DMN decision");
    expect(el.querySelector(".dmn-block-svg-preview svg")).not.toBeNull();
    action(el, "copy")!.click();
    await flush();
    expect(copy).toHaveBeenCalledWith(DMN_XML);
  });

  it("keeps DRD connection markers and exports the sanitised SVG", () => {
    const markerSvg =
      '<svg xmlns="http://www.w3.org/2000/svg"><defs><marker id="arrow"><path d="M0 0L4 4"/></marker></defs><script>alert(1)</script><path d="M0 0L50 0" style="marker-end: url(#arrow)"/></svg>';
    const { el } = render(dmnRenderer, appendFlowPreview(DMN_XML, markerSvg));
    const path = el.querySelector(".dmn-block-svg-preview svg > path");
    expect(path?.getAttribute("style")).toContain("marker-end");
    expect(path?.getAttribute("style")).toContain("url(#arrow)");
    expect(el.querySelector(".dmn-block-svg-preview script")).toBeNull();
    action(el, "export")!.click();
    menuItem("save-svg").click();
    const saved = posted.find((m) => m.type === MessageType.EXPORT_EMBED_FILE);
    expect(String(saved?.data)).toContain("marker-end");
    expect(String(saved?.data)).not.toContain("alert(1)");
  });

  it("sanitises a cached SVG preview and rejects one that is not SVG", () => {
    const hostile =
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect onclick="x"/></svg>';
    const { el } = render(dmnRenderer, appendFlowPreview(DMN_XML, hostile));
    const svg = el.querySelector(".dmn-block-svg-preview svg");
    expect(svg?.querySelector("script")).toBeNull();
    expect(svg?.querySelector("rect")?.hasAttribute("onclick")).toBe(false);

    const invalid = render(dmnRenderer, appendFlowPreview(DMN_XML, "<bad/>"));
    expect(invalid.el.dataset.state).toBe("error");
    expect(invalid.el.textContent).toContain(
      "This DMN preview could not be read",
    );
  });

  it("shows the empty state for an empty DMN block", () => {
    const { el } = render(dmnRenderer, "   ");
    expect(el.dataset.state).toBe("empty");
    expect(el.textContent).toContain("Empty DMN decision");
    expect(
      el.querySelector<HTMLButtonElement>(".ui-embed-card-body button")
        ?.textContent,
    ).toBe("Open editor");
  });

  it("without a cached preview shows a pending state, not a stub", () => {
    const { el } = render(dmnRenderer, DMN_XML);
    expect(el.dataset.state).toBe("empty");
    expect(el.textContent).toContain("No preview yet");
    action(el, "export")!.click();
    const item = document.querySelector<HTMLElement>(
      '.ui-menu [data-id="copy-svg"]',
    )!;
    expect(item.getAttribute("aria-disabled")).toBe("true");
    expect(menuItem("save-svg").getAttribute("aria-disabled")).toBe("true");
  });

  it("keeps the saved content and appends or drops the preview comment", () => {
    expect(
      dmnRenderer.extractSavedContent({ content: DMN_XML, svg: SVG }),
    ).toBe(appendFlowPreview(DMN_XML, SVG));
    expect(dmnRenderer.extractSavedContent({ content: DMN_XML, svg: "" })).toBe(
      DMN_XML,
    );
  });

  it("shows an error branch for unreadable XML instead of No preview yet", () => {
    const { el } = render(dmnRenderer, "<definitions>");
    expect(el.dataset.state).toBe("error");
    expect(el.textContent).toContain("could not be read");
    expect(el.textContent).not.toContain("No preview yet");
    expect(
      el.querySelector<HTMLButtonElement>(".ui-inline-error-actions button")
        ?.textContent,
    ).toBe("Open editor");
  });

  it("uses the uniform open-editor tooltip wording and casing", () => {
    const { el } = render(dmnRenderer, DMN_XML);
    expect(action(el, "open")?.getAttribute("aria-label")).toBe(
      "Open in DMN editor",
    );
    expect(dmnRenderer.label).toBe("DMN decision");
    expect(dmnRenderer.defaultFilename("order", 1)).toBe(
      "order-decision-1.dmn",
    );
  });

  it("uses the generic MODELER_* contract with the dmn discriminator", () => {
    expect(dmnRenderer.onSaved).toBe(MessageType.MODELER_SAVED);
    expect(dmnRenderer.derivedPreview?.generatedMessageType).toBe(
      MessageType.MODELER_PREVIEW_GENERATED,
    );
    expect(dmnRenderer.derivedPreview?.requestEvent).toBe(
      "linkedContent:generateDmnPreview",
    );
    expect(dmnRenderer.derivedPreview?.buildRequest("<dmn/>", "r1")).toEqual({
      format: "dmn",
      content: "<dmn/>",
      requestId: "r1",
    });
    const opened: unknown[] = [];
    const onOpen = (event: Event) => opened.push((event as CustomEvent).detail);
    window.addEventListener("diagram:open-dmn", onOpen);
    dmnRenderer.openEditor("<dmn/>", "r1");
    dmnRenderer.openEditor("", "r2");
    window.removeEventListener("diagram:open-dmn", onOpen);
    expect(opened).toEqual([
      { format: "dmn", requestId: "r1", content: "<dmn/>" },
      { format: "dmn", requestId: "r2", content: DMN_STUB },
    ]);
  });

  it("saves the cached SVG without the XML", () => {
    const { el } = render(
      dmnRenderer,
      appendFlowPreview(DMN_XML, SVG),
      "./decisions/order.dmn",
    );
    action(el, "export")!.click();
    menuItem("save-svg").click();
    expect(posted).toEqual([
      expect.objectContaining({
        type: MessageType.EXPORT_EMBED_FILE,
        format: "svg",
        suggestedName: "order.svg",
        data: '<svg xmlns="http://www.w3.org/2000/svg" width="120"><rect></rect></svg>',
      }),
    ]);
  });
});

describe("Spreadsheet card (P-25: one rule for .csv and .xlsx)", () => {
  it(".csv: a read-only table preview inside the card, with a hint", () => {
    const { el } = render(
      spreadsheetRenderer,
      'Name,Note\nApple,"<b>x</b>"',
      "./data.csv",
    );
    expect(el.querySelector("table.sheet-preview-table")).not.toBeNull();
    expect(el.querySelector("b")).toBeNull();
    expect(el.textContent).toContain("<b>x</b>");
    expect(el.querySelector(".ui-embed-card-hint")?.textContent).toContain(
      "Read-only preview",
    );
    expect(mountIronCalcEmbed).not.toHaveBeenCalled();
  });

  it(".csv: Copy copies CSV and Export offers a Markdown table", async () => {
    const { el } = render(spreadsheetRenderer, "A,B\n1,2", "./d.csv");
    action(el, "copy")!.click();
    await flush();
    expect(copy).toHaveBeenLastCalledWith("A,B\n1,2");
    action(el, "export")!.click();
    document
      .querySelector<HTMLElement>('.ui-menu [data-id="copy-markdown-table"]')!
      .click();
    expect(copy).toHaveBeenLastCalledWith(
      "| A | B |\n| --- | --- |\n| 1 | 2 |\n",
    );
  });

  it(".csv: Save as CSV writes the file through the host", () => {
    const { el } = render(spreadsheetRenderer, "A,B\n1,2", "./data/d.csv");
    action(el, "export")!.click();
    menuItem("save-csv").click();
    expect(posted).toEqual([
      {
        type: MessageType.EXPORT_EMBED_FILE,
        format: "csv",
        suggestedName: "d.csv",
        data: "A,B\n1,2",
      },
    ]);
  });

  it(".xlsx: the live grid sits inside the same card chrome", () => {
    const { el } = render(spreadsheetRenderer, "QUJD", "./book.xlsx", {
      draftId: "x1",
    });
    expect(mountIronCalcEmbed).toHaveBeenCalledTimes(1);
    const grid = el.querySelector<HTMLElement>("[data-ironcalc-embed]")!;
    expect(grid).not.toBeNull();
    // The card root is not part of the live region: its toolbar must
    // stay reachable and must not be swallowed by the grid.
    expect(el.hasAttribute("data-ironcalc-embed")).toBe(false);
    expect(grid.contains(action(el, "open"))).toBe(false);
    expect(el.querySelector(".sheet-live-grid-status")).toBeNull();
    // An .xlsx workbook has no text source to copy, and says why.
    expect(action(el, "copy")!.disabled).toBe(true);
    expect(action(el, "copy")!.title).toMatch(/grid/i);
  });

  it(".xlsx: edits show Unsaved on the shared badge", () => {
    const { el } = render(spreadsheetRenderer, "QUJD", "./book.xlsx", {
      draftId: "x2",
    });
    const opts = (mountIronCalcEmbed.mock.calls[0] as unknown[])[1] as {
      onDirty: (b: string) => void;
    };
    opts.onDirty("QUJDRA==");
    const badge = el.querySelector<HTMLElement>(".ui-embed-card-status")!;
    expect(badge.dataset.status).toBe("unsaved");
    expect(badge.textContent).toContain("Unsaved");
  });

  it("an empty sheet shows the shared empty state", () => {
    const { el } = render(spreadsheetRenderer, "", "./d.csv");
    expect(el.dataset.state).toBe("empty");
  });
});

describe("linked diagram cards open the diagram viewer (spec 215)", () => {
  it.each([
    [
      "bpmn",
      bpmnRenderer,
      appendFlowPreview(BPMN_XML, SVG),
      "Open in BPMN editor",
    ],
    ["dmn", dmnRenderer, appendFlowPreview(DMN_XML, SVG), "Open in DMN editor"],
  ] as const)(
    "%s: toolbar action and double-click open the viewer, not the editor",
    (kind, renderer, raw, editorLabel) => {
      const { host, el } = render(renderer, raw, `./diagram.${kind}`, {
        draftId: `viewer-${kind}`,
        diagramIndex: 2,
        openEditor: jest.fn(),
      });
      expect(action(el, "open-viewer")).not.toBeNull();
      const opened: unknown[] = [];
      const listener = (e: Event) => opened.push((e as CustomEvent).detail);
      window.addEventListener("diagram:open-viewer", listener);
      const containerDbl = jest.fn();
      host.addEventListener("dblclick", containerDbl);
      el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      window.removeEventListener("diagram:open-viewer", listener);
      expect(containerDbl).not.toHaveBeenCalled();
      expect(opened[0]).toMatchObject({
        kind,
        index: 2,
        filePath: `./diagram.${kind}`,
        editorLabel,
        svg: expect.stringContaining("<svg"),
      });
    },
  );
});
