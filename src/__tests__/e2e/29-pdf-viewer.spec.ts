import { test, expect, type Frame, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode, pollFrame, waitForEditor } from "./helpers/launch";

/** The PDF viewer's webview frame, once pdf.js has drawn a page into it. */
async function findPdfFrame(window: Page, timeoutMs = 15_000): Promise<Frame> {
  return pollFrame(
    window,
    (frame) =>
      frame.evaluate(() => !!document.querySelector(".pdfViewer .page canvas")),
    { timeout: timeoutMs, message: "PDF viewer did not render" },
  );
}

/** Distance from the scroll viewport top to the linked page's top edge. */
const pageTopOffset = (frame: Frame, page: number) =>
  frame.evaluate((n) => {
    const container = document.querySelector(".pdf-viewer-container");
    const el = document.querySelector(`.page[data-page-number='${n}']`);
    if (!container || !el) return Number.POSITIVE_INFINITY;
    return Math.abs(
      el.getBoundingClientRect().top - container.getBoundingClientRect().top,
    );
  }, page);

const pageNumber = (frame: Frame) =>
  frame.locator(".pdf-page-input").inputValue();

const highlights = (frame: Frame) =>
  frame.locator(".annotationEditorLayer .highlightEditor");

/** Drag across the text of a page's first line to select it. */
async function selectFirstLine(window: Page, frame: Frame, pageNumber = 1) {
  const span = frame
    .locator(`.page[data-page-number='${pageNumber}'] .textLayer span`)
    .first();
  await span.waitFor({ timeout: 15_000 });
  const box = (await span.boundingBox())!;
  await window.mouse.move(box.x + 2, box.y + box.height / 2);
  await window.mouse.down();
  await window.mouse.move(box.x + box.width - 2, box.y + box.height / 2, {
    steps: 8,
  });
  await window.mouse.up();
}
test.describe("PDF viewer", () => {
  test("a .pdf opened from the Explorer uses the PDF viewer by default", async () => {
    // `--goto <file>` always forces the text editor, so open it the way a user
    // does: from the Explorer.
    const session = await launchVSCode("sample.md");
    try {
      // A real worker starts in well under a second. If it cannot load, pdf.js
      // waits ~30s and then parses on the main thread ("fake worker"), which
      // still renders but makes opening a PDF feel broken.
      const warnings: string[] = [];
      session.window.on("console", (m) => warnings.push(m.text()));
      await session.window
        .getByRole("treeitem", { name: "report.pdf" })
        .dblclick();
      const frame = await findPdfFrame(session.window);
      await expect(frame.locator(".pdf-page-count")).toHaveText("/ 4");
      await expect(
        frame.locator(".page[data-page-number='1'] .textLayer"),
      ).toContainText("Page 1 e2e", { timeout: 20_000 });
      await expect(session.window).toHaveTitle(/report\.pdf/);
      expect(warnings.filter((w) => /fake worker/i.test(w))).toEqual([]);
    } finally {
      await session.teardown("pdf-viewer-default");
    }
  });

  test("a page with an ICC colour-managed image renders without stalling", async () => {
    // pdf.js's colour engine loads its wasm with a synchronous request from the
    // worker. Worker requests bypass VS Code's resource service worker and
    // time out after ~30s, freezing the page; the viewer must route every
    // worker resource load through the page instead.
    const session = await launchVSCode("sample.md");
    try {
      const warnings: string[] = [];
      session.window.on("console", (m) => warnings.push(m.text()));
      await session.window
        .getByRole("treeitem", { name: "icc-image.pdf" })
        .dblclick();
      const frame = await findPdfFrame(session.window);
      await frame.locator(".pdf-page-input").fill("2");
      await frame.locator(".pdf-page-input").press("Enter");
      await frame.waitForFunction(
        () => {
          const page = document.querySelector(".page[data-page-number='2']");
          return (
            !!page?.querySelector("canvas") &&
            !page.querySelector(".loadingIcon")
          );
        },
        undefined,
        { timeout: 5_000 },
      );
      await expect(
        frame.locator(".page[data-page-number='2'] .textLayer"),
      ).toContainText("Page 2 icc");
      expect(
        warnings.filter((w) => /ICCBased|fake worker|Failed to fetch/i.test(w)),
      ).toEqual([]);
    } finally {
      await session.teardown("pdf-viewer-icc");
    }
  });

  test("a PDF link in markdown opens a tab beside it at the linked page", async () => {
    const session = await launchVSCode("pdf-links.md");
    try {
      const editor = await waitForEditor(session.window);
      await editor
        .getByRole("link", { name: "Report page two" })
        .click({ modifiers: ["ControlOrMeta"] });

      const pdf = await findPdfFrame(session.window);
      // The linked page scrolls to the top; the page-number input can settle
      // one page later when a narrow pane shows two pages at once.
      await expect.poll(() => pageTopOffset(pdf, 2)).toBeLessThan(120);

      // The markdown tab is still open next to it, and was not modified.
      await expect(
        session.window.locator(".tab", { hasText: "pdf-links.md" }),
      ).toBeVisible();
      await expect(
        session.window.locator(".tab.dirty", { hasText: "pdf-links.md" }),
      ).toHaveCount(0);
    } finally {
      await session.teardown("pdf-viewer-link");
    }
  });

  test("a second link re-aims the open PDF tab instead of opening another", async () => {
    const session = await launchVSCode("pdf-links.md");
    try {
      const editor = await waitForEditor(session.window);
      await editor
        .getByRole("link", { name: "Report page two" })
        .click({ modifiers: ["ControlOrMeta"] });
      const pdf = await findPdfFrame(session.window);
      await expect.poll(() => pageTopOffset(pdf, 2)).toBeLessThan(120);

      await editor
        .getByRole("link", { name: "Report page four" })
        .click({ modifiers: ["ControlOrMeta"] });
      await expect.poll(() => pageNumber(pdf)).toBe("4");
      await expect(
        session.window.locator(".tab", { hasText: "report.pdf" }),
      ).toHaveCount(1);
    } finally {
      await session.teardown("pdf-viewer-relink");
    }
  });

  test("a highlight marks the tab dirty, Cmd+S writes it into the file, and it is there on reopen", async () => {
    const session = await launchVSCode("sample.md");
    const pdfPath = path.join(session.workspaceDir, "report.pdf");
    try {
      await session.window
        .getByRole("treeitem", { name: "report.pdf" })
        .dblclick();
      const frame = await findPdfFrame(session.window);
      await frame.getByRole("button", { name: "Highlight text" }).click();
      await selectFirstLine(session.window, frame);
      await expect(highlights(frame)).toHaveCount(1);
      const dirtyTab = session.window.locator(".tab.dirty", {
        hasText: "report.pdf",
      });
      await expect(dirtyTab).toBeVisible();

      await frame.locator(".pdf-viewer-container").focus();
      await session.window.keyboard.press("ControlOrMeta+s");
      await expect(dirtyTab).toHaveCount(0, { timeout: 15_000 });
      expect(fs.readFileSync(pdfPath, "latin1")).toMatch(
        /\/Subtype\s*\/Highlight/,
      );

      // Close and reopen: the highlight now comes from the file itself.
      await session.window.keyboard.press("ControlOrMeta+w");
      await expect(
        session.window.locator(".tab", { hasText: "report.pdf" }),
      ).toHaveCount(0);
      await session.window
        .getByRole("treeitem", { name: "report.pdf" })
        .dblclick();
      const reopened = await findPdfFrame(session.window);
      await expect(
        reopened.locator(
          ".page[data-page-number='1'] :is(.highlightAnnotation, .highlightEditor)",
        ),
      ).not.toHaveCount(0, { timeout: 15_000 });
      await expect(
        session.window.locator(".tab.dirty", { hasText: "report.pdf" }),
      ).toHaveCount(0);
    } finally {
      await session.teardown("pdf-viewer-save-highlight");
    }
  });

  test("Cmd+Z in the PDF tab undoes exactly one edit", async () => {
    const session = await launchVSCode("sample.md");
    try {
      await session.window
        .getByRole("treeitem", { name: "report.pdf" })
        .dblclick();
      const frame = await findPdfFrame(session.window);
      await frame.getByRole("button", { name: "Highlight text" }).click();
      await selectFirstLine(session.window, frame, 1);
      await expect(highlights(frame)).toHaveCount(1);
      await frame.locator(".pdf-page-input").fill("2");
      await frame.locator(".pdf-page-input").press("Enter");
      await selectFirstLine(session.window, frame, 2);
      await expect(highlights(frame)).toHaveCount(2);

      await frame.locator(".pdf-viewer-container").focus();
      await session.window.keyboard.press("ControlOrMeta+z");
      await expect(highlights(frame)).toHaveCount(1);
      // Give a doubled undo (webview + workbench) time to show up.
      await session.window.waitForTimeout(1000);
      await expect(highlights(frame)).toHaveCount(1);
    } finally {
      await session.teardown("pdf-viewer-undo");
    }
  });
});
