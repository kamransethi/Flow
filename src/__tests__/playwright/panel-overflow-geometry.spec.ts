/**
 * ADR 0042 / spec 249 geometry matrix: pane widths 320..1280 with long neutral
 * titles. Asserts from bounding boxes, not screenshots: no overlaps, no clip,
 * no horizontal overflow, constant header height, commit actions visible,
 * page input usable, and every folded action reachable in ≤2 clicks.
 */
import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { buildTestPdf } from "../helpers/buildTestPdf";
import { parseHtmlOutline } from "../../editor/htmlOutlineModel";
import { buildPreviewDocument } from "../../editor/htmlOutlinePreviewHtml";

const WIDTHS = [320, 480, 600, 720, 900, 1024, 1280] as const;
const LONG_FILE = "Quarterly-Website-Redesign-Launch-Checklist-Final-Review";
const HARNESS = path.resolve(__dirname, "harness");

interface GeometryOptions {
  commitLabels?: string[];
  pageInput?: boolean;
  expectOverflowTrigger?: boolean;
}

interface GeometryResult {
  height: number;
  violations: string[];
  controls: number;
}

async function waitForPlan(page: Page): Promise<void> {
  await page.waitForTimeout(180);
}

async function measureHeader(
  page: Page,
  opts: GeometryOptions,
): Promise<GeometryResult> {
  return page.evaluate((options) => {
    const violations: string[] = [];
    const header = document.querySelector<HTMLElement>(
      ".ui-panel-shell-header",
    );
    if (!header) return { height: 0, violations: ["no header"], controls: 0 };
    const rect = header.getBoundingClientRect();
    const visible = (el: Element): boolean => {
      if (el.closest("[hidden]")) return false;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden")
        return false;
      const box = el.getBoundingClientRect();
      return box.width > 0.5 && box.height > 0.5;
    };
    const controls = Array.from(
      header.querySelectorAll<HTMLElement>(
        "button, input, select, textarea, [role='button'], a[href]",
      ),
    ).filter(visible);
    const boxes = controls.map((el) => ({
      el,
      label:
        el.getAttribute("aria-label") ||
        el.getAttribute("title") ||
        el.textContent?.trim() ||
        el.tagName.toLowerCase(),
      box: el.getBoundingClientRect(),
    }));
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i];
      if (
        a.box.left < rect.left - 0.5 ||
        a.box.right > rect.right + 0.5 ||
        a.box.top < rect.top - 0.5 ||
        a.box.bottom > rect.bottom + 0.5
      ) {
        violations.push(`clipped control: ${a.label}`);
      }
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        const overlapX =
          Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const overlapY =
          Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (overlapX > 0.5 && overlapY > 0.5) {
          violations.push(`overlap: ${a.label} / ${b.label}`);
        }
      }
    }
    if (header.scrollWidth > header.clientWidth + 1) {
      violations.push(
        `header scrollWidth ${header.scrollWidth} > ${header.clientWidth}`,
      );
    }
    for (const slot of Array.from(
      header.querySelectorAll<HTMLElement>(":scope > [data-slot]"),
    )) {
      if (slot.hidden) continue;
      if (
        slot.scrollWidth > slot.clientWidth + 1 &&
        slot.dataset.slot !== "title"
      ) {
        violations.push(
          `slot ${slot.dataset.slot} overflows ${slot.scrollWidth}/${slot.clientWidth}`,
        );
      }
      const hasVisibleChild = Array.from(slot.children).some((child) => {
        const el = child as HTMLElement;
        if (el.hidden) return false;
        const style = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          box.width > 0.5 &&
          box.height > 0.5
        );
      });
      if (!hasVisibleChild && !(slot.textContent ?? "").trim()) {
        violations.push(`empty visible slot: ${slot.dataset.slot}`);
      }
    }
    const title = header.querySelector<HTMLElement>(".ui-panel-shell-name");
    if (title) {
      const tb = title.getBoundingClientRect();
      if (tb.right > rect.right + 0.5 || tb.left < rect.left - 0.5) {
        violations.push("title clipped outside header");
      }
    }
    for (const label of options.commitLabels ?? []) {
      const found = boxes.some(
        (b) =>
          b.label === label ||
          b.label.startsWith(`${label} `) ||
          (b.el.textContent ?? "").includes(label),
      );
      if (!found) violations.push(`commit action missing: ${label}`);
    }
    if (options.pageInput) {
      const input = header.querySelector<HTMLInputElement>(
        ".pdf-page-input, .office-page-input",
      );
      if (!input) violations.push("page input missing");
      else if (!input.closest("[hidden]")) {
        if (!input.value.trim()) violations.push("page input empty");
        const ib = input.getBoundingClientRect();
        if (ib.width < 30) {
          violations.push(`page input too narrow: ${ib.width.toFixed(1)}px`);
        }
      } else {
        violations.push("page input folded away");
      }
    }
    const trigger = header.querySelector<HTMLElement>(
      ".ui-panel-shell-overflow .ui-menu-trigger",
    );
    if (options.expectOverflowTrigger === true) {
      if (!trigger || !visible(trigger)) {
        violations.push("overflow trigger not visible");
      }
    } else if (options.expectOverflowTrigger === false) {
      if (trigger && visible(trigger)) {
        violations.push("overflow trigger visible for file-only header");
      }
    }
    return { height: rect.height, violations, controls: controls.length };
  }, opts);
}

