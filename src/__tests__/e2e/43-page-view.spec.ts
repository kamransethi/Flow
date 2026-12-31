import { test, expect } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode, waitForEditor } from "./helpers/launch";

/**
 * Spec 261: Page view keeps `\newpage` flat gaps and page splitting, while
 * restoring the page card elevation, moving the meta row inside the top of
 * the first page aligned with the Properties panel top, and numbering pages
 * bottom-centre only when the document has a `\newpage` token; a break-free
 * document stays one unnumbered card.
 */

async function captureEvidence(
  window: import("@playwright/test").Page,
  name: string,
): Promise<void> {
  const shotDir = path.join(process.cwd(), "test-output", "e2e", "screenshots");
  fs.mkdirSync(shotDir, { recursive: true });
  await window.screenshot({ path: path.join(shotDir, name) });
  const evidenceDir = process.env.FLOW_CAPTURE_ACCEPTANCE;
  if (evidenceDir) {
    const dir = path.isAbsolute(evidenceDir)
      ? evidenceDir
      : path.join(process.cwd(), evidenceDir);
    fs.mkdirSync(dir, { recursive: true });
    await window.screenshot({ path: path.join(dir, name) });
  }
}

test.describe("Page view", () => {
  test("newpage breaks split shadowed cards with meta inside and bottom-centre numbers", async () => {
    const session = await launchVSCode("page-view.md", {
      "flow.theme": "light",
      "workbench.colorTheme": "Default Light Modern",
    });
    try {
      const vscodeWindow = session.window;
      const frame = await waitForEditor(vscodeWindow);
      await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });

      const labels = frame.locator(".page-view-page-label");
      await expect(labels).toHaveCount(3, { timeout: 30000 });
      await expect(labels.nth(0)).toHaveText("Page 1");
      await expect(labels.nth(1)).toHaveText("Page 2");
      await expect(labels.nth(2)).toHaveText("Page 3");
      await expect(frame.locator(".page-view-break")).toHaveCount(2);
      await expect(frame.locator(".page-view-page-footer")).toHaveCount(3);
      await expect(frame.locator(".editor-meta-bar .meta-chip")).toContainText(
        "Launch · checklist",
      );
      await expect(
        frame.locator(".editor-meta-bar .meta-status-pill"),
      ).toContainText("In progress");

      // The `---` divider is ordinary content on page 1, not a split.
      const rule = frame.locator("hr.page-view-node");
      await expect(rule).toHaveCount(1);

      // Properties is open by default; align the first page with its top.
      await expect(frame.locator(".inspector.is-open")).toBeVisible({
        timeout: 10000,
      });
      await frame.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(() => frame.evaluate(() => window.scrollY)).toBe(0);

      const geometry = await frame.evaluate(() => {
        const rect = (el: Element) => {
          const r = el.getBoundingClientRect();
          return {
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
            width: r.width,
            height: r.height,
          };
        };
        const box = (selector: string) =>
          rect(document.querySelector(selector)!);
        const style = (selector: string, prop: string) =>
          getComputedStyle(document.querySelector(selector)!)
            .getPropertyValue(prop)
            .trim();
        const starts = Array.from(
          document.querySelectorAll(".page-view-page-start"),
        );
        const ends = Array.from(
          document.querySelectorAll(".page-view-page-end"),
        );
        const footers = Array.from(
          document.querySelectorAll(".page-view-page-footer"),
        );
        const pageLabels = Array.from(
          document.querySelectorAll(".page-view-page-label"),
        );
        const breaks = Array.from(
          document.querySelectorAll(".page-view-break"),
        );
        return {
          meta: box(".editor-meta-bar"),
          firstPageNode: box(".page-view-first-page"),
          inspector: box(".inspector.is-open"),
          toolbarShadow: style(".formatting-toolbar", "box-shadow"),
          metaShadow: style(".editor-meta-bar", "box-shadow"),
          inspectorShadow: style(".inspector.is-open", "box-shadow"),
          startShadows: starts.map((el) => getComputedStyle(el).boxShadow),
          endShadows: ends.map((el) => getComputedStyle(el).boxShadow),
          footerShadows: footers.map((el) => getComputedStyle(el).boxShadow),
          breakShadows: breaks.map((el) => getComputedStyle(el).boxShadow),
          breakBackgrounds: breaks.map(
            (el) => getComputedStyle(el).backgroundColor,
          ),
          breakBorders: breaks.map((el) => getComputedStyle(el).borderTopWidth),
          endBoxes: ends.map(rect),
          footerBoxes: footers.map(rect),
          labelBoxes: pageLabels.map(rect),
          labelInFooter: pageLabels.every(
            (el) => el.closest(".page-view-page-footer") !== null,
          ),
          topMarkers: document.querySelectorAll(
            ".page-view-page-marker .page-view-page-label",
          ).length,
        };
      });

      // Toolbar stays flat; page cards and Properties carry elevation.
      expect(geometry.toolbarShadow).toBe("none");
      expect(geometry.metaShadow).not.toBe("none");
      expect(geometry.inspectorShadow).not.toBe("none");
      expect(geometry.startShadows).toHaveLength(3);
      expect(geometry.endShadows).toHaveLength(3);
      expect(geometry.footerShadows).toHaveLength(3);
      expect(geometry.startShadows.every((s) => s !== "none")).toBe(true);
      expect(geometry.endShadows.every((s) => s !== "none")).toBe(true);
      expect(geometry.footerShadows.every((s) => s !== "none")).toBe(true);

      // The break gap stays flat: no panel band or nested-card shadow.
      expect(geometry.breakShadows).toEqual(["none", "none"]);
      expect(geometry.breakBackgrounds).toEqual([
        "rgba(0, 0, 0, 0)",
        "rgba(0, 0, 0, 0)",
      ]);
      expect(geometry.breakBorders).toEqual(["0px", "0px"]);

      // Meta row is the top band of the first page card (same width,
      // touching the first block below it) and its top is the page top.
      expect(
        Math.abs(geometry.meta.left - geometry.firstPageNode.left),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(geometry.meta.right - geometry.firstPageNode.right),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(geometry.meta.bottom - geometry.firstPageNode.top),
      ).toBeLessThanOrEqual(1);

      // Page top aligns exactly with the Properties panel top.
      expect(
        Math.abs(geometry.meta.top - geometry.inspector.top),
      ).toBeLessThanOrEqual(0.5);

      // Page numbers sit bottom-centre inside each page card, not in a top
      // or gap label.
      expect(geometry.labelInFooter).toBe(true);
      expect(geometry.topMarkers).toBe(0);
      expect(geometry.labelBoxes).toHaveLength(3);
      geometry.footerBoxes.forEach((footer, index) => {
        const label = geometry.labelBoxes[index];
        const end = geometry.endBoxes[index];
        expect(
          Math.abs(footer.left - geometry.firstPageNode.left),
        ).toBeLessThanOrEqual(1);
        expect(
          Math.abs(footer.right - geometry.firstPageNode.right),
        ).toBeLessThanOrEqual(1);
        expect(label.top).toBeGreaterThanOrEqual(end.bottom - 0.5);
        expect(label.top).toBeGreaterThanOrEqual(footer.top - 0.5);
        expect(label.bottom).toBeLessThanOrEqual(footer.bottom + 0.5);
        expect(
          Math.abs(
            (label.left + label.right) / 2 - (footer.left + footer.right) / 2,
          ),
        ).toBeLessThanOrEqual(1);
      });

      await captureEvidence(vscodeWindow, "page-card-multipage-light.png");

      // Properties closed + narrow width: cards stay inside the desk with no
      // horizontal overflow, clipping or gap inside the first card.
      await frame.locator(".inspector.is-open .ui-side-panel-close").click();
      await expect(frame.locator(".inspector.is-open")).toHaveCount(0);
      await session.app.evaluate(({ BrowserWindow }) => {
        const win = BrowserWindow.getAllWindows().find(
          (w: { isDestroyed(): boolean }) => !w.isDestroyed(),
        );
        win?.setSize(900, 900);
      });
      await expect
        .poll(() => frame.evaluate(() => window.innerWidth), { timeout: 10000 })
        .toBeLessThan(1000);
      const narrow = await frame.evaluate(() => {
        const surface = document
          .querySelector(".editor-surface")!
          .getBoundingClientRect();
        const metaEl = document.querySelector(
          ".editor-meta-bar",
        ) as HTMLElement;
        const meta = metaEl.getBoundingClientRect();
        const first = document
          .querySelector(".page-view-first-page")!
          .getBoundingClientRect();
        const footer = document
          .querySelector(".page-view-page-footer")!
          .getBoundingClientRect();
        return {
          // clientWidth excludes any classic scrollbar, unlike innerWidth.
          overflowX: Math.max(
            0,
            document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          ),
          metaInsideDesk:
            meta.left >= surface.left - 1 && meta.right <= surface.right + 1,
          footerInsideDesk:
            footer.left >= surface.left - 1 &&
            footer.right <= surface.right + 1,
          metaContentFits: metaEl.scrollWidth <= metaEl.clientWidth + 1,
          sameWidthAsPage: Math.abs(meta.width - first.width) <= 1,
          sameFooterWidth: Math.abs(footer.width - first.width) <= 1,
          metaTouchesFirstBlock: Math.abs(meta.bottom - first.top) <= 1,
        };
      });
      expect(narrow).toEqual({
        overflowX: 0,
        metaInsideDesk: true,
        footerInsideDesk: true,
        metaContentFits: true,
        sameWidthAsPage: true,
        sameFooterWidth: true,
        metaTouchesFirstBlock: true,
      });
    } finally {
      await session.teardown("page-view");
    }
  });

  test("a document with no newpage token is one unnumbered card", async () => {
    const session = await launchVSCode("page-view-single.md", {
      "flow.theme": "light",
      "workbench.colorTheme": "Default Light Modern",
    });
    try {
      const vscodeWindow = session.window;
      const frame = await waitForEditor(vscodeWindow);
      await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });
      await expect(frame.locator(".page-view-first-page")).toHaveCount(1, {
        timeout: 30000,
      });
      await expect(frame.locator(".page-view-page-label")).toHaveCount(0);
      await expect(frame.locator(".page-view-page-marker")).toHaveCount(0);
      await expect(frame.locator(".page-view-page-gap")).toHaveCount(0);
      await expect(frame.locator(".page-view-break")).toHaveCount(0);
      await expect(frame.locator(".page-view-page-start")).toHaveCount(1);
      await expect(frame.locator(".page-view-page-footer")).toHaveCount(1);
      await expect(
        frame.locator(".page-view-page-footer .page-view-page-label"),
      ).toHaveCount(0);
      await expect(frame.locator(".editor-meta-bar .meta-chip")).toContainText(
        "Planning · roadmap",
      );
      await expect(
        frame.locator(".editor-meta-bar .meta-status-pill"),
      ).toContainText("Active");

      await expect(frame.locator(".inspector.is-open")).toBeVisible({
        timeout: 10000,
      });
      await frame.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(() => frame.evaluate(() => window.scrollY)).toBe(0);

      const geometry = await frame.evaluate(() => {
        const rect = (selector: string) => {
          const r = document.querySelector(selector)!.getBoundingClientRect();
          return {
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
          };
        };
        const style = (selector: string, prop: string) =>
          getComputedStyle(document.querySelector(selector)!)
            .getPropertyValue(prop)
            .trim();
        return {
          meta: rect(".editor-meta-bar"),
          firstPageNode: rect(".page-view-first-page"),
          pageEnd: rect(".page-view-page-end"),
          footer: rect(".page-view-page-footer"),
          inspector: rect(".inspector.is-open"),
          toolbarShadow: style(".formatting-toolbar", "box-shadow"),
          metaShadow: style(".editor-meta-bar", "box-shadow"),
          inspectorShadow: style(".inspector.is-open", "box-shadow"),
          footerShadow: style(".page-view-page-footer", "box-shadow"),
          bodyHasPageText: /\bPage \d+\b/.test(document.body.innerText),
        };
      });

      expect(geometry.bodyHasPageText).toBe(false);
      expect(geometry.toolbarShadow).toBe("none");
      expect(geometry.metaShadow).not.toBe("none");
      expect(geometry.inspectorShadow).not.toBe("none");
      expect(geometry.footerShadow).not.toBe("none");
      expect(
        Math.abs(geometry.meta.left - geometry.firstPageNode.left),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(geometry.meta.right - geometry.firstPageNode.right),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(geometry.meta.bottom - geometry.firstPageNode.top),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(geometry.meta.top - geometry.inspector.top),
      ).toBeLessThanOrEqual(0.5);
      expect(
        Math.abs(geometry.footer.left - geometry.firstPageNode.left),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(geometry.footer.right - geometry.firstPageNode.right),
      ).toBeLessThanOrEqual(1);
      expect(geometry.footer.top).toBeGreaterThanOrEqual(
        geometry.pageEnd.bottom - 0.5,
      );

      await captureEvidence(vscodeWindow, "page-card-single-light.png");
    } finally {
      await session.teardown("page-view-single");
    }
  });
});
