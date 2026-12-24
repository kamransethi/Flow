import { test, expect } from "@playwright/test";
import { parseHtmlOutline } from "../../editor/htmlOutlineModel";
import { buildPreviewDocument } from "../../editor/htmlOutlinePreviewHtml";
import { hasBaselines, NO_BASELINES_REASON } from "./visualBaselines";

/**
 * @visual — the HTML outline panel (spec 158) in Flow light and dark: the
 * toolbar, grouped fields with inline-run captions, and the preview beside
 * them. A small fixed deck keeps the screenshot stable.
 * Prerequisite: `npm run build:debug && npm run build:playwright-harness`.
 */
const DECK = `<!doctype html><html><head><title>Quarterly review</title>
<style>body{margin:0;font-family:Arial,sans-serif;background:#fff}
.slide{padding:32px 40px}.kicker{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#0063c3}
h1{font-size:26px;color:#0b2a6b;margin:6px 0}h1 em{font-style:normal;color:#0063c3}.lede{color:#3b4a6b}</style>
</head><body>
<section class="slide"><div class="kicker">Context</div><h1>Every note becomes <em>one graph.</em></h1>
<p class="lede">Agents stop guessing what a document connects to.</p></section>
<section class="slide"><div class="kicker">Gates</div><h1>A person approves every step.</h1>
<ul><li>AI is off until someone turns it on</li><li>Changed blocks are marked for review</li></ul></section>
</body></html>`;

for (const theme of ["light", "dark"] as const) {
  test(`@visual html outline panel (${theme})`, async ({ page }) => {
    test.skip(
      !hasBaselines(__filename) &&
        !["all", "changed"].includes(test.info().config.updateSnapshots),
      NO_BASELINES_REASON,
    );
    await page.setViewportSize({ width: 1100, height: 560 });
    await page.goto("/html-outline.html");
    await page.waitForFunction(() =>
      (
        window as unknown as { __posted?: Array<{ type: string }> }
      ).__posted?.some((m) => m.type === "htmlOutlineReady"),
    );
    // The host's theme broadcast (FLOW_THEME_UPDATE), as registerFlowPanel sends it.
    await page.evaluate(
      (t) =>
        window.dispatchEvent(
          new MessageEvent("message", {
            data: { type: "flow.themeUpdate", theme: t },
          }),
        ),
      theme,
    );
    const parsed = parseHtmlOutline(DECK);
    await page.evaluate(
      (m) => window.dispatchEvent(new MessageEvent("message", { data: m })),
      {
        type: "htmlOutlineLoad",
        version: 1,
        fileName: "review.html",
        outline: parsed.outline,
        previewHtml: buildPreviewDocument(DECK, parsed, { nonce: "n" }),
        prefs: {
          editOnSlide: true,
          showEditableHints: true,
          showOutline: true,
        },
      },
    );
    await expect(
      page.frameLocator(".ho-preview-frame").locator("h1").first(),
    ).toBeVisible();
    await page.locator(".ho-textarea").nth(2).focus();
    await page.mouse.move(0, 0);
    await expect(page).toHaveScreenshot(`html-outline-panel-${theme}.png`, {
      maxDiffPixelRatio: 0.01,
    });
  });
}
