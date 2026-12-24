/**
 * Spec 203 browser acceptance: add a comment from a selection and from the
 * block menu, then drive the Review tab (list, Jump, Edit, Resolve, count,
 * Copy agent prompt) and keyboard-operate a marker.
 */
import { test, expect, type Page } from "@playwright/test";

interface API {
  isReady(): boolean;
  setMarkdown(md: string): void;
  getMarkdown(): string;
  selectText(needle: string): void;
  setCaret(needle: string): void;
  openInsertMenu(): void;
  getSelection(): {
    type: string;
    from: number;
    node: string | null;
    inComment: boolean;
  };
  postedTypes(): string[];
  postedMessages(): Array<Record<string, unknown>>;
  refreshReview(): void;
}

type W = Window & { reviewAPI?: API };

const FIXTURE = [
  "# Release plan",
  "",
  "The release ships on March 3.",
  "",
  "%% Priya: This table needs a source. %%",
  "",
].join("\n");

async function open(page: Page): Promise<void> {
  await page.goto("/review-comments.html");
  await page.waitForFunction(
    () => (window as W).reviewAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
  await page.evaluate(
    (md) => (window as W).reviewAPI?.setMarkdown(md),
    FIXTURE,
  );
}

const getMarkdown = (page: Page) =>
  page.evaluate(() => (window as W).reviewAPI?.getMarkdown() ?? "");

async function addCommentViaMenu(
  page: Page,
  author: string,
  comment: string,
): Promise<void> {
  await page.evaluate(() => (window as W).reviewAPI?.openInsertMenu());
  const menu = page.locator(".ui-block-menu");
  await expect(menu).toBeVisible();
  await menu.locator(".ui-block-menu-input").fill("review");
  const item = menu.locator('[role="option"]', {
    hasText: "Add review comment",
  });
  await expect(item).toBeVisible();
  await item.click();
  const dialog = page.locator("dialog.ui-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Author").fill(author);
  await dialog.getByLabel("Comment").fill(comment);
  await dialog.getByRole("button", { name: "Add comment" }).click();
  await expect(dialog).toBeHidden();
}

test.describe("review comments", () => {
  test("add from selection and block menu, then drive the Review tab", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page);

    // Add inline from a selection.
    await page.evaluate(() =>
      (window as W).reviewAPI?.selectText("ships on March 3."),
    );
    await addCommentViaMenu(page, "Dana", "Confirm the date.");
    let md = await getMarkdown(page);
    expect(md).toContain("%% Dana: Confirm the date. %%");
    expect(md).toContain(
      "The release ships on March 3. %% Dana: Confirm the date. %%",
    );

    // Add block from the block menu with a caret.
    await page.evaluate(() =>
      (window as W).reviewAPI?.setCaret("The release ships"),
    );
    await addCommentViaMenu(page, "Sam", "Add a release owner.");
    md = await getMarkdown(page);
    expect(md).toContain("%% Sam: Add a release owner. %%");

    // Review tab lists every comment in document order.
    const cards = page.locator(".ui-review-card");
    await expect(cards).toHaveCount(3);
    await expect(cards.locator(".ui-review-card-author")).toHaveText([
      "Dana",
      "Sam",
      "Priya",
    ]);
    await expect(page.locator(".ui-review-count")).toHaveText("3");
    await expect(cards.nth(0).locator(".ui-review-card-context")).toContainText(
      "The release ships on March 3.",
    );

    // Jump selects the comment node.
    await cards.nth(0).getByRole("button", { name: "Jump" }).click();
    const selection = await page.evaluate(() =>
      (window as W).reviewAPI?.getSelection(),
    );
    expect(selection).toMatchObject({ inComment: true });

    // Edit changes the marker and the saved text.
    await cards.nth(0).getByRole("button", { name: "Edit" }).click();
    const editDialog = page.locator("dialog.ui-dialog");
    await expect(editDialog).toBeVisible();
    await editDialog.getByLabel("Comment").fill("Confirm the release date.");
    await editDialog.getByRole("button", { name: "Save" }).click();
    await expect(editDialog).toBeHidden();
    md = await getMarkdown(page);
    expect(md).toContain("%% Dana: Confirm the release date. %%");
    await expect(
      page.locator('[data-obsidian-comment="inline"]').first(),
    ).toHaveAttribute("aria-label", "Dana: Confirm the release date.");

    // Resolve removes the comment and drops the count.
    await cards
      .filter({ hasText: "Add a release owner." })
      .getByRole("button", { name: "Resolve" })
      .click();
    await expect(cards).toHaveCount(2);
    await expect(page.locator(".ui-review-count")).toHaveText("2");
    await expect(cards.locator(".ui-review-card-author")).toHaveText([
      "Dana",
      "Priya",
    ]);
    md = await getMarkdown(page);
    expect(md).not.toContain("Add a release owner.");

    // Copy agent prompt puts the handoff prompt on the clipboard.
    await page.getByRole("button", { name: "Copy agent prompt" }).click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain(
      'Action the review comments in "docs/release-plan.md".',
    );
    expect(copied).toContain("flow comments docs/release-plan.md");

    // Markers are focusable and open the edit form from the keyboard.
    const marker = page.locator('[data-obsidian-comment="inline"]').first();
    await expect(marker).toHaveAttribute("tabindex", "0");
    await expect(marker).toHaveAttribute("role", "button");
    await marker.focus();
    await page.keyboard.press("Enter");
    const keyboardDialog = page.locator("dialog.ui-dialog");
    await expect(keyboardDialog).toBeVisible();
    await expect(keyboardDialog).toContainText("Edit review comment");
    await page.keyboard.press("Escape");
    await expect(keyboardDialog).toBeHidden();
  });

  test("empty state when there are no comments", async ({ page }) => {
    await open(page);
    await page.evaluate(() =>
      (window as W).reviewAPI?.setMarkdown("# Plain\n\nText.\n"),
    );
    await page.evaluate(() => (window as W).reviewAPI?.refreshReview?.());
    await expect(page.locator(".ui-review-card")).toHaveCount(0);
    await expect(page.locator(".ui-empty-state")).toBeVisible();
    await expect(page.locator(".ui-review-count")).toHaveText("0");
  });
});
