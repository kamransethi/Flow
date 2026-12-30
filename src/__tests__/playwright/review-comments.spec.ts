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
  setPageView(active: boolean): void;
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

const FIXTURE_257 = [
  "# Website Redesign",
  "",
  "> [!NOTE]",
  "> Keep the launch checklist in the Team Handbook.",
  "",
  "The Q1 Roadmap starts on Monday.",
  "",
  "> [!WARNING]",
  "> Review the Launch Checklist before publishing.",
  "",
  "%% Sam Rivera: Add the owner to the Launch Checklist. %%",
  "",
  "An inline note %% Dana Scully: Confirm the Q1 Roadmap date %% in a paragraph.",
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
    expect(md2).toContain("Sample %% Kam: Sample %% paragraph text.");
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
        '[data-obsidian-comment="block"] .obsidian-comment-card',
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
      const note = document.querySelector<HTMLElement>(
        ".github-alert-note .github-alert-card",
      )!;
      const warning = document.querySelector<HTMLElement>(
        ".github-alert-warning .github-alert-card",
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
      (window as W).reviewAPI?.setPageView(false);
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

  test("block comment stays a yellow dashed card inside the page lines in Page view", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 960, height: 720 });
    await page.goto("/review-comments.html");
    await page.waitForFunction(
      () => (window as W).reviewAPI?.isReady() === true,
      undefined,
      { timeout: 10_000 },
    );
    await page.evaluate((fixture) => {
      (window as W).reviewAPI?.setTheme("light");
      (window as W).reviewAPI?.setPageView(true);
      (window as W).reviewAPI?.setMarkdown(fixture);
    }, FIXTURE_257);
    await expect(page.locator("body")).toHaveClass(/page-view-active/);
    await expect(
      page.locator('[data-obsidian-comment="block"] .obsidian-comment-card'),
    ).toHaveCount(1);

    const measure = () =>
      page.evaluate(() => {
        const card = document.querySelector<HTMLElement>(
          '[data-obsidian-comment="block"] .obsidian-comment-card',
        )!;
        const inline = document.querySelector<HTMLElement>(
          '[data-obsidian-comment="inline"]',
        )!;
        const paragraph = document.querySelector<HTMLElement>(
          ".markdown-editor > p",
        )!;
        const editor = document.querySelector<HTMLElement>(".markdown-editor")!;
        const probe = document.createElement("div");
        probe.style.backgroundColor = "var(--content-highlight-bg)";
        document.body.appendChild(probe);
        const expected = getComputedStyle(probe).backgroundColor;
        probe.remove();
        const c = getComputedStyle(card);
        const p = getComputedStyle(paragraph);
        const cardRect = card.getBoundingClientRect();
        const paraRect = paragraph.getBoundingClientRect();
        const editorRect = editor.getBoundingClientRect();
        return {
          pageView: document.body.classList.contains("page-view-active"),
          expected,
          cardBg: c.backgroundColor,
          editorBg: getComputedStyle(editor).backgroundColor,
          inlineBg: getComputedStyle(inline).backgroundColor,
          borderTopStyle: c.borderTopStyle,
          borderLeftStyle: c.borderLeftStyle,
          borderRightStyle: c.borderRightStyle,
          borderBottomStyle: c.borderBottomStyle,
          paddingLeft: c.paddingLeft,
          paddingRight: c.paddingRight,
          cardLeft: cardRect.left,
          cardRight: cardRect.right,
          contentLeft:
            paraRect.left +
            parseFloat(p.borderLeftWidth) +
            parseFloat(p.paddingLeft),
          contentRight:
            paraRect.right -
            parseFloat(p.borderRightWidth) -
            parseFloat(p.paddingRight),
          editorLeft: editorRect.left,
          editorRight: editorRect.right,
        };
      });

    let m = await measure();
    expect(m.pageView).toBe(true);
    expect(m.cardBg).toBe(m.expected);
    expect(m.cardBg).not.toBe(m.editorBg);
    expect(m.inlineBg).toBe(m.expected);
    expect(m.borderTopStyle).toBe("dashed");
    expect(m.borderLeftStyle).toBe("dashed");
    expect(m.borderRightStyle).toBe("dashed");
    expect(m.borderBottomStyle).toBe("dashed");
    expect(m.paddingLeft).toBe("12px");
    expect(m.paddingRight).toBe("20px");
    expect(m.cardLeft).toBeGreaterThanOrEqual(m.contentLeft - 1.5);
    expect(m.cardRight).toBeLessThanOrEqual(m.contentRight + 1.5);

    await page.evaluate(() => (window as W).reviewAPI?.setTheme("dark"));
    await page.waitForTimeout(50);
    m = await measure();
    expect(m.cardBg).toBe(m.expected);
    expect(m.cardBg).not.toBe(m.editorBg);
    expect(m.cardLeft).toBeGreaterThanOrEqual(m.contentLeft - 1.5);
    expect(m.cardRight).toBeLessThanOrEqual(m.contentRight + 1.5);

    for (const width of [700, 1280]) {
      await page.setViewportSize({ width, height: 720 });
      await page.evaluate(() => {
        (window as W).reviewAPI?.setTheme("light");
        (window as W).reviewAPI?.setPageView(true);
      });
      await page.waitForTimeout(50);
      m = await measure();
      expect(m.pageView).toBe(true);
      expect(m.cardBg).toBe(m.expected);
      expect(m.borderTopStyle).toBe("dashed");
      expect(m.paddingLeft).toBe("12px");
      expect(m.paddingRight).toBe("20px");
      expect(m.cardLeft).toBeGreaterThanOrEqual(m.contentLeft - 1.5);
      expect(m.cardRight).toBeLessThanOrEqual(m.contentRight + 1.5);
    }

    await page.setViewportSize({ width: 960, height: 720 });
    await page.evaluate(() => {
      (window as W).reviewAPI?.setTheme("light");
      (window as W).reviewAPI?.setPageView(false);
    });
    await page.waitForTimeout(50);
    m = await measure();
    expect(m.pageView).toBe(false);
    expect(m.cardBg).toBe(m.expected);
    expect(m.borderTopStyle).toBe("dashed");
    expect(m.paddingLeft).toBe("12px");
    expect(m.paddingRight).toBe("20px");
    expect(m.cardLeft).toBeGreaterThanOrEqual(m.editorLeft - 1);
    expect(m.cardRight).toBeLessThanOrEqual(m.editorRight + 1);
  });

  test("slash /comme inside a paragraph inserts the inline pill at the trigger", async ({
    page,
  }) => {
    await page.goto("/review-comments.html");
    await page.waitForFunction(
      () => (window as W).reviewAPI?.isReady() === true,
      undefined,
      { timeout: 10_000 },
    );
    await page.evaluate(() => {
      (window as W).reviewAPI?.setMarkdown(
        "# Website Redesign\n\nThe launch ships on March 3.\n",
      );
      (window as W).reviewAPI?.setCaret("March");
    });
    await page.keyboard.type("/comme");
    const menu = page.locator(".slash-command-menu");
    await expect(menu).toBeVisible();
    await menu
      .locator(".slash-command-item", { hasText: "Add review comment" })
      .click();
    const dialog = page.locator("dialog.ui-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Author").fill("Dana Scully");
    await dialog.getByLabel("Comment").fill("Check the date.");
    await dialog.getByRole("button", { name: "Add comment" }).click();
    await expect(dialog).toBeHidden();

    const md = await getMarkdown(page);
    expect(md).not.toContain("/comme");
    expect(md).toContain(
      "The launch ships on %% Dana Scully: Check the date. %% March 3.",
    );
    await expect(page.locator('[data-obsidian-comment="inline"]')).toHaveCount(
      1,
    );
    await expect(page.locator('[data-obsidian-comment="block"]')).toHaveCount(
      0,
    );
  });

  test("typing %% comment %% inside a paragraph converts to a pill immediately", async ({
    page,
  }) => {
    await page.goto("/review-comments.html");
    await page.waitForFunction(
      () => (window as W).reviewAPI?.isReady() === true,
      undefined,
      { timeout: 10_000 },
    );
    await page.evaluate(() => {
      (window as W).reviewAPI?.setMarkdown(
        "# Website Redesign\n\nThe Q1 Roadmap starts on Monday.\n",
      );
      (window as W).reviewAPI?.setCaret("Monday");
    });
    await page.keyboard.type("%% Dana Scully: Confirm the Q1 Roadmap date %% ");
    const inline = page.locator('[data-obsidian-comment="inline"]');
    await expect(inline).toHaveCount(1);
    await expect(inline.locator(".obsidian-comment-author")).toHaveText(
      "Dana Scully",
    );
    await expect(inline.locator(".obsidian-comment-text")).toHaveText(
      "Confirm the Q1 Roadmap date",
    );
    const md = await getMarkdown(page);
    expect(md).toContain(
      "The Q1 Roadmap starts on %% Dana Scully: Confirm the Q1 Roadmap date %% Monday.",
    );
  });

  test("edit composer deletes a comment far-left without a confirm", async ({
    page,
  }) => {
    await page.goto("/review-comments.html");
    await page.waitForFunction(
      () => (window as W).reviewAPI?.isReady() === true,
      undefined,
      { timeout: 10_000 },
    );
    await page.evaluate((fixture) => {
      (window as W).reviewAPI?.setMarkdown(fixture);
    }, FIXTURE_257);
    const dialog = page.locator("dialog.ui-dialog");

    await page.locator('[data-obsidian-comment="block"]').click();
    await expect(dialog).toBeVisible();
    const start = dialog.locator(".ui-dialog-footer-start button");
    await expect(start).toHaveText("Delete");
    await expect(start).toHaveClass(/ui-button-danger/);
    await expect(start).not.toHaveClass(/ui-button-danger-solid/);
    await expect(dialog.locator(".ui-dialog-footer-end button")).toHaveText([
      "Cancel",
      "Save",
    ]);
    await start.click();
    await expect(dialog).toBeHidden();
    let md = await getMarkdown(page);
    expect(md).not.toContain("Sam Rivera");
    expect(md).toContain("The Q1 Roadmap starts on Monday.");
    expect(md).toContain("An inline note %% Dana Scully:");

    // The insert composer has no Delete.
    await page.evaluate(() =>
      (window as W).reviewAPI?.setCaret("The Q1 Roadmap starts"),
    );
    await page.evaluate(() => (window as W).reviewAPI?.openInsertMenu());
    await page
      .locator(".ui-block-menu")
      .locator('[role="option"]', { hasText: "Add review comment" })
      .click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Delete" })).toHaveCount(0);
    await expect(
      dialog.getByRole("button", { name: "Add comment" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // Delete the inline pill from its edit composer too.
    await page.locator('[data-obsidian-comment="inline"]').click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Delete" }).click();
    await expect(dialog).toBeHidden();
    md = await getMarkdown(page);
    expect(md).not.toContain("Dana Scully");
    expect(md).toContain("An inline note  in a paragraph.");
    await expect(page.locator('[data-obsidian-comment="inline"]')).toHaveCount(
      0,
    );
  });

  test("captures spec 257 visual evidence when requested", async ({ page }) => {
    test.skip(
      process.env.FLOW_ACCEPTANCE_CAPTURE !== "1",
      "set FLOW_ACCEPTANCE_CAPTURE=1 to refresh harness screenshots",
    );
    const outDir = path.resolve(
      __dirname,
      "../../../specs/257-comment-handtest-fixes/evidence",
    );
    fs.mkdirSync(outDir, { recursive: true });
    await page.setViewportSize({ width: 1000, height: 760 });
    await page.goto("/review-comments.html");
    await page.waitForFunction(
      () => (window as W).reviewAPI?.isReady() === true,
      undefined,
      { timeout: 10_000 },
    );
    await page.evaluate((fixture) => {
      (window as W).reviewAPI?.setPageView(true);
      (window as W).reviewAPI?.setTheme("light");
      (window as W).reviewAPI?.setMarkdown(fixture);
    }, FIXTURE_257);
    const editor = page.locator("#editor .markdown-editor");
    const resetFixture = async (theme: "light" | "dark") => {
      await page.evaluate(
        ({ fixture, t }) => {
          (window as W).reviewAPI?.setPageView(true);
          (window as W).reviewAPI?.setTheme(t);
          (window as W).reviewAPI?.setMarkdown(fixture);
        },
        { fixture: FIXTURE_257, t: theme },
      );
      await page.waitForTimeout(60);
    };
    await expect(
      page.locator('[data-obsidian-comment="block"] .obsidian-comment-card'),
    ).toBeVisible();

    for (const theme of ["light", "dark"] as const) {
      // Re-set the fixture before each shot so no node selection/focus ring
      // from the dialog step leaks into the screenshot.
      await resetFixture(theme);
      await editor.screenshot({
        path: path.join(outDir, `comments-pageview-block-${theme}.png`),
      });
      await page
        .locator('[data-obsidian-comment="inline"]')
        .locator("xpath=..")
        .screenshot({
          path: path.join(outDir, `inline-pill-${theme}.png`),
        });
      await page.locator('[data-obsidian-comment="block"]').click();
      const dialog = page.locator("dialog.ui-dialog");
      await expect(dialog).toBeVisible();
      await page.screenshot({
        path: path.join(outDir, `edit-panel-delete-${theme}.png`),
      });
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }

    await resetFixture("light");
    for (const [name, width] of [
      ["narrow", 700],
      ["wide", 1280],
    ] as const) {
      await page.setViewportSize({ width, height: 760 });
      await resetFixture("light");
      await page.waitForTimeout(40);
      await editor.screenshot({
        path: path.join(outDir, `comments-pageview-block-${name}-light.png`),
      });
    }

    await page.setViewportSize({ width: 1000, height: 760 });
    await resetFixture("light");
    await page.evaluate(() => (window as W).reviewAPI?.setPageView(false));
    await page.waitForTimeout(60);
    await editor.screenshot({
      path: path.join(outDir, "comments-pageview-off-light.png"),
    });

    await page.evaluate(() => {
      (window as W).reviewAPI?.setPageView(true);
      (window as W).reviewAPI?.setMarkdown(
        "# Website Redesign\n\n> [!NOTE]\n> Keep the launch checklist in the Team Handbook.\n\nThe Q1 Roadmap starts on Monday.\n",
      );
      (window as W).reviewAPI?.setCaret("Monday");
    });
    await page.keyboard.type("%% Dana Scully: Confirm the Q1 Roadmap date %% ");
    await expect(page.locator('[data-obsidian-comment="inline"]')).toHaveCount(
      1,
    );
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((t) => (window as W).reviewAPI?.setTheme(t), theme);
      await page.waitForTimeout(60);
      await editor.screenshot({
        path: path.join(outDir, `typed-comment-pill-${theme}.png`),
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