async function checkReachability(page: Page): Promise<string[]> {
  const state = await page.evaluate(() => {
    const header = document.querySelector<HTMLElement>(
      ".ui-panel-shell-header",
    );
    if (!header) return { hiddenLabels: [], triggerVisible: false };
    const labels: string[] = [];
    for (const wrapper of Array.from(
      header.querySelectorAll<HTMLElement>("[data-overflow-item]"),
    )) {
      if (!wrapper.hidden) continue;
      const control = wrapper.querySelector<HTMLElement>(
        "button, input, select, textarea, [role='button'], a[href]",
      );
      if (!control || control.hidden) continue;
      if (wrapper.querySelector(".ui-panel-shell-file")) continue;
      const label =
        control.getAttribute("aria-label") ||
        control.getAttribute("title") ||
        control.textContent?.trim();
      if (label) labels.push(label);
    }
    const trigger = header.querySelector<HTMLElement>(
      ".ui-panel-shell-overflow .ui-menu-trigger",
    );
    const triggerVisible = Boolean(
      trigger &&
      !trigger.hidden &&
      !trigger.closest("[hidden]") &&
      trigger.getBoundingClientRect().width > 0.5 &&
      trigger.getBoundingClientRect().height > 0.5,
    );
    return { hiddenLabels: labels, triggerVisible };
  });
  const problems: string[] = [];
  let menuLabels: string[] = [];
  if (state.triggerVisible) {
    const trigger = page.locator(".ui-panel-shell-overflow .ui-menu-trigger");
    await trigger.click();
    const menu = page.locator(".ui-menu-floating");
    if ((await menu.count()) === 0) {
      problems.push("visible trigger opens no menu");
    } else {
      menuLabels = await menu
        .locator(".ui-menu-item")
        .evaluateAll((nodes) =>
          nodes.map(
            (n) =>
              n.querySelector(".ui-menu-text")?.textContent?.trim() ||
              n.textContent?.trim() ||
              "",
          ),
        );
      if (menuLabels.length === 0)
        problems.push("visible trigger opens empty menu");
      await page.keyboard.press("Escape");
    }
  }
  for (const label of state.hiddenLabels) {
    const match = menuLabels.some(
      (m) =>
        m === label ||
        m.includes(label) ||
        label.includes(m) ||
        (m === "Reset zoom to 100%" && label.startsWith("Reset zoom")),
    );
    if (!match) problems.push(`folded ${label} not in ⋯`);
  }
  return problems;
}

async function assertSurfaceGeometry(
  page: Page,
  width: number,
  opts: GeometryOptions,
  baselineHeight?: number,
): Promise<number> {
  await page.setViewportSize({ width, height: 800 });
  await waitForPlan(page);
  const result = await measureHeader(page, opts);
  expect(result.violations, `width ${width}`).toEqual([]);
  if (baselineHeight !== undefined) {
    expect(
      Math.abs(result.height - baselineHeight),
      `height at ${width}`,
    ).toBeLessThan(1);
  }
  expect(result.height).toBeGreaterThanOrEqual(47);
  expect(result.height).toBeLessThanOrEqual(49);
  const unreachable = await checkReachability(page);
  expect(unreachable, `reachability at ${width}`).toEqual([]);
  return result.height;
}

async function routeLongTitle(
  page: Page,
  url: string,
  title: string,
): Promise<void> {
  const file = path.join(HARNESS, url.replace(/^\//, ""));
  const html = fs
    .readFileSync(file, "utf8")
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);
  await page.route(`**${url}`, (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: html }),
  );
}

async function openPage(
  page: Page,
  url: string,
  init?: () => void,
): Promise<void> {
  if (init) await page.addInitScript(init);
  await page.goto(url);
}

