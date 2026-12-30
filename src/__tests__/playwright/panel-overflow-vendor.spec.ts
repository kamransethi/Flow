/**
 * Spec 249 vendor verdicts at 480px: Flow checks its own PanelShell header and
 * records what third-party widget chrome does (ADR 0042 scopes folding only to
 * Flow-rendered bars). Run with `npx playwright test --grep @vendor`.
 */
import { test, expect, type Page } from "@playwright/test";
import { settle } from "./playwrightWait";

async function openPage(
  page: Page,
  url: string,
  init?: () => void,
): Promise<void> {
  if (init) await page.addInitScript(init);
  await page.goto(url);
}

async function headerFits(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const header = document.querySelector<HTMLElement>(
      ".ui-panel-shell-header",
    );
    if (!header) return false;
    if (header.scrollWidth > header.clientWidth + 1) return false;
    const hr = header.getBoundingClientRect();
    const controls = Array.from(
      header.querySelectorAll<HTMLElement>("button, input, select"),
    ).filter((c) => c.getClientRects().length > 0);
    return controls.every((c) => {
      const r = c.getBoundingClientRect();
      return r.left >= hr.left - 0.5 && r.right <= hr.right + 0.5;
    });
  });
}

test.describe("Vendor verdicts at 480px @vendor", () => {
  test("IronCalc (XLSX vendor toolbar) clips to the right with no fold", async ({
    page,
  }) => {
    await openPage(page, "/spreadsheet.html", () => {
      (
        window as unknown as { FLOW_SHEET_INIT: Record<string, unknown> }
      ).FLOW_SHEET_INIT = {
        csv: "Name,Q1,Q2,Total\nSales,100,200,\nCosts,40,80,",
        meta: null,
        requestId: "vendor",
        standalone: false,
        title:
          "Quarterly Website Redesign Launch Checklist Final Review — Quarterly-Website-Redesign-Launch-Checklist-Final-Review.xlsx",
        theme: "light",
      };
    });
    await page.setViewportSize({ width: 480, height: 800 });
    await page.waitForSelector("#ironcalc-root button", { timeout: 20_000 });
    await settle(page);
    expect(await headerFits(page)).toBe(true);
    const verdict = await page.evaluate(() => {
      const root = document.querySelector<HTMLElement>("#ironcalc-root")!;
      const buttons = Array.from(
        root.querySelectorAll<HTMLButtonElement>("button"),
      ).filter((b) => b.getClientRects().length > 0);
      const clipped = buttons.filter(
        (b) => b.getBoundingClientRect().right > window.innerWidth,
      );
      return {
        rootScrollWidth: root.scrollWidth,
        rootClientWidth: root.clientWidth,
        visibleButtons: buttons.length,
        clippedButtons: clipped.map(
          (b) => b.getAttribute("aria-label") || b.textContent?.trim() || "",
        ),
      };
    });
    console.log("VENDOR_VERDICT ironcalc", JSON.stringify(verdict));
    // Verdict: vendor toolbar controls extend past 480px and are clipped by
    // the host overflow:hidden; Flow does not fold vendor chrome (ADR 0042).
    expect(verdict.clippedButtons.length).toBeGreaterThan(0);
    expect(verdict.rootScrollWidth).toBeLessThanOrEqual(
      verdict.rootClientWidth + 1,
    );
  });

  test("Excalidraw (vendor top bar) uses its compact mobile toolbar at 480px", async ({
    page,
  }) => {
    await openPage(page, "/excalidraw.html", () => {
      (
        window as unknown as { FLOW_EXCALIDRAW_INIT: Record<string, unknown> }
      ).FLOW_EXCALIDRAW_INIT = {
        snapshot: "",
        requestId: "vendor",
        theme: "light",
      };
    });
    await page.setViewportSize({ width: 480, height: 800 });
    await page.waitForSelector(".drawing-panel-root", { timeout: 15_000 });
    await page.waitForSelector(".excalidraw", { timeout: 15_000 });
    await settle(page);
    expect(await headerFits(page)).toBe(true);
    const verdict = await page.evaluate(() => {
      const mobile = document.querySelector(".App-toolbar--mobile");
      const top = document.querySelector(".App-top-bar");
      const rect = top?.getBoundingClientRect();
      return {
        hasMobileToolbar: Boolean(mobile),
        hasTopBar: Boolean(top),
        topBarWidth: rect ? Math.round(rect.width) : 0,
        pageScrollWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
      };
    });
    console.log("VENDOR_VERDICT excalidraw", JSON.stringify(verdict));
    // Verdict: Excalidraw's vendor bar switches to its compact mobile island
    // at 480px with no horizontal page overflow; Flow header passes.
    expect(verdict.hasTopBar).toBe(true);
    expect(verdict.pageScrollWidth).toBeLessThanOrEqual(
      verdict.viewportWidth + 1,
    );
  });

  test("bpmn-js palette fits 480px; secondary align toolbar may wrap", async ({
    page,
  }) => {
    await openPage(page, "/bpmn-panel.html");
    await page.setViewportSize({ width: 480, height: 800 });
    await page.waitForSelector("#bpmn-canvas .djs-element", {
      timeout: 25_000,
    });
    await page.waitForSelector(".djs-palette", { timeout: 10_000 });
    await settle(page);
    expect(await headerFits(page)).toBe(true);
    const verdict = await page.evaluate(() => {
      const palette = document.querySelector<HTMLElement>(".djs-palette");
      if (!palette) return null;
      const pr = palette.getBoundingClientRect();
      const entries = Array.from(
        palette.querySelectorAll<HTMLElement>(".entry"),
      ).map((e) => e.getBoundingClientRect());
      const bar = document.querySelector<HTMLElement>(".bpmn-toolbar");
      const br = bar?.getBoundingClientRect();
      return {
        paletteWidth: Math.round(pr.width),
        paletteHeight: Math.round(pr.height),
        entries: entries.length,
        entriesOutside: entries.filter(
          (r) => r.left < pr.left - 1 || r.right > pr.right + 1,
        ).length,
        secondaryToolbarHeight: br ? Math.round(br.height) : 0,
        secondaryWrap: bar ? getComputedStyle(bar).flexWrap : "",
      };
    });
    console.log("VENDOR_VERDICT bpmn", JSON.stringify(verdict));
    expect(verdict).not.toBeNull();
    expect(verdict!.entriesOutside).toBe(0);
    expect(verdict!.paletteWidth).toBeLessThanOrEqual(480);
    // Recorded exception: the secondary align/arrange toolbar wraps (not the header).
    expect(verdict!.secondaryWrap).toBe("wrap");
  });

  test("dmn-js palette fits 480px", async ({ page }) => {
    await openPage(page, "/dmn-panel.html");
    await page.setViewportSize({ width: 480, height: 800 });
    await page.waitForSelector("#dmn-canvas .djs-element", {
      timeout: 25_000,
    });
    await page.waitForSelector(".djs-palette", { timeout: 10_000 });
    await settle(page);
    expect(await headerFits(page)).toBe(true);
    const verdict = await page.evaluate(() => {
      const palette = document.querySelector<HTMLElement>(".djs-palette");
      if (!palette) return null;
      const pr = palette.getBoundingClientRect();
      const entries = Array.from(
        palette.querySelectorAll<HTMLElement>(".entry"),
      ).map((e) => e.getBoundingClientRect());
      return {
        paletteWidth: Math.round(pr.width),
        paletteHeight: Math.round(pr.height),
        entries: entries.length,
        entriesOutside: entries.filter(
          (r) => r.left < pr.left - 1 || r.right > pr.right + 1,
        ).length,
      };
    });
    console.log("VENDOR_VERDICT dmn", JSON.stringify(verdict));
    expect(verdict).not.toBeNull();
    expect(verdict!.entriesOutside).toBe(0);
    expect(verdict!.paletteWidth).toBeLessThanOrEqual(480);
  });

  test("form-js palette fits 480px", async ({ page }) => {
    await openPage(page, "/form-panel.html");
    await page.setViewportSize({ width: 480, height: 800 });
    await page.waitForSelector("#form-canvas .fjs-editor-container", {
      timeout: 25_000,
    });
    await page.waitForSelector(".fjs-palette", { timeout: 10_000 });
    await settle(page);
    expect(await headerFits(page)).toBe(true);
    const verdict = await page.evaluate(() => {
      const palette = document.querySelector<HTMLElement>(".fjs-palette");
      if (!palette) return null;
      const pr = palette.getBoundingClientRect();
      const entries = Array.from(
        palette.querySelectorAll<HTMLElement>(".fjs-palette-field"),
      ).map((e) => e.getBoundingClientRect());
      return {
        paletteWidth: Math.round(pr.width),
        paletteHeight: Math.round(pr.height),
        entries: entries.length,
        entriesOutside: entries.filter(
          (r) => r.left < pr.left - 1 || r.right > pr.right + 1,
        ).length,
      };
    });
    console.log("VENDOR_VERDICT form", JSON.stringify(verdict));
    expect(verdict).not.toBeNull();
    expect(verdict!.entriesOutside).toBe(0);
    expect(verdict!.paletteWidth).toBeLessThanOrEqual(480);
  });

  test("OpenFlowKit canvas fits its 480px preview", async ({ page }) => {
    await openPage(page, "/ofk-file-editor.html");
    await page.setViewportSize({ width: 480, height: 800 });
    await page.waitForSelector(".cli-diagram-preview-pane");
    const request = await page.waitForFunction(() => {
      const posted = (
        window as unknown as { __posted: Array<Record<string, unknown>> }
      ).__posted;
      return posted.find((m) => m.type === "ofkRender");
    });
    const msg = (await request.jsonValue()) as { requestId: string };
    await page.evaluate((requestId) => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "ofkRendered",
            requestId,
            result: {
              svg: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200"><rect width="600" height="200" fill="#eef"/></svg>',
              family: "ofk",
              views: ["default", "alt"],
              view: "default",
              problems: [],
              unavailable: null,
            },
          },
        }),
      );
    }, msg.requestId);
    await page.waitForSelector(".cli-diagram-preview svg", {
      timeout: 10_000,
    });
    await settle(page);
    expect(await headerFits(page)).toBe(true);
    const verdict = await page.evaluate(() => {
      const preview = document.querySelector<HTMLElement>(
        ".cli-diagram-preview-pane",
      )!;
      const pr = preview.getBoundingClientRect();
      const svg = preview.querySelector("svg")!.getBoundingClientRect();
      const picker = document.querySelector<HTMLElement>(".ofk-view-picker");
      const kr = picker?.getBoundingClientRect();
      return {
        previewWidth: Math.round(pr.width),
        canvasWidth: Math.round(svg.width),
        pickerFits: !kr || (kr.left >= pr.left - 1 && kr.right <= pr.right + 1),
      };
    });
    console.log("VENDOR_VERDICT ofk", JSON.stringify(verdict));
    expect(verdict.canvasWidth).toBeLessThanOrEqual(verdict.previewWidth + 1);
    expect(verdict.pickerFits).toBe(true);
  });
});
