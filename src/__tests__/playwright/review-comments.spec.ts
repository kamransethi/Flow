/**
 * Spec 203 browser acceptance: add a comment from a selection and from the
 * block menu, then drive the Review tab (list, Jump, Edit, Resolve, count,
 * Copy agent prompt) and keyboard-operate a marker.
 */
import * as fs from "fs";
import * as path from "path";
import { test, expect, type Page } from "@playwright/test";

interface API {
  isReady(): boolean;
  setMarkdown(md: string): void;
  getMarkdown(): string;
  selectText(needle: string): void;
  setCaret(needle: string): void;
  focusEnd(): void;
  setTheme(theme: "light" | "dark"): void;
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

  test("slash /comme replaces its paragraph, saves the first author and prefills the next composer", async ({
    page,
  }) => {
    await page.goto("/review-comments.html");
    await page.waitForFunction(
      () => (window as W).reviewAPI?.isReady() === true,
      undefined,
      { timeout: 10_000 },
    );
    await page.evaluate(() => {
      (window as W).reviewAPI?.setMarkdown("# Website Redesign\n\n");
      (window as W).reviewAPI?.focusEnd();
    });
    await page.keyboard.type("/comme");
    const menu = page.locator(".slash-command-menu");
    await expect(menu).toBeVisible();
    const item = menu.locator(".slash-command-item", {
      hasText: "Add review comment",
    });
    await expect(item).toBeVisible();
    await item.click();
    const dialog = page.locator("dialog.ui-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Author")).toHaveValue("");
    await dialog.getByLabel("Author").fill("Dana Scully");
    await dialog.getByLabel("Comment").fill("Confirm the launch date.");
    await dialog.getByRole("button", { name: "Add comment" }).click();
    await expect(dialog).toBeHidden();

    const md = await getMarkdown(page);
    expect(md).not.toContain("/comme");
    expect(md).toContain("%% Dana Scully: Confirm the launch date. %%");
    expect(md.trim()).toBe(
      "# Website Redesign\n\n%% Dana Scully: Confirm the launch date. %%",
    );
    const posted = await page.evaluate(
      () => (window as W).reviewAPI?.postedMessages() ?? [],
    );
    expect(posted).toContainEqual({
      type: "updateSetting",
      key: "review.commentAuthor",
      value: "Dana Scully",
    });

    // Second composer is prefilled from the local author, and cancelling still
    // consumes the slash trigger.
    await page.evaluate(() => {
      (window as W).reviewAPI?.focusEnd();
    });
    await page.keyboard.type("/comme");
    await expect(menu).toBeVisible();
    await menu
      .locator(".slash-command-item", { hasText: "Add review comment" })
      .click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Author")).toHaveValue("Dana Scully");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    const afterCancel = await getMarkdown(page);
    expect(afterCancel).not.toContain("/comme");
    expect(afterCancel).toContain(
      "%% Dana Scully: Confirm the launch date. %%",
    );
  });

  test("slash /ad at paragraph start before existing text opens the menu and leaves no residue", async ({
    page,
  }) => {
    // Mac hand-test escape (2026-12-29, RC 2026.12.2902): caret at the
    // start of the Sample paragraph, typing /ad showed no menu and left
    // the /ad in the document; the comment (Kam: Sample) could only be
    // added another way, with the residue still visible.
    await page.goto("/review-comments.html");
    await page.waitForFunction(
      () => (window as W).reviewAPI?.isReady() === true,
      undefined,
      { timeout: 10_000 },
    );
    await page.evaluate(() => {
      (window as W).reviewAPI?.setMarkdown(
        "# Heading\n\nSample paragraph text.\n",
      );
      (window as W).reviewAPI?.setCaret("Sample paragraph");
    });
    await page.keyboard.type("/ad");
    const menu = page.locator(".slash-command-menu");
    await expect(menu).toBeVisible();
    const item = menu.locator(".slash-command-item", {
      hasText: "Add review comment",
    });
    await expect(item).toBeVisible();
    await item.click();
    const dialog = page.locator("dialog.ui-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Author").fill("Kam");
    await dialog.getByLabel("Comment").fill("Sample");
    await dialog.getByRole("button", { name: "Add comment" }).click();
    await expect(dialog).toBeHidden();

    const md = await getMarkdown(page);
    expect(md).not.toContain("/ad");
    expect(md).toContain("Sample paragraph text.");
    expect(md).toContain("%% Kam: Sample %%");

    // Same entry mid-paragraph: after a space, before existing text.
    await page.evaluate(() => {
      (window as W).reviewAPI?.setMarkdown(
        "# Heading\n\nSample paragraph text.\n",
      );
      (window as W).reviewAPI?.setCaret("paragraph");
    });
    await page.keyboard.type("/ad");
    await expect(menu).toBeVisible();
    await menu
      .locator(".slash-command-item", { hasText: "Add review comment" })
      .click();
    await expect(dialog).toBeVisible();
    // Author saved on first insert prefills the next composer.
    await expect(dialog.getByLabel("Author")).toHaveValue("Kam");
    await dialog.getByLabel("Comment").fill("Sample");
    await dialog.getByRole("button", { name: "Add comment" }).click();
    await expect(dialog).toBeHidden();
    const md2 = await getMarkdown(page);
    expect(md2).not.toContain("/ad");
    expect(md2).toContain("Sample paragraph text.");
    expect(md2).toContain("%% Kam: Sample %%");
  });

  test("comments use the warm highlight form, distinct from NOTE and WARNING alerts", async ({
    page,
  }) => {
    await open(page);
    await page.evaluate(() => {
      (window as W).reviewAPI?.setMarkdown(
        [
          "# Website Redesign",
          "",
          "> [!NOTE]",
          "> Keep the launch checklist in the Team Handbook.",
          "",
          "An inline note %% Dana Scully: Confirm the Q1 Roadmap date %% in a paragraph.",
          "",
          "> [!WARNING]",
          "> Review the Launch Checklist before publishing.",
          "",
          "%% Sam Rivera: Add the owner to the Launch Checklist. %%",
          "",
        ].join("\n"),
      );
    });
    const block = page.locator('[data-obsidian-comment="block"]');
    const inline = page.locator('[data-obsidian-comment="inline"]');
    await expect(block).toHaveCount(1);
    await expect(inline).toHaveCount(1);
    await expect(
      block.locator(".obsidian-comment-icon svg, .obsidian-comment-icon i"),
    ).toHaveCount(1);
    await expect(block.locator(".obsidian-comment-avatar")).toHaveText("SR");
    await expect(inline.locator(".obsidian-comment-icon")).toHaveCount(1);
    await expect(inline.locator(".obsidian-comment-author")).toHaveText(
      "Dana Scully",
    );
    const inlineText = inline.locator(".obsidian-comment-text");
    await expect(inlineText).toBeVisible();
    await expect(inlineText).toHaveText("Confirm the Q1 Roadmap date");
    expect(await inline.innerText()).not.toContain("%%");
    const styles = await page.evaluate(() => {
      const blockEl = document.querySelector<HTMLElement>(
        '[data-obsidian-comment="block"]',
      )!;
      const inlineEl = document.querySelector<HTMLElement>(
        '[data-obsidian-comment="inline"]',
      )!;
      const inlineTextEl = inlineEl.querySelector<HTMLElement>(
        ".obsidian-comment-text",
      )!;
      const inlineAuthorEl = inlineEl.querySelector<HTMLElement>(
        ".obsidian-comment-author",
      )!;
      const inlineRawEl = inlineEl.querySelector<HTMLElement>(
        ".obsidian-comment-raw",
      )!;
      const note = document.querySelector<HTMLElement>(".github-alert-note")!;
      const warning = document.querySelector<HTMLElement>(
        ".github-alert-warning",
      )!;
      const b = getComputedStyle(blockEl);
      const n = getComputedStyle(note);
      const w = getComputedStyle(warning);
      const t = getComputedStyle(inlineTextEl);
      const a = getComputedStyle(inlineAuthorEl);
      return {
        blockBorderLeft: b.borderLeftWidth,
        blockBorderStyle: b.borderStyle,
        blockBg: b.backgroundColor,
        noteBg: n.backgroundColor,
        warningBg: w.backgroundColor,
        blockFg: b.color,
        inlineBefore: getComputedStyle(inlineEl, "::before").content,
        inlineAfter: getComputedStyle(inlineEl, "::after").content,
        inlineBg: getComputedStyle(inlineEl).backgroundColor,
        inlineTextDisplay: t.display,
        inlineTextVisibility: t.visibility,
        inlineTextOpacity: t.opacity,
        inlineTextOverflow: t.textOverflow,
        inlineTextOverflowX: t.overflowX,
        inlineTextWhiteSpace: t.whiteSpace,
        inlineTextMaxWidth: t.maxWidth,
        inlineAuthorText: inlineAuthorEl.textContent,
        inlineTextText: inlineTextEl.textContent,
        inlineAuthorWeight: a.fontWeight,
        inlineTextWeight: t.fontWeight,
        inlineAuthorColor: a.color,
        inlineTextColor: t.color,
        inlineRawDisplay: getComputedStyle(inlineRawEl).display,
      };
    });
    expect(styles.blockBorderLeft).not.toBe("3px");
    expect(styles.blockBorderStyle).toBe("dashed");
    expect(styles.blockBg).not.toBe(styles.noteBg);
    expect(styles.blockBg).not.toBe(styles.warningBg);
    expect(styles.inlineBefore).toBe("none");
    expect(styles.inlineAfter).toBe("none");
    expect(styles.inlineBg).not.toBe("rgba(0, 0, 0, 0)");
    expect(styles.inlineTextDisplay).not.toBe("none");
    expect(styles.inlineTextVisibility).toBe("visible");
    expect(styles.inlineTextOpacity).not.toBe("0");
    expect(styles.inlineTextOverflow).toBe("ellipsis");
    expect(styles.inlineTextOverflowX).toBe("hidden");
    expect(styles.inlineTextWhiteSpace).toBe("nowrap");
    expect(styles.inlineTextMaxWidth).not.toBe("none");
    expect(styles.inlineAuthorText).toBe("Dana Scully");
    expect(styles.inlineTextText).toBe("Confirm the Q1 Roadmap date");
    expect(styles.inlineAuthorWeight).not.toBe(styles.inlineTextWeight);
    expect(styles.inlineAuthorColor).not.toBe(styles.inlineTextColor);
    expect(styles.inlineRawDisplay).toBe("none");

    // A long inline comment truncates inside the pill without widening the paragraph.
    await page.evaluate(() => {
      (window as W).reviewAPI?.setMarkdown(
        `A paragraph with %% Dana: ${"a long comment that must truncate gracefully in the pill ".repeat(3)} %% and trailing words.`,
      );
    });
    const longMetrics = await page.evaluate(() => {
      const pill = document.querySelector<HTMLElement>(
        '[data-obsidian-comment="inline"]',
      )!;
      const text = pill.querySelector<HTMLElement>(".obsidian-comment-text")!;
      const paragraph = pill.closest("p")!;
      const pillRect = pill.getBoundingClientRect();
      const paragraphRect = paragraph.getBoundingClientRect();
      return {
        clipped: text.scrollWidth > text.clientWidth,
        withinParagraph:
          pillRect.left >= paragraphRect.left - 1 &&
          pillRect.right <= paragraphRect.right + 1,
        title: pill.title,
      };
    });
    expect(longMetrics.clipped).toBe(true);
    expect(longMetrics.withinParagraph).toBe(true);
    expect(longMetrics.title).toContain("must truncate gracefully");
  });

  test("captures light and dark comment-vs-alert evidence screenshots when requested", async ({
    page,
  }) => {
    test.skip(
      process.env.FLOW_ACCEPTANCE_CAPTURE !== "1",
      "set FLOW_ACCEPTANCE_CAPTURE=1 to refresh harness screenshots",
    );
    const outDir = path.resolve(
      __dirname,
      "../../../specs/250-comments-slash-validation/evidence",
    );
    fs.mkdirSync(outDir, { recursive: true });
    await page.setViewportSize({ width: 960, height: 720 });
    await page.goto("/review-comments.html");
    await page.waitForFunction(
      () => (window as W).reviewAPI?.isReady() === true,
      undefined,
      { timeout: 10_000 },
    );
    await page.evaluate(() => {
      (window as W).reviewAPI?.setMarkdown(
        [
          "# Website Redesign",
          "",
          "> [!NOTE]",
          "> Keep the launch checklist in the Team Handbook.",
          "",
          "An inline note %% Dana Scully: Confirm the Q1 Roadmap date %% in a paragraph.",
          "",
          "> [!WARNING]",
          "> Review the Launch Checklist before publishing.",
          "",
          "%% Sam Rivera: Add the owner to the Launch Checklist. %%",
          "",
        ].join("\n"),
      );
    });
    await expect(
      page.locator('[data-obsidian-comment="inline"] .obsidian-comment-text'),
    ).toHaveText("Confirm the Q1 Roadmap date");
    const card = page.locator("#editor .markdown-editor");
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((t) => (window as W).reviewAPI?.setTheme(t), theme);
      await page.waitForTimeout(50);
      await card.screenshot({
        path: path.join(outDir, `comments-vs-alerts-${theme}.png`),
      });
    }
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