async function sendPdf(page: Page): Promise<void> {
  const bytes = Array.from(buildTestPdf({ pages: 3 }));
  await page.evaluate((byteArray) => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: "pdfPanelLoad",
          bytes: Uint8Array.from(byteArray),
          fileName:
            "Quarterly-Website-Redesign-Launch-Checklist-Final-Review.pdf",
          fragment: "",
          preRenderPages: 3,
        },
      }),
    );
  }, bytes);
  await page.waitForSelector(".page[data-page-number='1'] canvas", {
    timeout: 20_000,
  });
}

const LONG_DOCX = `${LONG_FILE}.docx`;
const LONG_PPTX = `${LONG_FILE}.pptx`;

test.describe("Panel overflow geometry matrix @geometry", () => {
  test("PDF viewer header across widths", async ({ page }) => {
    await openPage(page, "/pdf-panel.html", () => {
      (
        window as unknown as { FLOW_PDF_INIT: Record<string, unknown> }
      ).FLOW_PDF_INIT = {
        workerSrc: "pdfjs/pdf.worker.min.mjs",
        cMapUrl: "pdfjs/cmaps/",
        standardFontDataUrl: "pdfjs/standard_fonts/",
        wasmUrl: "pdfjs/wasm/",
        title: LONG_DOCX.replace(/\.docx$/, ".pdf"),
        theme: "light",
      };
    });
    await sendPdf(page);
    let height: number | undefined;
    for (const width of WIDTHS) {
      height = await assertSurfaceGeometry(
        page,
        width,
        { pageInput: true, expectOverflowTrigger: true },
        height,
      );
    }
  });

  test("DOCX viewer header across widths", async ({ page }) => {
    await openPage(page, "/office-panel.html", () => {
      (
        window as unknown as { FLOW_OFFICE_INIT: Record<string, unknown> }
      ).FLOW_OFFICE_INIT = {
        docxWasmUrl: "ooxml/docx_parser_bg.wasm",
        pptxWasmUrl: "ooxml/pptx_parser_bg.wasm",
        title: LONG_DOCX,
        theme: "light",
      };
    });
    await page.waitForFunction(() =>
      (
        window as unknown as { __posted?: Array<{ type: string }> }
      ).__posted?.some((m) => m.type === "officePanelReady"),
    );
    const bytes = Array.from(
      fs.readFileSync(
        path.join(__dirname, "..", "e2e", "fixtures", "report.docx"),
      ),
    );
    await page.evaluate(
      ({ data, fileName }) => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "officePanelLoad",
              bytes: Uint8Array.from(data),
              fileName,
              fileType: "docx",
            },
          }),
        );
      },
      { data: bytes, fileName: LONG_DOCX },
    );
    await expect(page.locator(".office-page-count")).toHaveText("/ 2", {
      timeout: 20_000,
    });
    let height: number | undefined;
    for (const width of WIDTHS) {
      height = await assertSurfaceGeometry(
        page,
        width,
        { pageInput: true, expectOverflowTrigger: true },
        height,
      );
    }
  });

  test("PPTX viewer header across widths keeps Present visible", async ({
    page,
  }) => {
    await openPage(page, "/office-panel.html", () => {
      (
        window as unknown as { FLOW_OFFICE_INIT: Record<string, unknown> }
      ).FLOW_OFFICE_INIT = {
        docxWasmUrl: "ooxml/docx_parser_bg.wasm",
        pptxWasmUrl: "ooxml/pptx_parser_bg.wasm",
        title: LONG_PPTX,
        theme: "light",
      };
    });
    await page.waitForFunction(() =>
      (
        window as unknown as { __posted?: Array<{ type: string }> }
      ).__posted?.some((m) => m.type === "officePanelReady"),
    );
    const bytes = Array.from(
      fs.readFileSync(
        path.join(__dirname, "..", "e2e", "fixtures", "deck.pptx"),
      ),
    );
    await page.evaluate(
      ({ data, fileName }) => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "officePanelLoad",
              bytes: Uint8Array.from(data),
              fileName,
              fileType: "pptx",
            },
          }),
        );
      },
      { data: bytes, fileName: LONG_PPTX },
    );
    await expect(page.locator(".office-page-count")).toHaveText("/ 3", {
      timeout: 20_000,
    });
    let height: number | undefined;
    for (const width of WIDTHS) {
      height = await assertSurfaceGeometry(
        page,
        width,
        {
          pageInput: true,
          expectOverflowTrigger: true,
          commitLabels: ["Present"],
        },
        height,
      );
    }
  });

  test("HTML outline panel header across widths", async ({ page }) => {
    await openPage(page, "/html-outline.html");
    await page.waitForFunction(() =>
      (
        window as unknown as { __posted?: Array<{ type: string }> }
      ).__posted?.some((m) => m.type === "htmlOutlineReady"),
    );
    const deck = fs.readFileSync(
      path.resolve(__dirname, "../fixtures/html-outline-deck.html"),
      "utf8",
    );
    const parsed = parseHtmlOutline(deck);
    await page.evaluate(
      ({ outline, previewHtml, fileName }) => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "htmlOutlineLoad",
              version: 1,
              fileName,
              outline,
              previewHtml,
              prefs: {
                editOnSlide: true,
                showEditableHints: true,
                showOutline: true,
              },
            },
          }),
        );
      },
      {
        outline: parsed.outline,
        previewHtml: buildPreviewDocument(deck, parsed, { nonce: "n" }),
        fileName: `${LONG_FILE}.html`,
      },
    );
    await expect(page.locator(".ho-count")).toContainText("fields", {
      timeout: 10_000,
    });
    let height: number | undefined;
    for (const width of WIDTHS) {
      height = await assertSurfaceGeometry(
        page,
        width,
        { expectOverflowTrigger: true, commitLabels: ["Save"] },
        height,
      );
    }
  });

  test("Graph header across widths", async ({ page }) => {
    const file = `file://${path.join(HARNESS, "graph-harness.html")}`;
    await page.goto(file);
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 1 link", {
      timeout: 15_000,
    });
    let height: number | undefined;
    for (const width of WIDTHS) {
      height = await assertSurfaceGeometry(
        page,
        width,
        { expectOverflowTrigger: true },
        height,
      );
    }
  });

  test("Diagram viewer header across widths", async ({ page }) => {
    await openPage(page, "/diagram-viewer.html", () => {
      (
        window as unknown as {
          FLOW_DIAGRAM_VIEWER_INIT: Record<string, unknown>;
        }
      ).FLOW_DIAGRAM_VIEWER_INIT = {
        title: "Quarterly Website Redesign Launch Checklist Final Review",
        fileName: "Quarterly-Website-Redesign-Launch-Checklist-Final-Review.md",
        theme: "light",
        kind: "d2",
        index: 1,
        source: "a -> b",
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#eef"/></svg>',
      };
    });
    await page.waitForSelector(".diagram-viewer-canvas svg");
    let height: number | undefined;
    for (const width of WIDTHS) {
      height = await assertSurfaceGeometry(
        page,
        width,
        { expectOverflowTrigger: true },
        height,
      );
    }
    await expect(
      page.getByRole("button", { name: "Fit to window" }),
    ).toBeVisible();
  });

  test("CLI diagram viewer header across widths", async ({ page }) => {
    await openPage(page, "/cli-diagram-panel.html", () => {
      (
        window as unknown as { FLOW_CLI_DIAGRAM_INIT: Record<string, unknown> }
      ).FLOW_CLI_DIAGRAM_INIT = {
        formatId: "d2",
        label: "Quarterly Website Redesign Launch Checklist Final Review",
        fileName: "Quarterly-Website-Redesign-Launch-Checklist-Final-Review.d2",
        text: "a -> b",
      };
    });
    const request = await page.waitForFunction(() => {
      const posted = (
        window as unknown as { __posted: Array<Record<string, unknown>> }
      ).__posted;
      return posted.find((m) => m.type === "cliDiagramRender");
    });
    const message = (await request.jsonValue()) as { requestId: string };
    await page.evaluate((requestId) => {
      window.postMessage(
        {
          type: "cliDiagramRendered",
          requestId,
          result: {
            ok: true,
            svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#eef"/></svg>',
          },
        },
        "*",
      );
    }, message.requestId);
    await page.waitForTimeout(100);
    let height: number | undefined;
    for (const width of WIDTHS) {
      height = await assertSurfaceGeometry(
        page,
        width,
        { expectOverflowTrigger: true },
        height,
      );
    }
  });

  for (const modeler of [
    {
      name: "BPMN",
      page: "/bpmn-panel.html",
      title: `BPMN process — ${LONG_FILE}.bpmn`,
      ready: "#bpmn-canvas .djs-element",
      timeout: 25_000,
    },
    {
      name: "DMN",
      page: "/dmn-panel.html",
      title: `DMN decision — ${LONG_FILE}.dmn`,
      ready: "#dmn-canvas .djs-element",
      timeout: 25_000,
    },
    {
      name: "Form",
      page: "/form-panel.html",
      title: `Form — ${LONG_FILE}.form`,
      ready: "#form-canvas .fjs-editor-container",
      timeout: 25_000,
    },
  ] as const) {
    test(`${modeler.name} modeler header across widths`, async ({ page }) => {
      await routeLongTitle(page, modeler.page, modeler.title);
      await openPage(page, modeler.page);
      await page.waitForSelector(modeler.ready, {
        timeout: modeler.timeout,
      });
      await page.waitForTimeout(200);
      let height: number | undefined;
      for (const width of WIDTHS) {
        height = await assertSurfaceGeometry(
          page,
          width,
          {
            expectOverflowTrigger: true,
            commitLabels: ["Apply to note"],
          },
          height,
        );
      }
    });
  }

  test("Excalidraw Flow header across widths", async ({ page }) => {
    await routeLongTitle(
      page,
      "/excalidraw.html",
      `Drawing — ${LONG_FILE}.excalidraw`,
    );
    await openPage(page, "/excalidraw.html", () => {
      (
        window as unknown as { FLOW_EXCALIDRAW_INIT: Record<string, unknown> }
      ).FLOW_EXCALIDRAW_INIT = {
        snapshot: "",
        requestId: "geometry",
        theme: "light",
      };
    });
    await page.waitForSelector(".drawing-panel-root", { timeout: 15_000 });
    await page.waitForTimeout(300);
    let height: number | undefined;
    for (const width of WIDTHS) {
      height = await assertSurfaceGeometry(
        page,
        width,
        { expectOverflowTrigger: true, commitLabels: ["Apply to note"] },
        height,
      );
    }
  });

  test("OFK file editor header across widths", async ({ page }) => {
    await openPage(page, "/ofk-file-editor.html");
    await page.waitForSelector(".ui-panel-shell-header");
    await page.waitForTimeout(100);
    let height: number | undefined;
    for (const width of WIDTHS) {
      height = await assertSurfaceGeometry(
        page,
        width,
        { expectOverflowTrigger: false },
        height,
      );
    }
  });

  test("XLSX spreadsheet Flow header across widths", async ({ page }) => {
    await openPage(page, "/spreadsheet.html", () => {
      (
        window as unknown as { FLOW_SHEET_INIT: Record<string, unknown> }
      ).FLOW_SHEET_INIT = {
        csv: "Name,Q1,Q2,Total\nSales,100,200,\nCosts,40,80,",
        meta: null,
        requestId: "geometry",
        standalone: false,
        title:
          "Quarterly Website Redesign Launch Checklist Final Review — Quarterly-Website-Redesign-Launch-Checklist-Final-Review.xlsx",
        theme: "light",
      };
    });
    await page.waitForSelector(".ui-panel-shell-header", { timeout: 20_000 });
    await page.waitForSelector("#ironcalc-root", { timeout: 20_000 });
    await page.waitForTimeout(150);
    let height: number | undefined;
    for (const width of WIDTHS) {
      height = await assertSurfaceGeometry(
        page,
        width,
        { expectOverflowTrigger: true, commitLabels: ["Apply to note"] },
        height,
      );
    }
  });

  test("compacted search inputs keep their surface widths", async ({
    page,
  }) => {
    await openPage(page, "/html-outline.html");
    await page.waitForFunction(() =>
      (
        window as unknown as { __posted?: Array<{ type: string }> }
      ).__posted?.some((m) => m.type === "htmlOutlineReady"),
    );
    const deck = fs.readFileSync(
      path.resolve(__dirname, "../fixtures/html-outline-deck.html"),
      "utf8",
    );
    const parsed = parseHtmlOutline(deck);
    await page.evaluate(
      ({ outline, previewHtml }) => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "htmlOutlineLoad",
              version: 1,
              fileName: "deck.html",
              outline,
              previewHtml,
              prefs: {
                editOnSlide: true,
                showEditableHints: true,
                showOutline: true,
              },
            },
          }),
        );
      },
      {
        outline: parsed.outline,
        previewHtml: buildPreviewDocument(deck, parsed, { nonce: "n" }),
      },
    );
    await expect(page.locator(".ho-count")).toContainText("fields", {
      timeout: 10_000,
    });
    await page.setViewportSize({ width: 280, height: 800 });
    await waitForPlan(page);
    const filter = await page.locator(".ho-filter").evaluate((el) => ({
      compact: Boolean(
        el
          .closest("[data-overflow-item]")
          ?.classList.contains("ui-overflow-compacted"),
      ),
      width: el.getBoundingClientRect().width,
    }));
    expect(filter.compact).toBe(true);
    expect(filter.width).toBeGreaterThanOrEqual(90);
    expect(filter.width).toBeLessThanOrEqual(110);

    await page.goto(`file://${path.join(HARNESS, "graph-harness.html")}`);
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 1 link", {
      timeout: 15_000,
    });
    await page.setViewportSize({ width: 280, height: 800 });
    await waitForPlan(page);
    const search = await page.locator(".graph-find-input").evaluate((el) => ({
      compact: Boolean(
        el
          .closest("[data-overflow-item]")
          ?.classList.contains("ui-overflow-compacted"),
      ),
      width: el.getBoundingClientRect().width,
    }));
    expect(search.compact).toBe(true);
    expect(search.width).toBeGreaterThanOrEqual(110);
    expect(search.width).toBeLessThanOrEqual(140);
  });

  test("300px threshold keeps no empty slots and no clipped trigger", async ({
    page,
  }) => {
    await openPage(page, "/pdf-panel.html", () => {
      (
        window as unknown as { FLOW_PDF_INIT: Record<string, unknown> }
      ).FLOW_PDF_INIT = {
        workerSrc: "pdfjs/pdf.worker.min.mjs",
        cMapUrl: "pdfjs/cmaps/",
        standardFontDataUrl: "pdfjs/standard_fonts/",
        wasmUrl: "pdfjs/wasm/",
        title: "Quarterly-Website-Redesign-Launch-Checklist-Final-Review.pdf",
        theme: "light",
      };
    });
    await sendPdf(page);
    await assertSurfaceGeometry(
      page,
      300,
      { pageInput: true, expectOverflowTrigger: true },
      undefined,
    );
  });

  test("essential text inputs stay visible and focusable at 240px", async ({
    page,
  }) => {
    // PDF page input
    await openPage(page, "/pdf-panel.html", () => {
      (
        window as unknown as { FLOW_PDF_INIT: Record<string, unknown> }
      ).FLOW_PDF_INIT = {
        workerSrc: "pdfjs/pdf.worker.min.mjs",
        cMapUrl: "pdfjs/cmaps/",
        standardFontDataUrl: "pdfjs/standard_fonts/",
        wasmUrl: "pdfjs/wasm/",
        title: "Quarterly-Website-Redesign-Launch-Checklist-Final-Review.pdf",
        theme: "light",
      };
    });
    await sendPdf(page);
    await assertSurfaceGeometry(
      page,
      240,
      { pageInput: true, expectOverflowTrigger: true },
      undefined,
    );
    const pdfPage = page.locator(".pdf-page-input");
    await pdfPage.focus();
    await expect(pdfPage).toBeFocused();

    // Office page input
    await openPage(page, "/office-panel.html", () => {
      (
        window as unknown as { FLOW_OFFICE_INIT: Record<string, unknown> }
      ).FLOW_OFFICE_INIT = {
        docxWasmUrl: "ooxml/docx_parser_bg.wasm",
        pptxWasmUrl: "ooxml/pptx_parser_bg.wasm",
        title: LONG_DOCX,
        theme: "light",
      };
    });
    await page.waitForFunction(() =>
      (
        window as unknown as { __posted?: Array<{ type: string }> }
      ).__posted?.some((m) => m.type === "officePanelReady"),
    );
    const docxBytes = Array.from(
      fs.readFileSync(
        path.join(__dirname, "..", "e2e", "fixtures", "report.docx"),
      ),
    );
    await page.evaluate(
      ({ data, fileName }) => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "officePanelLoad",
              bytes: Uint8Array.from(data),
              fileName,
              fileType: "docx",
            },
          }),
        );
      },
      { data: docxBytes, fileName: LONG_DOCX },
    );
    await expect(page.locator(".office-page-count")).toHaveText("/ 2", {
      timeout: 20_000,
    });
    await assertSurfaceGeometry(
      page,
      240,
      { pageInput: true, expectOverflowTrigger: true },
      undefined,
    );
    const officePage = page.locator(".office-page-input");
    await officePage.focus();
    await expect(officePage).toBeFocused();

    // Graph search
    await page.goto(`file://${path.join(HARNESS, "graph-harness.html")}`);
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 1 link", {
      timeout: 15_000,
    });
    await assertSurfaceGeometry(
      page,
      240,
      { expectOverflowTrigger: true },
      undefined,
    );
    const graphSearch = page.locator("#graphFindInput");
    await graphSearch.focus();
    await expect(graphSearch).toBeFocused();

    // HTML outline filter
    await openPage(page, "/html-outline.html");
    await page.waitForFunction(() =>
      (
        window as unknown as { __posted?: Array<{ type: string }> }
      ).__posted?.some((m) => m.type === "htmlOutlineReady"),
    );
    const deck = fs.readFileSync(
      path.resolve(__dirname, "../fixtures/html-outline-deck.html"),
      "utf8",
    );
    const parsed = parseHtmlOutline(deck);
    await page.evaluate(
      ({ outline, previewHtml }) => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "htmlOutlineLoad",
              version: 1,
              fileName: "deck.html",
              outline,
              previewHtml,
              prefs: {
                editOnSlide: true,
                showEditableHints: true,
                showOutline: true,
              },
            },
          }),
        );
      },
      {
        outline: parsed.outline,
        previewHtml: buildPreviewDocument(deck, parsed, { nonce: "n" }),
      },
    );
    await expect(page.locator(".ho-count")).toContainText("fields", {
      timeout: 10_000,
    });
    await assertSurfaceGeometry(
      page,
      240,
      { expectOverflowTrigger: true },
      undefined,
    );
    const filter = page.locator(".ho-filter");
    await filter.focus();
    await expect(filter).toBeFocused();
  });

  test("focus moves to ⋯ when the focused action folds and Escape returns it", async ({
    page,
  }) => {
    await openPage(page, "/html-outline.html");
    await page.waitForFunction(() =>
      (
        window as unknown as { __posted?: Array<{ type: string }> }
      ).__posted?.some((m) => m.type === "htmlOutlineReady"),
    );
    const deck = fs.readFileSync(
      path.resolve(__dirname, "../fixtures/html-outline-deck.html"),
      "utf8",
    );
    const parsed = parseHtmlOutline(deck);
    await page.evaluate(
      ({ outline, previewHtml }) => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "htmlOutlineLoad",
              version: 1,
              fileName: "deck.html",
              outline,
              previewHtml,
              prefs: {
                editOnSlide: true,
                showEditableHints: true,
                showOutline: true,
              },
            },
          }),
        );
      },
      {
        outline: parsed.outline,
        previewHtml: buildPreviewDocument(deck, parsed, { nonce: "n" }),
      },
    );
    await page.setViewportSize({ width: 1280, height: 800 });
    await waitForPlan(page);
    const visibleIds = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          "[data-overflow-item]:not([hidden])",
        ),
      )
        .filter((wrapper) => wrapper.querySelector("button:not(:disabled)"))
        .map((wrapper) => wrapper.dataset.overflowItem ?? "")
        .filter(Boolean),
    );
    await page.setViewportSize({ width: 320, height: 800 });
    await waitForPlan(page);
    const foldedId = await page.evaluate((ids) => {
      const hidden = ids.find((id) => {
        const wrapper = document.querySelector<HTMLElement>(
          `[data-overflow-item="${id}"]`,
        );
        return (
          wrapper?.hidden === true &&
          wrapper.querySelector("button:not(:disabled)")
        );
      });
      return hidden ?? null;
    }, visibleIds);
    expect(foldedId).not.toBeNull();
    await page.setViewportSize({ width: 1280, height: 800 });
    await waitForPlan(page);
    const target = page.locator(
      `[data-overflow-item="${foldedId}"] button:not(:disabled)`,
    );
    await expect(target).toBeVisible();
    await target.first().focus();
    await expect(target.first()).toBeFocused();
    await page.setViewportSize({ width: 320, height: 800 });
    await waitForPlan(page);
    const trigger = page.locator(".ui-panel-shell-overflow .ui-menu-trigger");
    await expect(trigger).toBeVisible();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();
  });
});

