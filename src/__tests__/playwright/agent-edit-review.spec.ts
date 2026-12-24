/**
 * Spec 142, AC 5, 7, 10, 15, 19 in the production webview bundle: review bar
 * states, per-block controls, the conflict bar and reduced motion, plus
 * @visual baselines (decorated document light and dark, conflict).
 */

import { test, expect, type Page } from "@playwright/test";

interface API {
  isReady(): boolean;
  load(md: string): void;
  externalWrite(md: string): void;
  typeAndConflict(text: string, md: string): void;
  setAgent(name: string | null): void;
  getMarkdown(): string;
  posted(): string[];
  saves(): number;
  setTheme(theme: "light" | "dark"): void;
}
type W = Window & { agentReviewAPI?: API };

const SNAPSHOT = [
  "## Highlights",
  "",
  "This release makes the knowledge graph faster to open and adds link repair.",
  "",
  "## Known issues",
  "",
  "Spreadsheet blocks have no dark theme yet.",
  "",
  "Unchanged paragraphs keep no decoration.",
].join("\n");

const AGENT = [
  "## Highlights",
  "",
  "This release makes the knowledge graph open up to 3x faster on large workspaces and adds link repair.",
  "",
  "- Missing notes now appear in the graph as dashed rings.",
  "",
  "## Known issues",
  "",
  "Unchanged paragraphs keep no decoration.",
].join("\n");

