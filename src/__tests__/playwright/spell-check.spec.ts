/**
 * Playwright Spell Check Test Suite
 *
 * Validates the inline spell check decoration and the "Ignore All" /
 * "Add to Dictionary" flows using the isolated spell-check.html harness.
 * The harness runs a fake extension host that intercepts postMessage calls,
 * so no VS Code process is needed.
 *
 * Test matrix:
 *   TC-SPELL-001 — Known misspelled word gets .spell-error decoration
 *   TC-SPELL-002 — Correctly spelled word has no decoration
 *   TC-SPELL-003 — Ignore All removes the decoration immediately
 *   TC-SPELL-004 — Add to Dictionary removes the decoration immediately
 *   TC-SPELL-005 — Ignored word stays clear after a subsequent re-check
 *   TC-SPELL-006 — Multiple misspelled words are all decorated
 *   TC-SPELL-007 — Adding one word does not clear a different word's decoration
 */

import { test, expect, Page } from "@playwright/test";
import { settle } from "./playwrightWait";

const SPELL_CHECK_PAGE = "/spell-check.html";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function waitForEditor(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as any).editorAPI?.isReady(), {
    timeout: 10_000,
  });
}

async function setMarkdown(page: Page, md: string): Promise<void> {
  await page.evaluate((content: string) => {
    (window as any).editorAPI.setMarkdown(content);
  }, md);
}

/** Wait for at least one .spell-error to appear, then return all of them. */
async function waitForSpellErrors(
  page: Page,
  timeoutMs = 3_000,
): Promise<string[]> {
  await page.waitForSelector(".spell-error", { timeout: timeoutMs });
  return page.evaluate(() =>
    Array.from(document.querySelectorAll(".spell-error")).map(
      (el) => el.getAttribute("data-spell-word") ?? "",
    ),
  );
}

/** Assert no .spell-error elements exist after a short settle. */
async function expectNoSpellErrors(page: Page): Promise<void> {
  await expect(page.locator(".spell-error")).toHaveCount(0, { timeout: 2_000 });
}

async function spellCheckRequests(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (window as any).editorAPI
        .getCapturedMessages()
        .filter((m: { type: string }) => m.type === "spellCheck.request")
        .length,
  );
}

async function waitForSpellCheckRequest(
  page: Page,
  atLeast = 1,
): Promise<void> {
  await expect
    .poll(() => spellCheckRequests(page))
    .toBeGreaterThanOrEqual(atLeast);
  await settle(page);
}

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

test.describe("Spell Check — decoration and ignore/add flows", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(SPELL_CHECK_PAGE);
    await waitForEditor(page);
  });

  // -------------------------------------------------------------------------
  // TC-SPELL-001: Known misspelled word gets decorated
  // -------------------------------------------------------------------------
  test("TC-SPELL-001: misspelled word has .spell-error decoration", async ({
    page,
  }) => {
    await setMarkdown(page, "This is misspeled text.");

    const errors = await waitForSpellErrors(page);
    expect(errors).toContain("misspeled");
  });

  // -------------------------------------------------------------------------
  // TC-SPELL-002: Correct word has no decoration
  // -------------------------------------------------------------------------
  test("TC-SPELL-002: correctly spelled word has no decoration", async ({
    page,
  }) => {
    await setMarkdown(page, "This is correct text.");

    // Wait for the debounced spell check to fire and respond.
    await waitForSpellCheckRequest(page);
    await expectNoSpellErrors(page);
  });

  // -------------------------------------------------------------------------
  // TC-SPELL-003: Ignore All removes the decoration immediately
  // -------------------------------------------------------------------------
  test("TC-SPELL-003: Ignore All removes the decoration immediately", async ({
    page,
  }) => {
    await setMarkdown(page, "This is misspeled text.");
    await waitForSpellErrors(page);

    // Simulate clicking "Ignore All" in the context menu
    await page.evaluate(() =>
      (window as any).editorAPI.ignoreWord("misspeled"),
    );

    // Decoration must disappear without requiring a keypress
    await expect(
      page.locator('.spell-error[data-spell-word="misspeled"]'),
    ).toHaveCount(0, { timeout: 2_000 });
  });

  // -------------------------------------------------------------------------
  // TC-SPELL-004: Add to Dictionary removes the decoration immediately
  // -------------------------------------------------------------------------
  test("TC-SPELL-004: Add to Dictionary removes the decoration immediately", async ({
    page,
  }) => {
    await setMarkdown(page, "I beleive this is wrong.");
    await waitForSpellErrors(page);

    await page.evaluate(() => (window as any).editorAPI.addWord("beleive"));

    await expect(
      page.locator('.spell-error[data-spell-word="beleive"]'),
    ).toHaveCount(0, { timeout: 2_000 });
  });

  // -------------------------------------------------------------------------
  // TC-SPELL-005: Ignored word stays clear after a subsequent re-check
  // -------------------------------------------------------------------------
  test("TC-SPELL-005: ignored word stays gone after re-check", async ({
    page,
  }) => {
    await setMarkdown(page, "This is misspeled text.");
    await waitForSpellErrors(page);

    await page.evaluate(() =>
      (window as any).editorAPI.ignoreWord("misspeled"),
    );
    await expect(
      page.locator('.spell-error[data-spell-word="misspeled"]'),
    ).toHaveCount(0, { timeout: 2_000 });

    // Trigger another explicit re-check
    const requestsBefore = await spellCheckRequests(page);
    await page.evaluate(() =>
      (window as any).editorAPI.ignoreWord("__noop_trigger__"),
    );
    await waitForSpellCheckRequest(page, requestsBefore + 1);

    // Still gone
    await expect(
      page.locator('.spell-error[data-spell-word="misspeled"]'),
    ).toHaveCount(0);
  });

  // -------------------------------------------------------------------------
  // TC-SPELL-006: Multiple misspelled words are all decorated
  // -------------------------------------------------------------------------
  test("TC-SPELL-006: multiple misspelled words each get a decoration", async ({
    page,
  }) => {
    await setMarkdown(page, "The wrng beleive is tset.");

    const errors = await waitForSpellErrors(page);
    expect(errors).toContain("wrng");
    expect(errors).toContain("beleive");
    expect(errors).toContain("tset");
  });

  // -------------------------------------------------------------------------
  // TC-SPELL-007: Adding one word does not clear a different word's decoration
  // -------------------------------------------------------------------------
  test("TC-SPELL-007: adding one word does not clear another word's error", async ({
    page,
  }) => {
    await setMarkdown(page, "Both wrng and beleive are errors.");
    await waitForSpellErrors(page);

    // Add only "wrng"
    await page.evaluate(() => (window as any).editorAPI.addWord("wrng"));

    // wrng should clear
    await expect(
      page.locator('.spell-error[data-spell-word="wrng"]'),
    ).toHaveCount(0, { timeout: 2_000 });

    // beleive must still be decorated
    await expect(
      page.locator('.spell-error[data-spell-word="beleive"]'),
    ).toHaveCount(1);
  });
});
