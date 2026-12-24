/**
 * Playwright: OpenFlowKit conversions (spec 168 US5). The harness has no
 * extension host, so a stub `window.vscode` answers like `ofkHandler`:
 * OFK_CONVERT_MERMAID returns DSL with one loss (or "unsupported" when the
 * Mermaid source mentions "pie"), OFK_TO_DRAWING returns an Excalidraw scene,
 * OFK_RENDER returns an SVG. The harness records `linkedContent:createFile`
 * (the .ofk backup) in `window.__createdFiles`.
 */

import { test, expect, Page } from "@playwright/test";

interface HarnessAPI {
  isReady(): boolean;
  setMarkdown(md: string): void;
  getMarkdown(): string;
}
type HarnessWindow = Window & {
  editorAPI?: HarnessAPI;
  __createdFiles?: Record<string, unknown>[];
};

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40" width="120" height="40"><rect width="120" height="40" fill="none" stroke="currentColor"/></svg>';
const SCENE = JSON.stringify({
  type: "excalidraw",
  version: 2,
  source: "flow-ofk",
  elements: [],
  appState: {},
  files: {},
});

const setMarkdown = (page: Page, md: string) =>
  page.evaluate((c: string) => {
    (window as HarnessWindow).editorAPI?.setMarkdown(c);
  }, md);
const getMarkdown = (page: Page) =>
  page.evaluate(() => (window as HarnessWindow).editorAPI?.getMarkdown() ?? "");
const createdFiles = (page: Page) =>
  page.evaluate(() => (window as HarnessWindow).__createdFiles ?? []);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    ({ svg, scene }: { svg: string; scene: string }) => {
      const w = window as unknown as { vscode: unknown };
      const reply = (msg: Record<string, unknown>) =>
        setTimeout(() => window.postMessage(msg, "*"), 0);
      w.vscode = {
        postMessage(msg: {
          type: string;
          requestId?: string;
          source?: string;
        }) {
          const source = msg.source ?? "";
          if (msg.type === "ofkRender") {
            reply({
              type: "ofkRendered",
              requestId: msg.requestId,
              result: {
                svg,
                family: "flowchart",
                views: [],
                view: null,
                problems: [],
              },
            });
          } else if (msg.type === "ofkConvertMermaid") {
            const unsupported = source.includes("pie");
            reply({
              type: "ofkConverted",
              requestId: msg.requestId,
              conversion: unsupported
                ? {
                    ok: false,
                    losses: [],
                    message: "Pie charts are not supported",
                  }
                : {
                    ok: true,
                    dsl: "flowchart\nA -> B\n",
                    losses: [{ line: 3, message: "click handler dropped" }],
                  },
            });
          } else if (msg.type === "ofkToDrawing") {
            reply({ type: "ofkDrawingScene", requestId: msg.requestId, scene });
          }
        },
      };
    },
    { svg: SVG, scene: SCENE },
  );
  await page.goto("/syntax-roundtrip.html");
  await page.waitForFunction(
    () => (window as HarnessWindow).editorAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
});

async function chooseMore(page: Page, wrapper: string, label: string) {
  const card = page.locator(`.ProseMirror ${wrapper}`).first();
  await expect(card).toBeVisible({ timeout: 10_000 });
  await card.hover();
  await card.locator('[data-action="more"]').click();
  await page.getByRole("menuitem", { name: label }).click();
}

test("@smoke Mermaid converts to OpenFlowKit after the losses dialog", async ({
  page,
}) => {
  await setMarkdown(page, "# T\n\n```mermaid\nflowchart TD\n  A --> B\n```\n");
  await chooseMore(page, ".mermaid-split-wrapper", "Convert to OpenFlowKit…");

  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Line 3: click handler dropped");
  await dialog.getByRole("button", { name: "Convert to OpenFlowKit" }).click();

  await expect
    .poll(() => getMarkdown(page))
    .toBe("# T\n\n```ofk\nflowchart\nA -> B\n```\n");
  await expect(
    page.locator(".ProseMirror .ofk-split-wrapper .ofk-render-block svg"),
  ).toBeVisible({ timeout: 10_000 });
});

test("@smoke unsupported Mermaid shows a notice and changes nothing", async ({
  page,
}) => {
  const md = '```mermaid\npie\n  "A": 1\n```\n';
  await setMarkdown(page, md);
  await chooseMore(page, ".mermaid-split-wrapper", "Convert to OpenFlowKit…");
  await expect(page.getByRole("dialog")).toContainText(
    "Pie charts are not supported",
  );
  expect(await getMarkdown(page)).toBe(md);
});

test("@smoke OpenFlowKit converts to a drawing and backs up the source", async ({
  page,
}) => {
  await setMarkdown(page, "# T\n\n```ofk\na -> b\n```\n");
  await chooseMore(page, ".ofk-split-wrapper", "Convert to drawing…");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Convert to drawing" })
    .click();

  await expect.poll(() => getMarkdown(page)).not.toContain("```ofk");
  expect(await getMarkdown(page)).toContain('"source":"flow-ofk"');

  const [backup] = await createdFiles(page);
  expect(backup).toMatchObject({ format: "ofk", content: "a -> b" });
  expect(String(backup?.filename)).toMatch(/-ofk-\d+\.ofk$/);
});

test("@smoke OpenFlowKit card offers Edit on canvas (spec 174 P4)", async ({
  page,
}) => {
  await setMarkdown(page, "# T\n\n```ofk\na -> b\n```\n");
  const card = page.locator(".ProseMirror .ofk-split-wrapper").first();
  await expect(card).toBeVisible({ timeout: 10_000 });
  await card.hover();
  await card.locator('[data-action="more"]').click();
  await expect(
    page.getByRole("menuitem", { name: "Edit on canvas" }),
  ).toBeVisible();
});