// A small smoke subset keeps the gate quick; the full matrix runs with
// `npx playwright test --grep @geometry`.
test.describe("Panel overflow smoke subset @smoke @geometry-smoke", () => {
  test("PDF header fits at 480px", async ({ page }) => {
    await openPage(page, "/pdf-panel.html", () => {
      (
        window as unknown as { FLOW_PDF_INIT: Record<string, unknown> }
      ).FLOW_PDF_INIT = {
        workerSrc: "pdfjs/pdf.worker.min.mjs",
        cMapUrl: "pdfjs/cmaps/",
        standardFontDataUrl: "pdfjs/standard_fonts/",
        wasmUrl: "pdfjs/wasm/",
        title: "Quarterly-Website-Redesign-Launch-Checklist-Final-Review.pdf",
        theme: "light",
      };
    });
    await sendPdf(page);
    await assertSurfaceGeometry(
      page,
      480,
      { pageInput: true, expectOverflowTrigger: true },
      undefined,
    );
  });
});

const SCREENSHOT_DIR = path.resolve(
  "specs/249-toolbar-overflow/evidence/screenshots",
);
const SCREENSHOT_WIDTHS = [320, 480, 720, 1280] as const;

test.describe("Panel overflow evidence screenshots @screenshots", () => {
  test("PDF, DOCX, PPTX and XLSX long-path headers at 320/480/720/1280", async ({
    page,
  }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

    // PDF
    await openPage(page, "/pdf-panel.html", () => {
      (
        window as unknown as { FLOW_PDF_INIT: Record<string, unknown> }
      ).FLOW_PDF_INIT = {
        workerSrc: "pdfjs/pdf.worker.min.mjs",
        cMapUrl: "pdfjs/cmaps/",
        standardFontDataUrl: "pdfjs/standard_fonts/",
        wasmUrl: "pdfjs/wasm/",
        title: "Quarterly-Website-Redesign-Launch-Checklist-Final-Review.pdf",
        theme: "light",
      };
    });
    await sendPdf(page);
    for (const width of SCREENSHOT_WIDTHS) {
      await assertSurfaceGeometry(
        page,
        width,
        { pageInput: true, expectOverflowTrigger: true },
        undefined,
      );
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `pdf-${width}.png`),
        animations: "disabled",
      });
    }

    // DOCX
    await openPage(page, "/office-panel.html", () => {
      (
        window as unknown as { FLOW_OFFICE_INIT: Record<string, unknown> }
      ).FLOW_OFFICE_INIT = {
        docxWasmUrl: "ooxml/docx_parser_bg.wasm",
        pptxWasmUrl: "ooxml/pptx_parser_bg.wasm",
        title: LONG_DOCX,
        theme: "light",
      };
    });
    await page.waitForFunction(() =>
      (
        window as unknown as { __posted?: Array<{ type: string }> }
      ).__posted?.some((m) => m.type === "officePanelReady"),
    );
    const docxBytes = Array.from(
      fs.readFileSync(
        path.join(__dirname, "..", "e2e", "fixtures", "report.docx"),
      ),
    );
    await page.evaluate(
      ({ data, fileName }) => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "officePanelLoad",
              bytes: Uint8Array.from(data),
              fileName,
              fileType: "docx",
            },
          }),
        );
      },
      { data: docxBytes, fileName: LONG_DOCX },
    );
    await expect(page.locator(".office-page-count")).toHaveText("/ 2", {
      timeout: 20_000,
    });
    for (const width of SCREENSHOT_WIDTHS) {
      await assertSurfaceGeometry(
        page,
        width,
        { pageInput: true, expectOverflowTrigger: true },
        undefined,
      );
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `docx-${width}.png`),
        animations: "disabled",
      });
    }

    // PPTX
    await openPage(page, "/office-panel.html", () => {
      (
        window as unknown as { FLOW_OFFICE_INIT: Record<string, unknown> }
      ).FLOW_OFFICE_INIT = {
        docxWasmUrl: "ooxml/docx_parser_bg.wasm",
        pptxWasmUrl: "ooxml/pptx_parser_bg.wasm",
        title: LONG_PPTX,
        theme: "light",
      };
    });
    await page.waitForFunction(() =>
      (
        window as unknown as { __posted?: Array<{ type: string }> }
      ).__posted?.some((m) => m.type === "officePanelReady"),
    );
    const pptxBytes = Array.from(
      fs.readFileSync(
        path.join(__dirname, "..", "e2e", "fixtures", "deck.pptx"),
      ),
    );
    await page.evaluate(
      ({ data, fileName }) => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "officePanelLoad",
              bytes: Uint8Array.from(data),
              fileName,
              fileType: "pptx",
            },
          }),
        );
      },
      { data: pptxBytes, fileName: LONG_PPTX },
    );
    await expect(page.locator(".office-page-count")).toHaveText("/ 3", {
      timeout: 20_000,
    });
    for (const width of SCREENSHOT_WIDTHS) {
      await assertSurfaceGeometry(
        page,
        width,
        {
          pageInput: true,
          expectOverflowTrigger: true,
          commitLabels: ["Present"],
        },
        undefined,
      );
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `pptx-${width}.png`),
        animations: "disabled",
      });
    }

    // XLSX Flow header (vendor IronCalc toolbar inside the canvas)
    await openPage(page, "/spreadsheet.html", () => {
      (
        window as unknown as { FLOW_SHEET_INIT: Record<string, unknown> }
      ).FLOW_SHEET_INIT = {
        csv: "Name,Q1,Q2,Total\nSales,100,200,\nCosts,40,80,",
        meta: null,
        requestId: "screenshots",
        standalone: false,
        title:
          "Quarterly Website Redesign Launch Checklist Final Review — Quarterly-Website-Redesign-Launch-Checklist-Final-Review.xlsx",
        theme: "light",
      };
    });
    await page.waitForSelector("#ironcalc-root button", { timeout: 20_000 });
    for (const width of SCREENSHOT_WIDTHS) {
      await assertSurfaceGeometry(
        page,
        width,
        {
          expectOverflowTrigger: true,
          commitLabels: ["Apply to note"],
        },
        undefined,
      );
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `xlsx-${width}.png`),
        animations: "disabled",
      });
    }
  });
});
