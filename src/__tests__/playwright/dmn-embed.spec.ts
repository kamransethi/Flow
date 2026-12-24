/**
 * Playwright: the ```dmn embed card renders its cached DRD preview with the
 * shared embed-card toolbar (Copy DMN XML, Export, Open in DMN editor, error
 * branch) in the real editor bundle.
 */
import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const SCREENSHOT_DIR = path.resolve(
  "specs/201-dmn-form-panels/acceptance/dmn-form-panels",
);
const DMN_XML =
  '<?xml version="1.0" encoding="UTF-8"?>\n<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="Definitions_1" name="Order decision"><decision id="Decision_1" name="Discount level"/></definitions>';
const DRD_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="620" height="220" viewBox="0 0 620 220"><rect x="20" y="80" width="130" height="50" rx="18" fill="#ffffff" stroke="#52525b" stroke-width="2"/><text x="85" y="110" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#18181b">Order total</text><rect x="220" y="70" width="150" height="70" fill="#ffffff" stroke="#52525b" stroke-width="2"/><text x="295" y="110" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#18181b">Discount level</text><rect x="440" y="70" width="150" height="70" fill="#ffffff" stroke="#52525b" stroke-width="2"/><text x="515" y="110" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#18181b">Final price</text><line x1="150" y1="105" x2="220" y2="105" stroke="#8b8b96" stroke-width="1.5"/><line x1="370" y1="105" x2="440" y2="105" stroke="#8b8b96" stroke-width="1.5"/></svg>';

function previewContent(xml: string, svg: string): string {
  return `${xml}\n<!-- flow-preview: ${Buffer.from(svg).toString("base64")} -->`;
}

async function openEditor(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1100, height: 760 });
  await page.goto("/syntax-roundtrip.html");
  await page.waitForFunction(
    () =>
      (
        window as unknown as { editorAPI?: { isReady(): boolean } }
      ).editorAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
  await page.evaluate(() => {
    const w = window as unknown as {
      __posted: unknown[];
      vscode: { postMessage(msg: unknown): void };
    };
    w.__posted = [];
    w.vscode = { postMessage: (msg: unknown) => w.__posted.push(msg) };
  });
}

async function setMarkdown(page: Page, md: string): Promise<void> {
  await page.evaluate((content: string) => {
    (
      window as unknown as { editorAPI: { setMarkdown(md: string): void } }
    ).editorAPI.setMarkdown(content);
  }, md);
}

function posted(page: Page): Promise<Array<Record<string, unknown>>> {
  return page.evaluate(
    () =>
      (window as unknown as { __posted: Array<Record<string, unknown>> })
        .__posted,
  );
}

test.describe("DMN embed card", () => {
  test("@smoke renders the cached DRD preview with Copy, Export and Open actions", async ({
    page,
  }) => {
    await openEditor(page);
    await setMarkdown(
      page,
      `\`\`\`dmn\n${previewContent(DMN_XML, DRD_SVG)}\n\`\`\`\n`,
    );
    const card = page.locator(
      '.ProseMirror .ui-embed-card[data-embed-type="dmn"]',
    );
    await expect(card).toBeVisible();
    await expect(card.locator(".dmn-block-svg-preview svg")).toBeVisible();
    await expect(card.locator(".ui-embed-card-toolbar")).toBeHidden();

    await card.hover();
    const toolbar = card.locator(".ui-embed-card-toolbar");
    await expect(toolbar).toBeVisible();
    await expect(toolbar.locator('[data-action="copy"]')).toHaveAttribute(
      "aria-label",
      "Copy DMN XML",
    );
    await expect(toolbar.locator('[data-action="open"]')).toHaveAttribute(
      "aria-label",
      "Open in DMN editor",
    );
    await expect(toolbar.locator('[data-action="export"]')).toBeVisible();

    await toolbar.locator('[data-action="export"]').click();
    await expect(
      page.locator('.ui-menu .ui-menu-item[data-id="copy-svg"]'),
    ).toBeVisible();
    await page.locator('.ui-menu .ui-menu-item[data-id="save-svg"]').click();
    const saved = (await posted(page)).find(
      (message) => message.type === "exportEmbedFile",
    );
    expect(saved).toMatchObject({
      format: "svg",
      suggestedName: "document-dmn.svg",
    });
    expect(String(saved?.data)).toContain('viewBox="0 0 620 220"');
    expect(String(saved?.data)).toContain("Discount level");
  });

  test("a malformed DMN block shows the distinct error branch", async ({
    page,
  }) => {
    await openEditor(page);
    await setMarkdown(page, "```dmn\n<definitions>\n```\n");
    const card = page.locator(
      '.ProseMirror .ui-embed-card[data-embed-type="dmn"]',
    );
    await expect(card).toHaveAttribute("data-state", "error");
    await expect(card.locator(".ui-inline-error")).toContainText(
      "This DMN decision could not be read",
    );
    await card.hover();
    await expect(
      card.locator(".ui-inline-error-actions button", {
        hasText: "Open editor",
      }),
    ).toBeVisible();
  });

  test("captures a fresh DMN embed card screenshot when requested", async ({
    page,
  }) => {
    test.skip(
      process.env.FLOW_ACCEPTANCE_CAPTURE !== "1",
      "set FLOW_ACCEPTANCE_CAPTURE=1 to refresh harness screenshots",
    );
    await openEditor(page);
    await setMarkdown(
      page,
      `# Order decision\n\n\`\`\`dmn\n${previewContent(DMN_XML, DRD_SVG)}\n\`\`\`\n`,
    );
    await page.addStyleTag({ content: "#status { display: none; }" });
    const block = page.locator(
      '.ProseMirror .drawing-block-wrapper[data-format="dmn"]',
    );
    await expect(block.locator(".dmn-block-svg-preview svg")).toBeVisible();
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await block.screenshot({
      path: path.join(SCREENSHOT_DIR, "dmn-embed-card.png"),
      animations: "disabled",
    });
  });
});
