/**
 * PDF viewer panel — Playwright tests.
 *
 * Drives the real `src/webview/pdf-panel/index.ts` bundle with real pdf.js
 * (worker included) against a generated PDF, the way the extension host
 * feeds it: `pdfPanelLoad` with raw bytes, then `pdfPanelGoto`.
 *
 * Not covered here (needs real VS Code): the blob-wrapped cross-origin worker
 * under the production CSP, and the default-editor registration. Those are
 * the e2e spec's job.
 */

import { test, expect, Page } from "@playwright/test";
import { buildTestPdf } from "../helpers/buildTestPdf";

const PAGE_URL = "/pdf-panel.html";

async function open(page: Page) {
  await page.goto(PAGE_URL);
  await page.waitForFunction(() =>
    (window as any).__posted?.some((m: any) => m.type === "pdfPanelReady"),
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

async function loadPdf(
  page: Page,
  opts: {
    fragment?: string;
    pages?: number;
    linkUri?: string;
    preRenderPages?: number;
  } = {},
) {
  const bytes = Array.from(
    buildTestPdf({ pages: opts.pages ?? 5, linkUri: opts.linkUri }),
  );
  await sendHostMessage(page, {
    type: "pdfPanelLoad",
    bytes,
    fileName: "harness.pdf",
    fragment: opts.fragment ?? "",
    preRenderPages: opts.preRenderPages ?? 3,
  });
  await page.waitForSelector(".page[data-page-number='1'] canvas", {
    timeout: 20_000,
  });
}

const currentPage = (page: Page) =>
  page.locator(".pdf-page-input").inputValue();

test.describe("PDF panel @smoke", () => {
  test("announces readiness to the host", async ({ page }) => {
    await open(page);
    const posted = await page.evaluate(() => (window as any).__posted);
    expect(posted).toContainEqual({ type: "pdfPanelReady" });
  });

  test("renders pages and a selectable text layer", async ({ page }) => {
    await open(page);
    await loadPdf(page);
    await expect(page.locator(".pdf-page-count")).toHaveText("/ 5");
    await expect(
      page.locator(".page[data-page-number='1'] .textLayer"),
    ).toContainText("Page 1 alpha", { timeout: 20_000 });
  });

  test("opens at the page named by #page=N", async ({ page }) => {
    await open(page);
    await loadPdf(page, { fragment: "page=4" });
    await expect.poll(() => currentPage(page)).toBe("4");
  });

  test("a later pdfPanelGoto re-aims the open document", async ({ page }) => {
    await open(page);
    await loadPdf(page);
    await sendHostMessage(page, { type: "pdfPanelGoto", fragment: "page=3" });
    await expect.poll(() => currentPage(page)).toBe("3");
  });

  test("clamps an out-of-range page to the last page", async ({ page }) => {
    await open(page);
    await loadPdf(page, { fragment: "page=99" });
    await expect.poll(() => currentPage(page)).toBe("5");
  });

  test("ignores a malformed fragment", async ({ page }) => {
    await open(page);
    await loadPdf(page, { fragment: "page=abc&zoom=javascript:1" });
    await expect.poll(() => currentPage(page)).toBe("1");
  });

  test("page input and next button navigate", async ({ page }) => {
    await open(page);
    await loadPdf(page);
    await page.locator(".pdf-page-input").fill("2");
    await page.locator(".pdf-page-input").press("Enter");
    await expect.poll(() => currentPage(page)).toBe("2");
    await page.getByRole("button", { name: "Next page" }).click();
    await expect.poll(() => currentPage(page)).toBe("3");
  });

  test("zoom buttons change the page size", async ({ page }) => {
    await open(page);
    await loadPdf(page);
    const width = () =>
      page
        .locator(".page[data-page-number='1']")
        .evaluate((el) => el.getBoundingClientRect().width);
    const zoomSlot = page.locator('[data-slot="zoom"]');
    await expect(
      zoomSlot.getByRole("button", { name: "Zoom in", exact: true }),
    ).toBeVisible();
    await expect(
      zoomSlot.getByRole("button", { name: "Zoom out", exact: true }),
    ).toBeVisible();
    await expect(zoomSlot.locator(".pdf-zoom-readout")).toBeVisible();
    const before = await width();
    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect.poll(width).toBeGreaterThan(before);
  });

  test("zoom readout shows the level and applies presets (P-26)", async ({
    page,
  }) => {
    await open(page);
    await loadPdf(page);
    const readout = page.locator(".pdf-zoom-readout");
    await expect(readout).toHaveText(/^\d+%$/);
    await expect(readout.locator(".codicon-chevron-down")).toHaveCount(1);

    await readout.click();
    const menu = page.getByRole("menu", { name: "Zoom" });
    await expect(menu.getByRole("menuitemradio")).toHaveText([
      "Fit width",
      "Fit page",
      "50%",
      "75%",
      "100%",
      "125%",
      "150%",
      "200%",
    ]);
    await menu.getByRole("menuitemradio", { name: "150%" }).click();
    await expect(readout).toHaveText("150%");
    await expect(menu).toHaveCount(0);

    await page.getByRole("button", { name: "Zoom out" }).click();
    await expect(readout).not.toHaveText("150%");
  });

  test("header icon buttons are codicons, not text glyphs (P-26)", async ({
    page,
  }) => {
    await open(page);
    const buttons = page.locator(".ui-panel-shell-header .ui-icon-button");
    const count = await buttons.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      await expect(buttons.nth(i).locator(".codicon")).toHaveCount(1);
      await expect(buttons.nth(i)).toHaveText("");
    }
  });

  test("Find toggle opens the popover and Escape closes it", async ({
    page,
  }) => {
    await open(page);
    await loadPdf(page);
    const input = page.locator(".pdf-find-input");
    await expect(input).toBeHidden();
    const toggle = page.getByRole("button", { name: "Find in PDF" });
    await toggle.click();
    await expect(page.locator(".pdf-find-popup")).toBeVisible();
    await expect(input).toBeFocused();
    await input.fill("alpha");
    await expect(page.locator(".pdf-find-result")).toHaveText(/1 of 5/, {
      timeout: 15_000,
    });
    await input.press("Escape");
    await expect(page.locator(".pdf-find-popup")).toBeHidden();
    await expect(page.locator(".pdf-find-result")).toHaveText("");
    await expect(toggle).toBeFocused();
    await expect(input).toHaveValue("alpha");
  });

  test("find reports the number of matches", async ({ page }) => {
    await open(page);
    await loadPdf(page);
    await page.getByRole("button", { name: "Find in PDF" }).click();
    await page.locator(".pdf-find-input").fill("alpha");
    await expect(page.locator(".pdf-find-result")).toHaveText(/1 of 5/, {
      timeout: 15_000,
    });
  });

  test("find says so when nothing matches", async ({ page }) => {
    await open(page);
    await loadPdf(page);
    await page.getByRole("button", { name: "Find in PDF" }).click();
    await page.locator(".pdf-find-input").fill("zzzz-not-here");
    await expect(page.locator(".pdf-find-result")).toHaveText("Not found", {
      timeout: 15_000,
    });
  });

  test("#search= pre-fills and runs the search", async ({ page }) => {
    await open(page);
    await loadPdf(page, { fragment: "search=alpha" });
    await expect(page.locator(".pdf-find-input")).toHaveValue("alpha");
    await expect(page.locator(".pdf-find-result")).toHaveText(/of 5/, {
      timeout: 15_000,
    });
  });

  test("pre-renders the number of pages ahead the setting asks for", async ({
    page,
  }) => {
    await open(page);
    await loadPdf(page, { pages: 14, preRenderPages: 1 });
    const counts = () =>
      page.evaluate(() => {
        const box = document
          .querySelector(".pdf-viewer-container")!
          .getBoundingClientRect();
        const all = [...document.querySelectorAll(".pdfViewer .page")];
        const visible = all.filter((p) => {
          const r = p.getBoundingClientRect();
          return r.bottom > box.top && r.top < box.bottom;
        }).length;
        const drawn = all.filter((p) => p.querySelector("canvas")).length;
        return { visible, drawn };
      });
    await page.waitForTimeout(1_000);
    const before = await counts();
    expect(before.drawn).toBeLessThanOrEqual(before.visible + 1);

    await sendHostMessage(page, {
      type: "pdfPanelSettings",
      preRenderPages: 5,
    });
    await expect
      .poll(async () => {
        const c = await counts();
        return c.drawn - c.visible;
      })
      .toBeGreaterThanOrEqual(5);
  });

  test("an external link is sent to the host, not followed", async ({
    page,
  }) => {
    await open(page);
    await loadPdf(page, { linkUri: "https://example.com/risk" });
    const link = page.locator(".page[data-page-number='1'] .linkAnnotation a");
    await link.waitFor({ timeout: 15_000 });
    const urlBefore = page.url();
    await link.click();
    const posted = await page.evaluate(() => (window as any).__posted);
    expect(posted).toContainEqual({
      type: "pdfPanelOpenLink",
      url: "https://example.com/risk",
    });
    expect(page.url()).toBe(urlBefore);
  });

  test("shows an error for a file that is not a PDF", async ({ page }) => {
    await open(page);
    await sendHostMessage(page, {
      type: "pdfPanelLoad",
      bytes: Array.from(Buffer.from("this is not a pdf")),
      fileName: "bad.pdf",
      fragment: "",
    });
    await expect(page.locator(".ui-panel-status-error")).toBeVisible({
      timeout: 15_000,
    });
  });

  test("shows host-reported errors with Retry", async ({ page }) => {
    await open(page);
    await sendHostMessage(page, { type: "pdfPanelError", message: "Boom" });
    await expect(page.locator(".ui-panel-status-error")).toContainText("Boom");
    const before = await page.evaluate(
      () =>
        (window as any).__posted.filter(
          (m: { type: string }) => m.type === "pdfPanelReady",
        ).length,
    );
    await page.getByRole("button", { name: "Retry" }).click();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as any).__posted.filter(
              (m: { type: string }) => m.type === "pdfPanelReady",
            ).length,
        ),
      )
      .toBeGreaterThan(before);
  });

  test("makes no network request outside the harness origin", async ({
    page,
  }) => {
    const external: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (
        !url.startsWith(
          `http://localhost:${process.env.FLOW_PW_PORT ?? "4321"}`,
        ) &&
        !url.startsWith("data:") &&
        !url.startsWith("blob:")
      ) {
        external.push(url);
      }
    });
    await open(page);
    await loadPdf(page);
    expect(external).toEqual([]);
  });
});

