/**
 * Playwright: embed preview card (spec 125 WP-C1; UX review P-27/P-28, 6.9).
 *
 * Real Chromium + real mermaid + the compiled editor CSS: the hover toolbar
 * appears on hover, Edit opens the split source/preview editor in place,
 * a parse error shows a readable error card with the line number, the live
 * preview recovers once fixed, and Apply to note writes the new fence.
 *
 * Runs against syntax-roundtrip.html (production extension list and save
 * pipeline; see harness/syntax-roundtrip-harness.ts).
 */

import { test, expect, Page } from "@playwright/test";

interface HarnessAPI {
  isReady(): boolean;
  setMarkdown(md: string): void;
  getMarkdown(): string;
}

type HarnessWindow = Window & { editorAPI?: HarnessAPI };

async function setMarkdown(page: Page, md: string) {
  await page.evaluate((content: string) => {
    (window as HarnessWindow).editorAPI?.setMarkdown(content);
  }, md);
}

async function getMarkdown(page: Page): Promise<string> {
  return page.evaluate(
    () => (window as HarnessWindow).editorAPI?.getMarkdown() ?? "",
  );
}

test.beforeEach(async ({ page }) => {
  await page.goto("/syntax-roundtrip.html");
  await page.waitForFunction(
    () => (window as HarnessWindow).editorAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
});

test("@smoke mermaid card: hover toolbar, in-place split editor, error card, Apply to note", async ({
  page,
}) => {
  await setMarkdown(page, "```mermaid\ngraph TD\n  A-->B\n```\n");
  const card = page.locator(".ProseMirror .mermaid-split-wrapper").first();
  await expect(card.locator(".mermaid-render-block svg")).toBeVisible({
    timeout: 10_000,
  });

  const toolbar = card.locator(".ui-embed-card-toolbar");
  await expect(toolbar).toBeHidden();
  await card.hover();
  await expect(toolbar).toBeVisible();

  // Spec 170: the primary button opens the viewer tab; editing is More → Edit inline.
  await card.locator('[data-action="more"]').click();
  await page.locator('.ui-menu [data-id="edit-inline"]').click();
  const source = card.locator("textarea.mermaid-source-editor");
  await expect(source).toBeVisible();
  await expect(source).toBeFocused();
  // Editing stays in the WYSIWYG editor: the card is still in the document.
  await expect(card).toHaveAttribute("data-state", "edit");
  await expect(card.locator(".ui-embed-card-live svg")).toBeVisible();
  // The validity pill only shows after validation; hidden must win over its
  // inline-flex display rule in the real compiled CSS.
  const status = card.locator(".text-diagram-status");
  await expect(status).toBeVisible();
  expect(
    await status.evaluate((el) => {
      (el as HTMLElement).hidden = true;
      const display = getComputedStyle(el).display;
      (el as HTMLElement).hidden = false;
      return display;
    }),
  ).toBe("none");

  // Break it: the live pane shows an error card with the parser line.
  await source.fill("graph TD\n  A-->\n");
  const reason = card.locator(".ui-embed-card-live .ui-inline-error-reason");
  await expect(reason).toContainText(/Line \d+/, { timeout: 5_000 });
  await expect(card.locator(".ui-embed-card-live img")).toHaveCount(0);

  // Fix it: the live preview recovers.
  await source.fill("graph LR\n  X-->Y");
  await expect(card.locator(".ui-embed-card-live svg")).toBeVisible({
    timeout: 5_000,
  });
  await expect(
    card.locator(".ui-embed-card-live .ui-inline-error"),
  ).toHaveCount(0);

  await card.getByRole("button", { name: "Apply to note" }).click();
  await expect(card).not.toHaveAttribute("data-state", "edit");
  await expect(card.locator(".mermaid-render-block svg")).toBeVisible();
  expect((await getMarkdown(page)).trim()).toBe(
    "```mermaid\ngraph LR\n  X-->Y\n```",
  );
});

test("mermaid card: Cancel restores, Escape cancels", async ({ page }) => {
  const md = "```mermaid\ngraph TD\n  A-->B\n```\n";
  await setMarkdown(page, md);
  const before = await getMarkdown(page);
  const card = page.locator(".ProseMirror .mermaid-split-wrapper").first();
  await expect(card.locator(".mermaid-render-block svg")).toBeVisible({
    timeout: 10_000,
  });

  // Spec 170: double-click opens the viewer tab; editing is More → Edit inline.
  const editInline = async () => {
    await card.hover();
    await card.locator('[data-action="more"]').click();
    await page.locator('.ui-menu [data-id="edit-inline"]').click();
  };
  await editInline();
  const source = card.locator("textarea.mermaid-source-editor");
  await source.fill("graph LR\n  Q-->R");
  await card.getByRole("button", { name: "Cancel" }).click();
  await expect(source).toHaveCount(0);
  expect(await getMarkdown(page)).toBe(before);

  await editInline();
  await source.fill("graph LR\n  Q-->R");
  await source.press("Escape");
  await expect(source).toHaveCount(0);
  expect(await getMarkdown(page)).toBe(before);
});

test("mermaid card: a broken diagram shows a readable error card, not raw text", async ({
  page,
}) => {
  await setMarkdown(
    page,
    "```mermaid\ngraph TD\n  A-->\n  <img src=x onerror=alert(1)>\n```\n",
  );
  const card = page.locator(".ProseMirror .mermaid-split-wrapper").first();
  await expect(card).toHaveAttribute("data-state", "error", {
    timeout: 10_000,
  });
  await expect(card.locator(".ui-inline-error-title")).toHaveText(
    "Mermaid could not render this diagram",
  );
  await expect(card.locator(".ui-inline-error-reason")).toContainText(
    /Line \d+/,
  );
  await expect(card.locator("img")).toHaveCount(0);
  await expect(card).not.toContainText("Diagram Error");

  // The hover toolbar must not cover the error card's Edit diagram action.
  await card.hover();
  const toolbar = card.locator(".ui-embed-card-toolbar");
  await expect(toolbar).toBeVisible();
  const edit = card.getByRole("button", { name: "Edit diagram" });
  const editBox = await edit.boundingBox();
  const toolbarBox = await toolbar.boundingBox();
  expect(editBox).not.toBeNull();
  expect(toolbarBox).not.toBeNull();
  expect(editBox!.y).toBeGreaterThanOrEqual(toolbarBox!.y + toolbarBox!.height);
  await edit.click();
  await expect(card).toHaveAttribute("data-state", "edit");
});
