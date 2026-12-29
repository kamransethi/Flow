/**
 * Usability fixes acceptance screenshots (spec 215): wide page margins, the
 * diagram viewer with source pane, a selected DMN card without a placeholder
 * overlay, and the missing-CLI error card with Open download page.
 */
import * as fs from "fs";
import * as path from "path";
import { test, expect, type Page } from "@playwright/test";

const SHOTS = path.resolve(
  __dirname,
  "../../../specs/215-usability-fixes/acceptance/usability-fixes",
);

interface PostedMessage {
  type?: string;
  requestId?: string;
}

interface HarnessWindow extends Window {
  __posted: PostedMessage[];
  editorAPI?: {
    isReady(): boolean;
    setMarkdown(md: string): void;
    findNodes(typeName: string): number[];
    setCaret(pos: number): void;
  };
}

async function shot(page: Page, name: string): Promise<void> {
  if (process.env.FLOW_ACCEPTANCE_CAPTURE !== "1") return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

test("wide-page-margins: a wide page gets the configured roomy margins", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/page-margins.html?threshold=1000&side=96&top=64");
  const paper = page.locator(".editor-paper");
  await expect(paper).toHaveAttribute("data-page-margins", "wide");
  const padding = await paper.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      left: style.paddingLeft,
      right: style.paddingRight,
      top: style.paddingTop,
      bottom: style.paddingBottom,
    };
  });
  expect(padding).toEqual({
    left: "96px",
    right: "96px",
    top: "64px",
    bottom: "64px",
  });
  await shot(page, "wide-page-margins");
});

test("diagram-viewer: scrollbars, zoom controls and source pane", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await page.goto("/diagram-viewer.html");
  await page.waitForSelector(".diagram-viewer-canvas svg");
  await page.locator(".diagram-viewer-viewport").focus();
  await page.keyboard.press("0");
  await page.getByRole("button", { name: "Edit source" }).click();
  await expect(page.locator(".diagram-viewer-source-editor")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Apply to note" }),
  ).toBeVisible();
  await shot(page, "diagram-viewer");
});

test("card-placeholder: a selected DMN card has no placeholder overlay", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto("/syntax-roundtrip.html");
  await page.waitForFunction(
    () => (window as unknown as HarnessWindow).editorAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 180">' +
    '<rect x="4" y="4" width="412" height="172" rx="8" fill="#f4f3fb" stroke="#5b4bdb"/>' +
    '<rect x="24" y="64" width="150" height="52" rx="26" fill="#fff" stroke="#222"/>' +
    '<text x="99" y="95" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#222">Expense amount</text>' +
    '<rect x="240" y="48" width="150" height="84" fill="#fff" stroke="#222"/>' +
    '<text x="315" y="95" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#222">Approval route</text>' +
    "</svg>";
  const preview = Buffer.from(svg, "utf8").toString("base64");
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?><definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/"><decision id="D1" name="Approval route"/></definitions>';
  const markdown = `# Expense claim approval\n\n\`\`\`dmn\n${xml}\n<!-- flow-preview: ${preview} -->\n\`\`\`\n`;
  await page.evaluate((md) => {
    (window as unknown as HarnessWindow).editorAPI?.setMarkdown(md);
  }, markdown);
  const card = page.locator('.drawing-block-wrapper[data-format="dmn"]');
  await expect(card).toBeVisible();
  await card.click();
  await expect(card).toHaveClass(/highlighted/);
  await expect(card.locator(".is-empty")).toHaveCount(0);
  await expect(card).not.toContainText("Type / for blocks");
  await shot(page, "card-placeholder");
});

test("cli-error-download: missing CLI shows Open download page and Check again", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.addInitScript(() => {
    const w = window as unknown as HarnessWindow;
    w.__posted = [];
    (w as unknown as { vscode: unknown }).vscode = {
      postMessage: (msg: PostedMessage) => w.__posted.push(msg),
    };
  });
  await page.goto("/syntax-roundtrip.html");
  await page.waitForFunction(
    () => (window as unknown as HarnessWindow).editorAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
  await page.evaluate(() => {
    (window as unknown as HarnessWindow).editorAPI?.setMarkdown(
      "```d2\nx -> y\n```\n",
    );
  });
  const request = await page.waitForFunction(() => {
    const list = (window as unknown as HarnessWindow).__posted;
    return list.find((m) => m.type === "cliDiagramRender") ?? null;
  });
  const posted = (await request.jsonValue()) as PostedMessage;
  await page.evaluate((requestId) => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: "cliDiagramRendered",
          requestId,
          result: {
            ok: false,
            error: {
              code: "not-installed",
              message: "D2 CLI is not installed",
              reason: "d2 was not found on PATH",
              diagnostics: [],
              formatId: "d2",
              cliName: "D2",
              docsUrl: "https://d2lang.com/tour/install",
            },
          },
        },
      }),
    );
  }, posted.requestId);
  const card = page.locator(".ProseMirror .d2-split-wrapper").first();
  await expect(card).toHaveAttribute("data-state", "error");
  await expect(
    card.getByRole("button", { name: "Open download page" }),
  ).toBeVisible();
  await expect(card.getByRole("button", { name: "Check again" })).toBeVisible();
  await shot(page, "cli-error-download");
});
