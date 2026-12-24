/**
 * Office viewer panel — Playwright tests (spec 180).
 *
 * Drives the real `src/webview/office-panel/index.ts` bundle with the real
 * `@silurus/ooxml` WASM parsers against small DOCX/PPTX fixtures, the way the
 * extension host feeds it: `officePanelLoad` with raw bytes.
 *
 * Not covered here (needs real VS Code): the production CSP and default-editor
 * registration — that is the e2e spec's job.
 */

import { test, expect, Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const PAGE_URL = "/office-panel.html";
const FIXTURES = path.join(__dirname, "..", "e2e", "fixtures");

function fixtureBytes(name: string): number[] {
  return Array.from(fs.readFileSync(path.join(FIXTURES, name)));
}

async function open(page: Page) {
  await page.goto(PAGE_URL);
  await page.waitForFunction(() =>
    (window as any).__posted?.some((m: any) => m.type === "officePanelReady"),
  );
}

async function sendHostMessage(page: Page, msg: Record<string, unknown>) {
  await page.evaluate((m) => {
    const data: Record<string, unknown> = { ...m };
    if (Array.isArray(data.bytes)) {
      data.bytes = Uint8Array.from(data.bytes as number[]);
    }
    window.dispatchEvent(new MessageEvent("message", { data }));
  }, msg);
}

async function loadDocx(page: Page): Promise<void> {
  await sendHostMessage(page, {
    type: "officePanelLoad",
    bytes: fixtureBytes("report.docx"),
    fileName: "report.docx",
    fileType: "docx",
  });
}

async function loadPptx(page: Page): Promise<void> {
  await sendHostMessage(page, {
    type: "officePanelLoad",
    bytes: fixtureBytes("deck.pptx"),
    fileName: "deck.pptx",
    fileType: "pptx",
  });
}

test.describe("Office panel @smoke", () => {
  test("announces readiness to the host", async ({ page }) => {
    await open(page);
    const posted = await page.evaluate(() => (window as any).__posted);
    expect(posted).toContainEqual({ type: "officePanelReady" });
  });

  test("uses the shared PanelShell header slots", async ({ page }) => {
    await open(page);
    await loadDocx(page);
    await expect(page.locator(".office-page-count")).toHaveText("/ 2", {
      timeout: 20_000,
    });
    await expect(page.locator(".office-titlebar")).toHaveCount(0);
    await expect(page.locator(".office-ribbon")).toHaveCount(0);
    const slots = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          ".ui-panel-shell-header [data-slot]",
        ),
      )
        .filter((el) => !el.hidden)
        .map((el) => el.dataset.slot),
    );
    expect(slots).toEqual(["title", "primary", "zoom", "fit", "export"]);
    await expect(
      page.locator('[data-slot="primary"]').getByRole("button", {
        name: "Next page",
      }),
    ).toBeVisible();
    await expect(
      page.locator('[data-slot="primary"]').getByRole("button", {
        name: "Find in document",
      }),
    ).toBeVisible();
    await expect(
      page.locator('[data-slot="zoom"]').getByRole("button", {
        name: "Zoom in",
      }),
    ).toBeVisible();
    await expect(
      page.locator('[data-slot="fit"]').getByRole("button", {
        name: "Fit to width",
      }),
    ).toBeVisible();
  });

  test("renders docx pages and selectable text", async ({ page }) => {
    await open(page);
    await loadDocx(page);
    await expect(page.locator(".office-page-count")).toHaveText("/ 2", {
      timeout: 20_000,
    });
    await expect(page.locator(".office-viewer-host")).toContainText(
      "Page 1 alpha",
    );
    await expect(
      page.locator(".office-viewer-host canvas").first(),
    ).toBeVisible();
    // Text lives in a DOM layer over the canvas, so native selection sees it.
    const selected = await page.evaluate(() => {
      const host = document.querySelector(".office-viewer-host");
      if (!host) return "";
      const range = document.createRange();
      range.selectNodeContents(host);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      return sel?.toString() ?? "";
    });
    expect(selected).toContain("Page 1 alpha");
  });

  test("navigates pages with the toolbar indicator", async ({ page }) => {
    await open(page);
    await loadDocx(page);
    const input = page.locator(".office-page-input");
    await expect(page.locator(".office-page-count")).toHaveText("/ 2", {
      timeout: 20_000,
    });
    await expect(input).toHaveValue("1");
    await page.getByRole("button", { name: "Next page" }).click();
    await expect(input).toHaveValue("2");
    await page.getByRole("button", { name: "Previous page" }).click();
    await expect(input).toHaveValue("1");
  });

  test("zooms with the toolbar controls and presets", async ({ page }) => {
    await open(page);
    await loadDocx(page);
    await expect(page.locator(".office-page-count")).toHaveText("/ 2", {
      timeout: 20_000,
    });
    await expect(
      page.locator('[data-slot="zoom"]').getByRole("button", {
        name: "Zoom out",
      }),
    ).toBeVisible();
    await expect(
      page.locator('[data-slot="zoom"]').getByRole("button", {
        name: "Zoom in",
      }),
    ).toBeVisible();
    const readout = page.locator(".office-zoom-readout .ui-button-label");
    await expect(readout).not.toHaveText("", { timeout: 20_000 });
    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect(readout).not.toHaveText("100%");
    await page.locator(".office-zoom-readout").click();
    await page.getByRole("menuitemradio", { name: "100%" }).click();
    await expect(readout).toHaveText("100%");
  });

  test("finds text, steps through matches and closes on Escape", async ({
    page,
  }) => {
    await open(page);
    await loadDocx(page);
    await expect(page.locator(".office-page-count")).toHaveText("/ 2", {
      timeout: 20_000,
    });
    const popup = page.locator(".office-find-popup");
    const toggle = page.getByRole("button", { name: "Find in document" });
    await expect(popup).toBeHidden();
    await page.keyboard.press("Control+f");
    await expect(popup).toBeVisible();
    const input = page.getByRole("searchbox", { name: "Find in document" });
    await expect(input).toBeFocused();
    await input.fill("Page");
    await expect(page.locator(".office-find-result")).toHaveText("1 of 2", {
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Next match" }).click();
    await expect(page.locator(".office-find-result")).toHaveText("2 of 2");
    await page.getByRole("button", { name: "Previous match" }).click();
    await expect(page.locator(".office-find-result")).toHaveText("1 of 2");
    await page.keyboard.press("Escape");
    await expect(popup).toBeHidden();
    await expect(toggle).toBeFocused();
  });

  test("renders pptx slides and navigates them", async ({ page }) => {
    await open(page);
    await loadPptx(page);
    await expect(page.locator(".office-page-count")).toHaveText("/ 3", {
      timeout: 20_000,
    });
    const host = page.locator(".office-viewer-host");
    await expect(host).toContainText("Slide 1 alpha", { timeout: 20_000 });
    await expect(page.locator(".office-page-input")).toHaveAttribute(
      "aria-label",
      "Slide number",
    );
    await page.getByRole("button", { name: "Next slide" }).click();
    await expect(page.locator(".office-page-input")).toHaveValue("2");
    await expect(host).toContainText("Slide 2 beta", { timeout: 20_000 });
    await page.locator(".office-page-input").fill("3");
    await page.locator(".office-page-input").dispatchEvent("change");
    await expect(page.locator(".office-page-input")).toHaveValue("3");
    await expect(host).toContainText("Slide 3 gamma", { timeout: 20_000 });
  });

  test("renders the shared PanelShell chrome and statusbar for docx", async ({
    page,
  }) => {
    await open(page);
    await loadDocx(page);
    await expect(page.locator(".office-page-count")).toHaveText("/ 2", {
      timeout: 20_000,
    });
    const shell = page.locator(".office-shell");
    await expect(shell.locator(".ui-panel-shell-name")).toHaveText("Report");
    await expect(shell.locator(".ui-panel-shell-file")).toHaveText(
      "report.docx",
    );
    await expect(shell.locator(".office-title-tag")).toHaveCount(0);
    await expect(shell.locator(".office-cmd-search")).toHaveCount(0);
    await expect(shell.locator(".office-info-btn")).toHaveCount(0);
    await expect(shell.locator(".office-titlebar")).toHaveCount(0);
    await expect(shell.locator(".office-ribbon")).toHaveCount(0);
    await expect(shell.locator(".office-present-btn")).toBeHidden();
    await expect(shell.locator(".office-readonly-btn")).toHaveCount(0);
    const docStatus = shell.locator(".flow-statusbar");
    await expect(docStatus).toContainText("Page 1 of 2");
    await expect(docStatus).not.toContainText("Read-only");
    await expect(docStatus).not.toContainText("Document unchanged");
    await expect(docStatus).not.toContainText("Offline viewer");
    await expect(docStatus).not.toContainText("Continuous scroll");
    await expect(shell.locator(".flow-status-theme")).toContainText("Flow");
    await expect(shell.locator(".flow-status-mode-toggle")).toHaveAttribute(
      "aria-label",
      "Switch to Evening mode",
    );
  });

  test("renders the deck chrome and Present button for pptx", async ({
    page,
  }) => {
    await open(page);
    await loadPptx(page);
    await expect(page.locator(".office-page-count")).toHaveText("/ 3", {
      timeout: 20_000,
    });
    const shell = page.locator(".office-shell");
    await expect(shell.locator(".ui-panel-shell-name")).toHaveText("Deck");
    await expect(shell.locator(".ui-panel-shell-file")).toHaveText("deck.pptx");
    await expect(shell.locator(".office-titlebar")).toHaveCount(0);
    await expect(shell.locator(".office-ribbon")).toHaveCount(0);
    await expect(
      page.locator('[data-slot="primary"]').getByRole("button", {
        name: "Next slide",
      }),
    ).toBeVisible();
    await expect(
      page.locator('[data-slot="fit"]').getByRole("button", {
        name: "Fit slides to width",
      }),
    ).toBeVisible();
    const present = page
      .locator('[data-slot="export"]')
      .getByRole("button", { name: "Present", exact: true });
    await expect(present).toBeVisible();
    await expect(present).toBeEnabled();
    await expect(present.locator("svg.phosphor-icon")).toHaveCount(1);
    await expect(shell.locator(".office-readonly-btn")).toHaveCount(0);
    const deckStatus = shell.locator(".flow-statusbar");
    await expect(deckStatus).toContainText("Slide 1 of 3");
    await expect(deckStatus).not.toContainText("16:9");
    await expect(deckStatus).not.toContainText("Continuous scroll");
    await expect(deckStatus).not.toContainText("Read-only");
  });

  test("opens the fullscreen Flow presentation stage and navigates with keys", async ({
    page,
  }) => {
    await open(page);
    await loadPptx(page);
    await expect(page.locator(".office-page-count")).toHaveText("/ 3", {
      timeout: 20_000,
    });
    await page.getByRole("button", { name: "Present", exact: true }).click();
    const stage = page.locator(".office-present");
    await expect(stage).toBeVisible();
    await expect(stage.locator(".office-present-chip")).toContainText(
      "Presenting",
    );
    await expect(stage.locator(".office-present-file")).toHaveText("deck.pptx");
    await expect(stage.locator(".office-present-hints")).not.toContainText(
      "Exit",
    );
    await expect(stage.locator(".office-present-progress")).toHaveAttribute(
      "aria-label",
      "Slide 1 of 3",
    );
    await expect(stage.locator("canvas.office-present-canvas")).toBeVisible();
    await expect
      .poll(() => stage.getAttribute("data-fullscreen"))
      .not.toBe("requested");
    await expect(stage.locator(".office-present-counter")).toHaveText("1 / 3");
    await page.keyboard.press("ArrowRight");
    await expect(stage.locator(".office-present-counter")).toHaveText("2 / 3");
    await page.keyboard.press("End");
    await expect(stage.locator(".office-present-counter")).toHaveText("3 / 3");
    await page.keyboard.press("Home");
    await expect(stage.locator(".office-present-counter")).toHaveText("1 / 3");
    await page.keyboard.press("Escape");
    await expect(stage).toHaveCount(0);
    await expect(page.locator(".office-viewer-host")).toBeVisible();
  });

  test("the ribbon Find toggle opens and closes the find popup", async ({
    page,
  }) => {
    await open(page);
    await loadDocx(page);
    await expect(page.locator(".office-page-count")).toHaveText("/ 2", {
      timeout: 20_000,
    });
    await page.getByRole("button", { name: "Find in document" }).click();
    await expect(page.locator(".office-find-popup")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".office-find-popup")).toBeHidden();
  });

  test("captures acceptance screenshots when requested", async ({ page }) => {
    test.skip(
      process.env.FLOW_ACCEPTANCE_CAPTURE !== "1",
      "set FLOW_ACCEPTANCE_CAPTURE=1 to refresh harness screenshots",
    );
    await page.setViewportSize({ width: 1280, height: 720 });
    await open(page);
    await loadDocx(page);
    await expect(page.locator(".office-page-count")).toHaveText("/ 2", {
      timeout: 20_000,
    });
    await page.waitForTimeout(250);
    await page.screenshot({
      path: path.resolve(
        "specs/181-visual-uplift/acceptance/visual-uplift/word-viewer.png",
      ),
    });
    await loadPptx(page);
    await expect(page.locator(".office-page-count")).toHaveText("/ 3", {
      timeout: 20_000,
    });
    await page.waitForTimeout(250);
    await page.screenshot({
      path: path.resolve(
        "specs/181-visual-uplift/acceptance/visual-uplift/ppt-viewer.png",
      ),
    });
    await page.getByRole("button", { name: "Present", exact: true }).click();
    await expect(page.locator(".office-present")).toBeVisible();
    await expect
      .poll(() =>
        page.locator(".office-present").getAttribute("data-fullscreen"),
      )
      .not.toBe("requested");
    await expect(page.locator(".office-present-counter")).toHaveText("1 / 3");
    await page.screenshot({
      path: path.resolve(
        "specs/181-visual-uplift/acceptance/visual-uplift/ppt-present.png",
      ),
    });
  });

  test("shows an error pane for malformed bytes", async ({ page }) => {
    await open(page);
    await sendHostMessage(page, {
      type: "officePanelLoad",
      bytes: [1, 2, 3, 4],
      fileName: "broken.docx",
      fileType: "docx",
    });
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("This document could not be displayed", {
      timeout: 15_000,
    });
    await expect(alert).toContainText("not a valid Office Open XML document");
    await expect(alert.getByRole("button", { name: "Retry" })).toBeVisible();
  });

  test("makes no request outside the harness origin", async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? "http://localhost:4321").origin;
    const external: string[] = [];
    page.on("request", (request) => {
      const url = request.url();
      if (/^(blob:|data:)/.test(url)) return;
      if (new URL(url).origin !== origin) external.push(url);
    });
    await open(page);
    await loadDocx(page);
    await expect(page.locator(".office-page-count")).toHaveText("/ 2", {
      timeout: 20_000,
    });
    expect(external).toEqual([]);
  });
});
