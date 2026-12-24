/**
 * Code block toolbar and callout properties card in a real browser (spec 125
 * WP-E, spec 148 item 1).
 *
 * Uses syntax-roundtrip.html, which mounts the PRODUCTION extension list and
 * save pipeline. Jest covers the rules and each control; this checks what
 * jsdom cannot: every control works with a REAL mouse click (locator.click(),
 * never fill or selectOption alone, because a real mousedown moves focus and
 * used to hide the card before the click landed), the card is placed beside
 * the block without covering its text, and a code block has exactly one panel.
 * Saved Markdown is the production output.
 */

import { test, expect, Page } from "@playwright/test";

interface SyntaxRoundtripAPI {
  isReady(): boolean;
  setMarkdown(md: string): void;
  getMarkdown(): string;
}

type HarnessWindow = Window & { editorAPI?: SyntaxRoundtripAPI };

const PAGE = "/syntax-roundtrip.html";

async function open(page: Page, md: string): Promise<void> {
  await page.goto(PAGE);
  await page.waitForFunction(
    () => (window as HarnessWindow).editorAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
  await page.evaluate(
    (content) => (window as HarnessWindow).editorAPI?.setMarkdown(content),
    md,
  );
}

const markdown = (page: Page) =>
  page.evaluate(() => (window as HarnessWindow).editorAPI?.getMarkdown() ?? "");

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

const CODE = [
  "Intro paragraph.",
  "",
  "```typescript",
  "const answer = 42;",
  "```",
  "",
  "Outro paragraph.",
].join("\n");

const CALLOUT = [
  "Intro.",
  "",
  "> [!NOTE]",
  "> Remember this.",
  "",
  "Outro.",
].join("\n");

const CARD = ".ui-block-card";
const TOOLBAR = ".code-block-ui .ui-embed-card-toolbar";
const LANGUAGE = ".code-block-ui-language input";

test.describe("code block: one panel, every control with a real click", () => {
  test("shows only the block's own toolbar, never the floating card", async ({
    page,
  }) => {
    await open(page, CODE);
    await page.locator(".code-block-ui-pre code").click();

    await expect(page.locator(TOOLBAR)).toBeVisible();
    await expect(page.locator(LANGUAGE)).toHaveValue("TypeScript");
    await expect(page.locator(CARD)).toHaveCount(0);
    await expect(
      page.locator('[data-testid="block-properties-card"]'),
    ).toHaveCount(0);

    // Alt+Enter must not open a second panel either.
    await page.keyboard.press("Alt+Enter");
    await expect(page.locator(CARD)).toHaveCount(0);
    await expect(page.locator(TOOLBAR)).toHaveCount(1);
  });

  test("language: click the select, click an option; the toolbar stays", async ({
    page,
  }) => {
    await open(page, CODE);
    await page.locator(".code-block-ui-pre code").click();

    await page.locator(LANGUAGE).click();
    const option = page.getByRole("option", { name: "Python" });
    // The list floats above the block (top layer), so it is not clipped by it.
    await expect(option).toBeVisible();
    await option.click();

    await expect(page.locator(LANGUAGE)).toHaveValue("Python");
    expect(await markdown(page)).toContain(
      "```python\nconst answer = 42;\n```",
    );
    await expect(page.locator(TOOLBAR)).toBeVisible();
    await expect(page.locator(CARD)).toHaveCount(0);

    // Back to no language through the same controls.
    await page.locator(LANGUAGE).click();
    await page.getByRole("option", { name: "Plain text" }).click();
    expect(await markdown(page)).toContain("```\nconst answer = 42;\n```");
  });

  test("language: typing in the select filters the list", async ({ page }) => {
    await open(page, CODE);
    await page.locator(".code-block-ui-pre code").click();
    await page.locator(LANGUAGE).click();
    await page.keyboard.type("rus");
    await expect(page.getByRole("option")).toHaveCount(1);
    await page.getByRole("option", { name: "Rust" }).click();
    expect(await markdown(page)).toContain("```rust\nconst answer = 42;\n```");
  });

  test("wrap: click toggles the setting and the pressed state", async ({
    page,
  }) => {
    await open(page, CODE);
    await page.locator(".code-block-ui-pre code").click();
    const wrap = page.locator(`${TOOLBAR} [data-action="wrap"]`);
    await expect(wrap).toHaveAttribute("aria-pressed", "true");

    await wrap.click();
    await expect(wrap).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("html")).toHaveAttribute(
      "data-code-block-wrap",
      "disabled",
    );
    await expect(page.locator(TOOLBAR)).toBeVisible();

    await wrap.click();
    await expect(wrap).toHaveAttribute("aria-pressed", "true");
    expect(await markdown(page)).toContain(
      "```typescript\nconst answer = 42;\n```",
    );
  });

  test("copy: click copies the block's text", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page, CODE);
    await page.locator(".code-block-ui-pre code").click();

    const copy = page.locator(`${TOOLBAR} [data-action="copy"]`);
    await copy.click();
    await expect(copy).toHaveAttribute("aria-label", "Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      "const answer = 42;",
    );
  });

  test("turn into paragraph: click unwraps the block and keeps the text", async ({
    page,
  }) => {
    await open(page, CODE);
    await page.locator(".code-block-ui-pre code").click();

    await page.locator(`${TOOLBAR} [data-action="unwrap"]`).click();
    await expect(page.locator(".code-block-ui")).toHaveCount(0);
    expect((await markdown(page)).trim()).toBe(
      "Intro paragraph.\n\nconst answer = 42;\n\nOutro paragraph.",
    );
    await expect(page.locator(".ProseMirror")).toBeFocused();
  });

  test("Alt+Enter focuses the language select even without hover; Escape returns to the text", async ({
    page,
  }) => {
    await open(page, CODE);
    await page.locator(".code-block-ui-pre code").click();
    // The editor reads the click's selection on the next frame.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(resolve)),
    );
    await page.mouse.move(0, 0);

    await page.keyboard.press("Alt+Enter");
    await expect(page.locator(LANGUAGE)).toBeFocused();
    await expect(page.locator(TOOLBAR)).toBeVisible();

    await page.keyboard.type("pyth");
    await page.keyboard.press("Enter");
    expect(await markdown(page)).toContain(
      "```python\nconst answer = 42;\n```",
    );

    await page.keyboard.press("Escape");
    await expect(page.locator(".ProseMirror")).toBeFocused();
    await expect(page.locator(CARD)).toHaveCount(0);
  });
});