async function open(page: Page) {
  await page.goto("/agent-review.html");
  await page.waitForFunction(
    () => (window as W).agentReviewAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
  await page.evaluate((md) => (window as W).agentReviewAPI?.load(md), SNAPSHOT);
}

async function agentWrite(page: Page, agent: string | null = "VS Code Chat") {
  await page.evaluate(
    (name) => (window as W).agentReviewAPI?.setAgent(name),
    agent,
  );
  await page.evaluate(
    (md) => (window as W).agentReviewAPI?.externalWrite(md),
    AGENT,
  );
}

const bar = (page: Page) => page.getByTestId("agent-review-bar");
const markdown = (page: Page) =>
  page.evaluate(() => (window as W).agentReviewAPI?.getMarkdown() ?? "");

test.describe("agent edit review", () => {
  test("@smoke review bar shows count, source and the review actions (AC 5)", async ({
    page,
  }) => {
    await open(page);
    await agentWrite(page);
    await expect(bar(page)).toContainText("Agent changed 3 blocks");
    await expect(bar(page)).toContainText("VS Code Chat");
    const labels = await bar(page)
      .locator(".ui-button-label")
      .allTextContents();
    expect(labels.map((l) => l.trim())).toEqual([
      "Keep",
      "Revert",
      "Open diff",
      "Keep all",
      "Revert all",
      "Done",
    ]);
    await expect(page.locator(".agent-review-changed")).toHaveCount(1);
    await expect(page.locator(".agent-review-added")).toHaveCount(1);
    await expect(page.getByTestId("agent-review-removed")).toContainText(
      "Spreadsheet blocks",
    );
    const posted = await page.evaluate(
      () => (window as W).agentReviewAPI?.posted() ?? [],
    );
    expect(posted).toContain("externalChangeSnapshot");
  });

  test("an unknown source says 'An external tool'", async ({ page }) => {
    await open(page);
    await agentWrite(page, null);
    await expect(bar(page)).toContainText("An external tool");
  });

  test("hover shows Accept / Revert; Accept counts down; Done clears (AC 7)", async ({
    page,
  }) => {
    await open(page);
    await agentWrite(page);
    const changed = page.locator(".agent-review-changed");
    await changed.hover();
    const accept = page.getByTestId("agent-review-accept").first();
    await expect(accept).toBeVisible();
    await accept.click();
    await expect(bar(page)).toContainText("Agent changed 2 blocks");
    await bar(page).getByRole("button", { name: "Done" }).click();
    await expect(bar(page)).toHaveCount(0);
    await expect(page.locator(".agent-review-block")).toHaveCount(0);
    expect(await markdown(page)).toContain("3x faster");
  });

  test("Revert all restores the snapshot and saves (AC 8, 9)", async ({
    page,
  }) => {
    await open(page);
    await agentWrite(page);
    await bar(page).getByRole("button", { name: "Revert all" }).click();
    await expect(bar(page)).toHaveCount(0);
    expect((await markdown(page)).trim()).toBe(SNAPSHOT);
    expect(
      await page.evaluate(() => (window as W).agentReviewAPI?.saves() ?? 0),
    ).toBeGreaterThan(0);
  });

  test("Revert is disabled with the reason after the user edits the block (AC 10)", async ({
    page,
  }) => {
    await open(page);
    await agentWrite(page);
    const para = page.locator(".agent-review-changed");
    await para.click();
    await page.keyboard.press("End");
    await page.keyboard.type(" Mine.");
    await para.hover();
    const revert = page
      .locator(".agent-review-ctl")
      .first()
      .getByTestId("agent-review-revert");
    await expect(revert).toBeDisabled();
    await expect(revert).toHaveAttribute(
      "title",
      "You edited this block after the agent. Use Open diff to compare.",
    );
  });

  test("conflict with a known agent: Keep mine, Take theirs, Review changes (AC 15)", async ({
    page,
  }) => {
    await open(page);
    await page.evaluate(() =>
      (window as W).agentReviewAPI?.setAgent("VS Code Chat"),
    );
    await page.evaluate(
      ([text, md]) => (window as W).agentReviewAPI?.typeAndConflict(text, md),
      [" Mine.", AGENT] as const,
    );
    const conflict = page.getByTestId("external-change-bar");
    await expect(conflict).toContainText(
      "The agent changed this file while you were editing",
    );
    const labels = await conflict.getByRole("button").allTextContents();
    expect(labels.map((l) => l.trim())).toEqual([
      "Keep mine",
      "Take theirs",
      "Review changes",
    ]);
    await conflict.getByRole("button", { name: "Review changes" }).click();
    await expect(conflict).toHaveCount(0);
    await expect(bar(page)).toBeVisible();
    expect(await markdown(page)).toContain("Mine.");
  });

  test("conflict with an unknown source keeps 'File changed on disk'", async ({
    page,
  }) => {
    await open(page);
    await page.evaluate(() => (window as W).agentReviewAPI?.setAgent(null));
    await page.evaluate(
      ([text, md]) => (window as W).agentReviewAPI?.typeAndConflict(text, md),
      [" Mine.", AGENT] as const,
    );
    const conflict = page.getByTestId("external-change-bar");
    await expect(conflict).toContainText("File changed on disk");
    await expect(
      conflict.getByRole("button", { name: "Reload" }),
    ).toBeVisible();
  });

  test("reduced motion: the mini-bar has no transition (AC 19)", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    await agentWrite(page);
    const duration = await page
      .locator(".agent-review-ctl-bar")
      .first()
      .evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(duration).toBe("0s");
  });

  for (const theme of ["light", "dark"] as const) {
    test(`@visual decorated document (${theme})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await open(page);
      await page.evaluate(
        (t) => (window as W).agentReviewAPI?.setTheme(t),
        theme,
      );
      await agentWrite(page);
      await page.locator(".agent-review-changed").hover();
      await expect(page).toHaveScreenshot(`agent-review-${theme}.png`, {
        fullPage: true,
      });
    });
  }

  test("@visual conflict state", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    await page.evaluate(() =>
      (window as W).agentReviewAPI?.setAgent("VS Code Chat"),
    );
    await page.evaluate(
      ([text, md]) => (window as W).agentReviewAPI?.typeAndConflict(text, md),
      [
        " Mine.",
        AGENT.replace("Unchanged paragraphs", "Agent paragraphs"),
      ] as const,
    );
    await page.getByTestId("external-change-bar").waitFor();
    await expect(page).toHaveScreenshot("agent-review-conflict-bar.png", {
      fullPage: true,
    });
    await page
      .getByTestId("external-change-bar")
      .getByRole("button", { name: "Review changes" })
      .click();
    await expect(page.getByTestId("agent-review-conflict")).toBeVisible();
    await expect(page).toHaveScreenshot("agent-review-conflict-blocks.png", {
      fullPage: true,
    });
  });
});
