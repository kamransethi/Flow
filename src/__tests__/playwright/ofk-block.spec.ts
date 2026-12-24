/**
 * Playwright: OpenFlowKit block (spec 168 US1). The harness has no extension
 * host, so a stub `window.vscode` answers OFK_RENDER like the host handler:
 * an SVG for good source, a per-line problem for source containing "BAD",
 * two views when the source mentions "VIEWS", and an SVG-data icon image
 * (as the engine draws `aws/lambda`) when it mentions "ICON".
 */

import { test, expect, Page } from "@playwright/test";

interface HarnessAPI {
  isReady(): boolean;
  setMarkdown(md: string): void;
  getMarkdown(): string;
}
type HarnessWindow = Window & { editorAPI?: HarnessAPI };

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40" width="120" height="40"><rect width="120" height="40" fill="none" stroke="currentColor"/></svg>';

const setMarkdown = (page: Page, md: string) =>
  page.evaluate((c: string) => {
    (window as HarnessWindow).editorAPI?.setMarkdown(c);
  }, md);
const getMarkdown = (page: Page) =>
  page.evaluate(() => (window as HarnessWindow).editorAPI?.getMarkdown() ?? "");

test.beforeEach(async ({ page }) => {
  await page.addInitScript((svg: string) => {
    (window as unknown as { vscode: unknown }).vscode = {
      postMessage(msg: {
        type: string;
        requestId?: string;
        source?: string;
        view?: string | null;
      }) {
        if (msg.type !== "ofkRender") return;
        const source = msg.source ?? "";
        const bad = source.includes("BAD");
        const views = source.includes("VIEWS") ? ["One", "Two"] : [];
        const icon = source.includes("ICON")
          ? svg.replace(
              "</svg>",
              '<image href="data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%201%201%22%3E%3Crect%20width%3D%221%22%20height%3D%221%22%20fill%3D%22red%22%2F%3E%3C%2Fsvg%3E" x="4" y="4" width="16" height="16"/></svg>',
            )
          : svg;
        const result = {
          svg: bad ? null : icon,
          family: "flowchart",
          views,
          view: views.length ? (msg.view ?? views[0]) : null,
          problems: bad
            ? [
                {
                  line: 2,
                  col: 1,
                  severity: "error",
                  code: "E001",
                  message: "unknown edge",
                },
              ]
            : [],
        };
        setTimeout(
          () =>
            window.postMessage(
              { type: "ofkRendered", requestId: msg.requestId, result },
              "*",
            ),
          0,
        );
      },
    };
  }, SVG);
  await page.goto("/syntax-roundtrip.html");
  await page.waitForFunction(
    () => (window as HarnessWindow).editorAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
});

test("@smoke ofk card renders, edits and errors; untouched save is byte-identical", async ({
  page,
}) => {
  const md = '# T\n\n```ofk view="Main"\na -> b\n```\n';
  await setMarkdown(page, md);
  const card = page.locator(".ProseMirror .ofk-split-wrapper").first();
  await expect(card.locator(".ofk-render-block svg")).toBeVisible({
    timeout: 10_000,
  });
  expect(await getMarkdown(page)).toBe(md);

  await card.hover();
  // Spec 170: the primary button opens the viewer tab; editing is More → Edit inline.
  await card.locator('[data-action="more"]').click();
  await page.locator('.ui-menu [data-id="edit-inline"]').click();
  const source = card.locator("textarea.ofk-source-editor");
  await expect(source).toBeVisible();
  await source.fill("a -> b\nBAD");
  await expect(
    card.locator(".ui-embed-card-live .ui-inline-error-reason"),
  ).toContainText("Line 2: unknown edge", { timeout: 5_000 });
  await source.fill("a -> b\nb -> c");
  await expect(card.locator(".ui-embed-card-live svg")).toBeVisible({
    timeout: 5_000,
  });
  await card.getByRole("button", { name: "Apply to note" }).click();
  expect(await getMarkdown(page)).toBe(
    '# T\n\n```ofk view="Main"\na -> b\nb -> c\n```\n',
  );
});

test("@smoke ofk card keeps svg icons; dragging in the source selects text", async ({
  page,
}) => {
  const md = "# T\n\n```ofk\nICON client -> server\n```\n\nAfter\n";
  await setMarkdown(page, md);
  const card = page.locator(".ProseMirror .ofk-split-wrapper").first();
  // The engine draws icons as <image href="data:image/svg+xml,…">.
  await expect(card.locator(".ofk-render-block svg image")).toHaveAttribute(
    "href",
    /^data:image\/svg\+xml/,
    { timeout: 10_000 },
  );

  await card.hover();
  await card.locator('[data-action="more"]').click();
  await page.locator('.ui-menu [data-id="edit-inline"]').click();
  const source = card.locator("textarea.ofk-source-editor");
  await expect(source).toBeVisible();
  await source.fill("client -> server\nserver -> store\nstore -> disk");
  // A drag that starts (and is not cancelled) would move the whole card.
  await page.evaluate(() => {
    const w = window as unknown as { cardDrags: number };
    w.cardDrags = 0;
    document.addEventListener("dragstart", (e) => {
      if (!e.defaultPrevented) w.cardDrags++;
    });
  });
  expect(
    await card.evaluate((el) => el.closest("[draggable='true']") === null),
  ).toBe(true);
  const box = (await source.boundingBox())!;
  await page.mouse.move(box.x + 8, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 40, { steps: 8 });
  await page.mouse.move(box.x + box.width - 10, box.y + 50, { steps: 8 });
  await page.mouse.up();

  const selected = await source.evaluate(
    (el: HTMLTextAreaElement) => el.selectionEnd - el.selectionStart,
  );
  expect(selected).toBeGreaterThan(0);
  expect(
    await page.evaluate(
      () => (window as unknown as { cardDrags: number }).cardDrags,
    ),
  ).toBe(0);
  await expect(source).toBeVisible();
  expect(await getMarkdown(page)).toBe(md);
});

test("@smoke ofk view picker persists the chosen view in the fence", async ({
  page,
}) => {
  await setMarkdown(page, "```ofk\nVIEWS\n```\n");
  const card = page.locator(".ProseMirror .ofk-split-wrapper").first();
  const picker = card.locator("select.ofk-view-picker, .ofk-view-picker");
  await expect(picker).toBeVisible({ timeout: 10_000 });
  await picker.selectOption("Two");
  await expect.poll(() => getMarkdown(page)).toContain('```ofk view="Two"');
});