test.describe("callout card: every control with a real click", () => {
  test("shows beside the callout without covering its text", async ({
    page,
  }) => {
    await open(page, CALLOUT);
    const card = page.locator(CARD);
    await expect(card).toBeHidden();

    await page.locator(".github-alert-content p").click();
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute("aria-label", "Callout properties");

    const cardBox = await card.boundingBox();
    const textBox = await page.locator(".github-alert-content").boundingBox();
    expect(overlaps(cardBox!, textBox!)).toBe(false);

    await page.locator("p", { hasText: "Outro" }).click();
    await expect(card).toBeHidden();
  });

  test("hides while typing and returns when the cursor moves", async ({
    page,
  }) => {
    await open(page, CALLOUT);
    const card = page.locator(CARD);
    await page.locator(".github-alert-content p").click();
    await expect(card).toBeVisible();

    await page.keyboard.type("x");
    await expect(card).toBeHidden();

    await page.keyboard.press("ArrowLeft");
    await expect(card).toBeVisible();
  });

  test("a click on the Type field and on the card's padding keeps the card", async ({
    page,
  }) => {
    await open(page, CALLOUT);
    const card = page.locator(CARD);
    await page.locator(".github-alert-content p").click();
    await expect(card).toBeVisible();

    await card.click({ position: { x: 3, y: 3 } });
    await expect(card).toBeVisible();

    const type = card.locator('[data-role="type"]');
    await type.click();
    await expect(card).toBeVisible();
    // The native list is not scriptable; choose through the field itself.
    await type.selectOption("WARNING");
    await expect(page.locator(".github-alert-label")).toHaveText("Warning");
    expect((await markdown(page)).trim()).toBe(
      "Intro.\n\n> [!WARNING]\n> Remember this.\n\nOutro.",
    );
    await expect(card).toBeVisible();
  });

  test("Turn into paragraph: click unwraps the callout and keeps the text", async ({
    page,
  }) => {
    await open(page, CALLOUT);
    const card = page.locator(CARD);
    await page.locator(".github-alert-content p").click();
    await expect(card).toBeVisible();

    await card.locator('[data-role="remove"]').click();
    await expect(page.locator(".github-alert")).toHaveCount(0);
    expect((await markdown(page)).trim()).toBe(
      "Intro.\n\nRemember this.\n\nOutro.",
    );
    await expect(card).toBeHidden();
  });

  test("the More chip opens the card with focus in the Type field; Escape returns to the text", async ({
    page,
  }) => {
    await open(page, CALLOUT);
    const card = page.locator(CARD);
    await page.locator("p", { hasText: "Outro" }).click();
    await expect(card).toBeHidden();

    await page.locator(".github-alert-properties").click();
    await expect(card).toBeVisible();
    await expect(card.locator('[data-role="type"]')).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(card).toBeHidden();
    await expect(page.locator(".ProseMirror")).toBeFocused();
  });

  test("Alt+Enter opens the card with focus in the Type field", async ({
    page,
  }) => {
    await open(page, CALLOUT);
    const card = page.locator(CARD);
    await page.locator(".github-alert-content p").click();
    await expect(card).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(card).toBeHidden();

    await page.keyboard.press("Alt+Enter");
    await expect(card).toBeVisible();
    await expect(card.locator('[data-role="type"]')).toBeFocused();
  });
});