type Posted = { type: string; [k: string]: unknown };
const posted = (page: Page) =>
  page.evaluate(() => (window as unknown as { __posted: Posted[] }).__posted);

/** Ask the panel for its bytes the way the host does on save; returns them as latin1 text. */
async function saveViaHost(page: Page, requestId: string): Promise<string> {
  await sendHostMessage(page, { type: "pdfPanelSaveRequest", requestId });
  const handle = await page.waitForFunction(
    (id) => {
      const msgs = (
        window as unknown as {
          __posted: { type: string; requestId?: string; bytes?: Uint8Array }[];
        }
      ).__posted;
      const hit = msgs.find(
        (m) => m.type === "pdfPanelSaveResult" && m.requestId === id,
      );
      if (!hit) return null;
      if (!hit.bytes) return `ERROR:${JSON.stringify(hit)}`;
      let s = "";
      for (const b of hit.bytes) s += String.fromCharCode(b);
      return s;
    },
    requestId,
    { timeout: 15_000 },
  );
  return (await handle.jsonValue()) as string;
}

/** Drag across the text of a page's first line to select it. */
async function selectFirstLine(page: Page, pageNumber = 1) {
  const span = page
    .locator(`.page[data-page-number='${pageNumber}'] .textLayer span`)
    .first();
  await span.waitFor({ timeout: 15_000 });
  const box = (await span.boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
}

const highlightCount = (page: Page) =>
  page.locator(".annotationEditorLayer .highlightEditor").count();

test.describe("PDF panel editing @smoke", () => {
  test("reports that a plain PDF can be edited", async ({ page }) => {
    await open(page);
    await loadPdf(page);
    await expect
      .poll(async () =>
        (await posted(page)).find((m) => m.type === "pdfPanelDocInfo"),
      )
      .toEqual({
        type: "pdfPanelDocInfo",
        editable: true,
        encrypted: false,
        signed: false,
      });
    await expect(
      page.getByRole("button", { name: "Highlight text" }),
    ).toBeEnabled();
  });

  test("highlights selected text, marks the document dirty and saves it into the PDF", async ({
    page,
  }) => {
    await open(page);
    await loadPdf(page);
    const before = await saveViaHost(page, "before");
    expect(before).not.toContain("/Highlight");

    await page.getByRole("button", { name: "Highlight text" }).click();
    await expect(
      page.getByRole("button", { name: "Highlight text" }),
    ).toHaveAttribute("aria-pressed", "true");
    await selectFirstLine(page);
    await expect.poll(() => highlightCount(page)).toBe(1);
    await expect
      .poll(async () =>
        (await posted(page)).some((m) => m.type === "pdfPanelDirty"),
      )
      .toBe(true);

    const after = await saveViaHost(page, "after");
    expect(after.startsWith("%PDF-")).toBe(true);
    expect(after).toMatch(/\/Subtype\s*\/Highlight/);
  });

  test("adds a text note and saves its text into the PDF", async ({ page }) => {
    await open(page);
    await loadPdf(page);
    await page.getByRole("button", { name: "Add a text note" }).click();
    const pageBox = (await page
      .locator(".page[data-page-number='1']")
      .boundingBox())!;
    await page.mouse.click(pageBox.x + 60, pageBox.y + 40);
    // An empty note has no size yet, so wait for focus rather than visibility.
    const note = page.locator(".freeTextEditor .internal");
    await expect(note).toBeFocused({ timeout: 10_000 });
    await page.keyboard.type("Reviewed by Flow");
    await expect(note).toBeVisible();
    // Leaving text mode commits the note.
    await page.getByRole("button", { name: "Add a text note" }).click();

    const saved = await saveViaHost(page, "note");
    expect(saved).toMatch(/\/Subtype\s*\/FreeText/);
    expect(saved).toContain("Reviewed by Flow");
  });

  test("Ctrl/Cmd+Z undoes exactly one edit and Shift redoes it", async ({
    page,
  }) => {
    await open(page);
    await loadPdf(page);
    await page.getByRole("button", { name: "Highlight text" }).click();
    await selectFirstLine(page, 1);
    await expect.poll(() => highlightCount(page)).toBe(1);
    await page.locator(".pdf-page-input").fill("2");
    await page.locator(".pdf-page-input").press("Enter");
    await selectFirstLine(page, 2);
    await expect.poll(() => highlightCount(page)).toBe(2);

    await page.locator(".pdf-viewer-container").focus();
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => highlightCount(page)).toBe(1);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect.poll(() => highlightCount(page)).toBe(2);
  });

  test("a reload keeps the reader on the same page", async ({ page }) => {
    await open(page);
    await loadPdf(page);
    await sendHostMessage(page, { type: "pdfPanelGoto", fragment: "page=3" });
    await expect.poll(() => currentPage(page)).toBe("3");
    await sendHostMessage(page, {
      type: "pdfPanelLoad",
      bytes: Array.from(buildTestPdf({ pages: 5 })),
      fileName: "harness.pdf",
      fragment: "",
      preRenderPages: 3,
      reload: true,
    });
    await expect.poll(() => currentPage(page)).toBe("3");
  });

  test("header controls never overlap in a narrow pane", async ({ page }) => {
    await page.setViewportSize({ width: 300, height: 600 });
    await open(page);
    await loadPdf(page);

    const boxes = async () =>
      page.evaluate(() => {
        const header = document.querySelector(".ui-panel-shell-header")!;
        const controls = Array.from(
          header.querySelectorAll<HTMLElement>(
            "button, input, .pdf-page-count, .pdf-zoom-readout",
          ),
        ).filter((c) => c.getClientRects().length > 0);
        return controls.map((c) => {
          const r = c.getBoundingClientRect();
          return {
            name: c.className,
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
          };
        });
      });

    const overlaps = (list: Awaited<ReturnType<typeof boxes>>): string[] => {
      const found: string[] = [];
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i];
          const b = list[j];
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (w > 1 && h > 1) found.push(`${a.name} x ${b.name}`);
        }
      }
      return found;
    };

    const narrow = await boxes();
    expect(narrow.length).toBeGreaterThanOrEqual(4);
    expect(overlaps(narrow)).toEqual([]);
    for (const box of narrow) {
      expect(box.right).toBeLessThanOrEqual(301);
    }
    const popup = page.locator(".pdf-find-popup");
    await expect(popup).toBeHidden();
    // Find folds into ⋯ in a narrow pane and stays reachable in two clicks.
    await page.locator(".ui-panel-shell-overflow .ui-menu-trigger").click();
    await page
      .locator(".ui-menu-floating .ui-menu-item")
      .filter({ hasText: "Find in PDF" })
      .click();
    await expect(popup).toBeVisible();
    const narrowPopup = await popup.boundingBox();
    expect(narrowPopup!.x).toBeGreaterThanOrEqual(0);
    expect(narrowPopup!.x + narrowPopup!.width).toBeLessThanOrEqual(301);
    await page.keyboard.press("Escape");
    await expect(popup).toBeHidden();
    const toggle = page.getByRole("button", { name: "Find in PDF" });

    await page.setViewportSize({ width: 1100, height: 600 });
    const wide = await boxes();
    expect(overlaps(wide)).toEqual([]);
    const tops = new Set(wide.map((b) => Math.round(b.top / 4)));
    expect(tops.size).toBeLessThanOrEqual(2);
    await toggle.click();
    await expect(popup).toBeVisible();
    const findBox = await page.locator(".pdf-find-input").boundingBox();
    expect(Math.round(findBox!.width)).toBe(180);
  });
});
