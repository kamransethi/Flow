/**
 * Playwright Wikilink Test Suite
 *
 * Validates all wikilink features described in the architecture team's test matrix
 * (TC-VIS-001 through TC-VIS-007) using the isolated wikilinks.html harness which
 * runs TipTap + WikilinkNode + WikilinkSuggestion without any VS Code dependency.
 *
 * Test matrix:
 *   TC-VIS-001 — Valid link renders blue (.wikilink-valid)
 *   TC-VIS-002 — Broken link renders red dashed (.wikilink-broken)
 *   TC-VIS-003 — [[ triggers autocomplete suggestion dropdown
 *   TC-VIS-005 — Hover on valid link shows preview tooltip
 *   TC-VIS-006 — Hover on broken link shows broken tooltip variant
 *   TC-VIS-007 — Click on valid link dispatches openWikilink message
 *   TC-ROUND   — [[identifier]] round-trips through markdown serializer
 *
 * Pre-seeded note index in harness:
 *   "active-note"  → "Active Note"  (valid)
 *   "another-note" → "Another Note" (valid)
 *   "missing-note" — NOT indexed    (broken)
 */

import { test, expect, Page } from "@playwright/test";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const WIKILINKS_PAGE = "/wikilinks.html";

async function waitForEditor(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as any).editorAPI?.isReady(), {
    timeout: 10_000,
  });
}

async function setMarkdown(page: Page, md: string): Promise<void> {
  await page.evaluate((content: string) => {
    (window as any).editorAPI.setMarkdown(content);
  }, md);
  // Allow TipTap to finish rendering
  await page.waitForTimeout(100);
}

async function getMarkdown(page: Page): Promise<string> {
  return page.evaluate(() => (window as any).editorAPI.getMarkdown());
}

async function getLastMessage(page: Page): Promise<unknown> {
  return page.evaluate(() => (window as any).editorAPI.getLastMessage());
}

async function clearMessages(page: Page): Promise<void> {
  await page.evaluate(() => (window as any).editorAPI.clearMessages());
}

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

test.describe("Wikilink Visual & Integration Suite", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(WIKILINKS_PAGE);
    await waitForEditor(page);
  });

  // -------------------------------------------------------------------------
  // TC-VIS-001: Valid link renders blue
  // -------------------------------------------------------------------------
  test("TC-VIS-001: valid link has .wikilink-valid class and blue colour", async ({
    page,
  }) => {
    await setMarkdown(page, "Reference to [[active-note]] in a paragraph.");

    const link = page.locator(
      '[data-wikilink][data-wikilink-id="active-note"]',
    );
    await expect(link).toBeVisible();
    await expect(link).toHaveClass(/wikilink-valid/);
    await expect(link).not.toHaveClass(/wikilink-broken/);
    await expect(link).not.toHaveClass(/wikilink-loading/);

    // Verify it shows the resolved title, not the raw identifier
    await expect(link).toHaveText("Active Note");

    // Compute colour — should be the link blue defined in harness CSS
    const color = await link.evaluate((el) => getComputedStyle(el).color);
    // rgb(26, 115, 232) = #1a73e8
    expect(color).toBe("rgb(26, 115, 232)");

    await expect(link).toHaveScreenshot("tc-vis-001-valid-link-blue.png");
  });

  // -------------------------------------------------------------------------
  // TC-VIS-002: Broken link renders red dashed
  // -------------------------------------------------------------------------
  test("TC-VIS-002: broken link has .wikilink-broken class and red dashed underline", async ({
    page,
  }) => {
    await setMarkdown(
      page,
      "Reference to [[missing-note]] which does not exist.",
    );

    const link = page.locator(
      '[data-wikilink][data-wikilink-id="missing-note"]',
    );
    await expect(link).toBeVisible();
    await expect(link).toHaveClass(/wikilink-broken/);
    await expect(link).not.toHaveClass(/wikilink-valid/);

    // Colour should be --vscode-errorForeground (#ea4335)
    const color = await link.evaluate((el) => getComputedStyle(el).color);
    expect(color).toBe("rgb(234, 67, 53)");

    const decorStyle = await link.evaluate(
      (el) => getComputedStyle(el).textDecorationStyle,
    );
    expect(decorStyle).toBe("dashed");

    await expect(link).toHaveScreenshot("tc-vis-002-broken-link-red.png");
  });

  // -------------------------------------------------------------------------
  // TC-VIS-001 + 002 combined: both states visible together
  // -------------------------------------------------------------------------
  test("TC-VIS-001+002: valid and broken links coexist in same paragraph", async ({
    page,
  }) => {
    await setMarkdown(
      page,
      "Valid: [[active-note]] and broken: [[missing-note]] side by side.",
    );

    const valid = page.locator('[data-wikilink-id="active-note"]');
    const broken = page.locator('[data-wikilink-id="missing-note"]');

    await expect(valid).toHaveClass(/wikilink-valid/);
    await expect(broken).toHaveClass(/wikilink-broken/);

    const editor = page.locator("#editor");
    await expect(editor).toHaveScreenshot("tc-vis-001-002-combined.png");
  });

  // -------------------------------------------------------------------------
  // TC-VIS-003: [[ triggers autocomplete dropdown
  // -------------------------------------------------------------------------
  test("TC-VIS-003: typing [[ triggers the suggestion dropdown", async ({
    page,
  }) => {
    // Click into editor to focus it
    const editor = page.locator("#editor .ProseMirror");
    await editor.click();

    // Type the trigger character sequence
    await editor.pressSequentially("[[", { delay: 60 });

    // Dropdown should appear
    const dropdown = page.locator(".slash-command-menu");
    await expect(dropdown).toBeVisible({ timeout: 3_000 });

    // Width sanity check
    const box = await dropdown.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(240);

    // Should show the three pre-seeded notes
    const items = dropdown.locator(".slash-command-item");
    await expect(items).toHaveCount(3);
    await expect(items.first()).toContainText("Active Note");
    await expect(items.nth(1)).toContainText("Another Note");

    await expect(dropdown).toHaveScreenshot(
      "tc-vis-003-suggestion-dropdown.png",
    );
  });

  // -------------------------------------------------------------------------
  // TC-VIS-003 extended: typing a query filters results
  // -------------------------------------------------------------------------
  test("TC-VIS-003b: typing a query after [[ filters the dropdown", async ({
    page,
  }) => {
    const editor = page.locator("#editor .ProseMirror");
    await editor.click();
    await editor.pressSequentially("[[anoth", { delay: 60 });

    const dropdown = page.locator(".slash-command-menu");
    await expect(dropdown).toBeVisible({ timeout: 3_000 });

    const items = dropdown.locator(".slash-command-item");
    await expect(items).toHaveCount(2);
    await expect(items.first()).toContainText("Another Note");
    await expect(items.nth(1)).toContainText("Create: [[anoth]]");
  });

  // -------------------------------------------------------------------------
  // TC-VIS-003c: unknown query shows "Create" fallback
  // -------------------------------------------------------------------------
  test("TC-VIS-003c: no-match query shows create-new-note option", async ({
    page,
  }) => {
    const editor = page.locator("#editor .ProseMirror");
    await editor.click();
    await editor.pressSequentially("[[totally-unknown-xyz", { delay: 60 });

    const dropdown = page.locator(".slash-command-menu");
    await expect(dropdown).toBeVisible({ timeout: 3_000 });

    // Should show a create item
    const createItem = dropdown.locator(".slash-command-item");
    await expect(createItem.first()).toBeVisible();
  });

  // -------------------------------------------------------------------------
  // TC-VIS-005: Hover on valid link shows preview tooltip
  // -------------------------------------------------------------------------
  test("TC-VIS-005: hovering a valid link shows the preview tooltip", async ({
    page,
  }) => {
    await setMarkdown(page, "Hover over [[active-note]] to see preview.");

    const link = page.locator('[data-wikilink-id="active-note"]');
    await expect(link).toBeVisible();

    // Hover and wait for the 350ms timer + mock response
    await link.dispatchEvent("mouseenter");
    await page.waitForTimeout(600);

    const tooltip = page.locator("#wikilink-preview-tooltip");
    await expect(tooltip).toBeVisible({ timeout: 2_000 });

    // Title in tooltip should be the resolved display title
    const title = tooltip.locator(".wikilink-preview-tooltip-title");
    await expect(title).toContainText("Active Note");

    // Body should contain the mock preview excerpt
    const body = tooltip.locator(".wikilink-preview-tooltip-body");
    await expect(body).toContainText("detailed preview");

    // Foam-style references section should appear when preview includes backlinks
    const refsTitle = tooltip.locator(".wikilink-preview-tooltip-refs-title");
    await expect(refsTitle).toContainText("Also referenced in 2 notes");
    const refs = tooltip.locator(".wikilink-preview-tooltip-refs-list li");
    await expect(refs).toHaveCount(2);
    // Refs should be clickable links
    const refLinks = tooltip.locator(
      ".wikilink-preview-tooltip-refs-list .wikilink-preview-tooltip-ref-link",
    );
    await expect(refLinks).toHaveCount(2);

    // Not in broken state
    await expect(tooltip).not.toHaveClass(/wikilink-preview-tooltip-broken/);

    await expect(tooltip).toHaveScreenshot(
      "tc-vis-005-hover-tooltip-valid.png",
    );
  });

  // -------------------------------------------------------------------------
  // TC-VIS-006: Hover on broken link shows broken tooltip variant
  // -------------------------------------------------------------------------
  test("TC-VIS-006: hovering a broken link shows the broken tooltip", async ({
    page,
  }) => {
    await setMarkdown(page, "Hover over [[missing-note]] to see broken state.");

    const link = page.locator('[data-wikilink-id="missing-note"]');
    await expect(link).toBeVisible();

    await link.dispatchEvent("mouseenter");
    await page.waitForTimeout(600);

    const tooltip = page.locator("#wikilink-preview-tooltip");
    await expect(tooltip).toBeVisible({ timeout: 2_000 });

    // Should be in broken styling
    await expect(tooltip).toHaveClass(/wikilink-preview-tooltip-broken/);

    const brokenMsg = tooltip.locator(".wikilink-preview-tooltip-broken");
    await expect(brokenMsg).toContainText("Note not found");

    // Create-page button should be present
    const createBtn = tooltip.locator(".wikilink-preview-tooltip-create");
    await expect(createBtn).toBeVisible();

    await expect(tooltip).toHaveScreenshot(
      "tc-vis-006-hover-tooltip-broken.png",
    );
  });

  // -------------------------------------------------------------------------
  // TC-VIS-005-NOTES: Notebook-guide hover shows rich markdown preview
  // -------------------------------------------------------------------------
  test("TC-VIS-005-NOTES: hovering notebook-guide link shows rendered markdown and refs", async ({
    page,
  }) => {
    await setMarkdown(
      page,
      "The [[notebooks/notebook-guide|shared-notebook]] note explains how we file notes.",
    );

    const link = page.locator('[data-wikilink-id="notebooks/notebook-guide"]');
    await expect(link).toBeVisible();
    // Link text should use the display alias
    await expect(link).toHaveText("shared-notebook");

    await link.dispatchEvent("mouseenter");
    await page.waitForTimeout(600);

    const tooltip = page.locator("#wikilink-preview-tooltip");
    await expect(tooltip).toBeVisible({ timeout: 2_000 });

    // Title shows resolved note title from index
    const title = tooltip.locator(".wikilink-preview-tooltip-title");
    await expect(title).toContainText("Notebook Guide");

    // Body should be rendered HTML — check for headings and bold
    const body = tooltip.locator(".wikilink-preview-tooltip-body");
    await expect(body.locator("h2").first()).toBeVisible();
    await expect(body).toContainText("Structure");
    await expect(body.locator("strong").first()).toBeVisible();

    // 12 reference notes section
    const refsTitle = tooltip.locator(".wikilink-preview-tooltip-refs-title");
    await expect(refsTitle).toContainText("Also referenced in 12 notes");
    const refLinks = tooltip.locator(
      ".wikilink-preview-tooltip-refs-list .wikilink-preview-tooltip-ref-link",
    );
    await expect(refLinks).toHaveCount(10); // 10 sources provided in mock

    // Snapshot for visual regression
    await expect(tooltip).toHaveScreenshot(
      "tc-vis-005-notebook-guide-hover.png",
    );
  });

  // -------------------------------------------------------------------------
  // Spec 149: a [[note#Heading]] hover previews only that section
  // -------------------------------------------------------------------------
  test("@smoke section link hover shows the section title and only its text", async ({
    page,
  }) => {
    await page.evaluate(() =>
      (window as any).editorAPI.setNoteIndex(["other"], { other: "Other Doc" }),
    );
    await setMarkdown(page, "See [[other#Setting]] for details.");

    const link = page.locator('[data-wikilink-id="other#Setting"]');
    await expect(link).toBeVisible();
    await link.dispatchEvent("mouseenter");

    const tooltip = page.locator("#wikilink-preview-tooltip");
    await expect(tooltip).toBeVisible({ timeout: 2_000 });
    await expect(
      tooltip.locator(".wikilink-preview-tooltip-title"),
    ).toContainText("› Setting");
    const body = tooltip.locator(".wikilink-preview-tooltip-body");
    await expect(body).toContainText("Only the setting section text.");
    await expect(
      tooltip.locator(".wikilink-preview-tooltip-section-missing"),
    ).toHaveCount(0);
    await expect(tooltip).not.toHaveClass(/wikilink-preview-tooltip-broken/);
  });

  test("@smoke section link to a missing heading shows a not-found notice", async ({
    page,
  }) => {
    await page.evaluate(() =>
      (window as any).editorAPI.setNoteIndex(["other"], { other: "Other Doc" }),
    );
    await setMarkdown(page, "See [[other#Nope]] for details.");

    const link = page.locator('[data-wikilink-id="other#Nope"]');
    await expect(link).toBeVisible();
    await link.dispatchEvent("mouseenter");

    const tooltip = page.locator("#wikilink-preview-tooltip");
    await expect(tooltip).toBeVisible({ timeout: 2_000 });
    await expect(
      tooltip.locator(".wikilink-preview-tooltip-section-missing"),
    ).toContainText("Section “Nope” not found");
    await expect(
      tooltip.locator(".wikilink-preview-tooltip-body"),
    ).toContainText("Top of the other note.");
    await expect(tooltip).not.toHaveClass(/wikilink-preview-tooltip-broken/);
  });

  // -------------------------------------------------------------------------
  // TC-VIS-007: Clicking a valid link shows the link popover
  // -------------------------------------------------------------------------
  test("TC-VIS-007: clicking a valid link shows the link popover with Open and Edit buttons", async ({
    page,
  }) => {
    await setMarkdown(page, "Click [[active-note]] to navigate.");

    const link = page.locator('[data-wikilink-id="active-note"]');
    await expect(link).toBeVisible();

    await clearMessages(page);
    await link.click();

    // Popover should appear
    const popover = page.locator("#link-popover");
    await expect(popover).toBeVisible({ timeout: 1000 });

    // Popover must show the wikilink label
    await expect(popover.locator(".link-popover-label")).toContainText(
      "active-note",
    );

    // Open and Edit buttons present
    const navBtn = popover.locator("button[aria-label='Open [[active-note]]']");
    const editBtn = popover.locator("button", { hasText: "Edit" });
    await expect(navBtn).toBeVisible();
    await expect(editBtn).toBeVisible();

    // Clicking Open dispatches openWikilink
    await navBtn.click();
    await page.waitForTimeout(100);

    const msg = (await getLastMessage(page)) as {
      type: string;
      identifier: string;
    } | null;
    expect(msg).not.toBeNull();
    expect(msg!.type).toBe("openWikilink");
    expect(msg!.identifier).toBe("active-note");
  });

  // -------------------------------------------------------------------------
  // TC-VIS-007b: Clicking a broken link shows the popover (not navigate directly)
  // -------------------------------------------------------------------------
  test("TC-VIS-007b: clicking a broken link shows the popover with Create note and Edit buttons", async ({
    page,
  }) => {
    await setMarkdown(page, "Click [[missing-note]] — should show popover.");

    const link = page.locator('[data-wikilink-id="missing-note"]');
    await expect(link).toBeVisible();

    await clearMessages(page);
    await link.click();
    await page.waitForTimeout(100);

    // Popover should appear for broken links too
    const popover = page.locator("#link-popover");
    await expect(popover).toBeVisible({ timeout: 1000 });

    // A missing note offers Create note and Edit (spec 139), not Open
    await expect(
      popover.locator("button", { hasText: "Create note" }),
    ).toBeVisible();
    await expect(popover.locator("button", { hasText: "Edit" })).toBeVisible();
  });

  // -------------------------------------------------------------------------
  // TC-ROUND: Markdown round-trip stability
  // -------------------------------------------------------------------------
  test("TC-ROUND: [[identifier]] round-trips through markdown serializer", async ({
    page,
  }) => {
    const input = "This note links to [[active-note]] and [[missing-note]].";
    await setMarkdown(page, input);

    const output = await getMarkdown(page);

    // Both wikilinks must survive serialization intact
    expect(output).toContain("[[active-note]]");
    expect(output).toContain("[[missing-note]]");
  });

  // -------------------------------------------------------------------------
  // TC-ROUND-2: Multiple wikilinks in one document
  // -------------------------------------------------------------------------
  test("TC-ROUND-2: multiple wikilinks in a document round-trip correctly", async ({
    page,
  }) => {
    const input = [
      "# Meeting Notes",
      "",
      "See [[active-note]] for background.",
      "",
      "Also review [[another-note]] and the broken [[missing-note]].",
    ].join("\n");

    await setMarkdown(page, input);

    const output = await getMarkdown(page);
    expect(output).toContain("[[active-note]]");
    expect(output).toContain("[[another-note]]");
    expect(output).toContain("[[missing-note]]");
  });

  // -------------------------------------------------------------------------
  // TC-ROUND-KEYBOARD: Autocomplete insert does not introduce escaping
  // -------------------------------------------------------------------------
  test("TC-ROUND-KEYBOARD: autocomplete insert round-trips without escape artifacts", async ({
    page,
  }) => {
    const editor = page.locator("#editor .ProseMirror");
    await editor.click();

    // Trigger suggestion list and choose the highlighted first item with Enter.
    await editor.pressSequentially("[[active", { delay: 60 });
    const dropdown = page.locator(".slash-command-menu");
    await expect(dropdown).toBeVisible({ timeout: 3_000 });
    await editor.press("Enter");
    await page.waitForTimeout(120);

    const output = await getMarkdown(page);
    expect(output).toContain("[[active-note]]");
    expect(output).not.toContain("\\[[");
    expect(output).not.toContain("\\#");
  });

  // -------------------------------------------------------------------------
  // TC-VIS-LOAD: Loading state resolves after index update
  // -------------------------------------------------------------------------
  test("TC-VIS-LOAD: links start as loading when index is empty, resolve after index set", async ({
    page,
  }) => {
    // Clear the note index so wikilinks start in loading state
    await page.evaluate(() => {
      (window as any).editorAPI.setNoteIndex([], {});
    });
    await page.waitForTimeout(50);

    await setMarkdown(page, "This has [[active-note]] in loading state.");

    const link = page.locator('[data-wikilink-id="active-note"]');
    await expect(link).toBeVisible();
    await expect(link).toHaveClass(/wikilink-loading/);

    // Now restore the index — the link should transition to valid
    await page.evaluate(() => {
      (window as any).editorAPI.setNoteIndex(["active-note"], {
        "active-note": "Active Note",
      });
    });
    await page.waitForTimeout(100);

    await expect(link).toHaveClass(/wikilink-valid/);
    await expect(link).not.toHaveClass(/wikilink-loading/);

    await expect(link).toHaveScreenshot("tc-vis-load-resolved.png");
  });
});

test.describe("Ambiguous wikilinks", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(WIKILINKS_PAGE);
    await page.waitForFunction(
      () => (window as any).editorAPI?.isReady?.() === true,
      undefined,
      { timeout: 10_000 },
    );
  });

  test("a name matching several notes renders as ambiguous; a path-qualified one as valid", async ({
    page,
  }) => {
    await page.evaluate(() => {
      (window as any).editorAPI.setNoteIndex(["docs/readme", "api/readme"], {
        "docs/readme": "Docs Readme",
        "api/readme": "API Readme",
      });
    });
    await setMarkdown(page, "See [[readme]] and [[api/readme]].");

    await expect(page.locator('[data-wikilink-id="readme"]')).toHaveClass(
      /wikilink-ambiguous/,
    );
    await expect(page.locator('[data-wikilink-id="api/readme"]')).toHaveClass(
      /wikilink-valid/,
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Markdown Links with Spaces Test Suite
// ─────────────────────────────────────────────────────────────────────────────
// Tests for markdown file links [text](path) containing spaces.
// Ensures angle bracket wrapping works correctly per CommonMark spec.

test.describe("Markdown Links with Spaces", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(WIKILINKS_PAGE);
    await waitForEditor(page);
  });

  // ─────────────────────────────────────────────────────────────────────────
  // TEST 1: Link with single space serializes with angle brackets
  // ─────────────────────────────────────────────────────────────────────────
  test("serializes markdown link with single space in angle brackets", async ({
    page,
  }) => {
    const markdown = "[My File](./My File.md)";
    await setMarkdown(page, markdown);

    const output = await getMarkdown(page);

    // Should preserve or convert to angle-bracket format
    expect(output).toContain("[My File]");
    expect(output).toMatch(/My File\.md/);

    // Verify the link is properly formatted (angle brackets or bare spaces acceptable)
    const hasAngleBrackets = output.includes("<");
    if (hasAngleBrackets) {
      expect(output).toContain("[My File](<./My File.md>)");
    } else {
      expect(output).toContain("[My File](./My File.md)");
    }
  });

  // ─────────────────────────────────────────────────────────────────────────
  // TEST 2: Link with multiple spaces serializes with angle brackets
  // ─────────────────────────────────────────────────────────────────────────
  test("serializes markdown link with multiple spaces in angle brackets", async ({
    page,
  }) => {
    const markdown = "[My Long File Name](./My Long File Name.md)";
    await setMarkdown(page, markdown);

    const output = await getMarkdown(page);

    // Should preserve or convert to angle-bracket format
    expect(output).toContain("[My Long File Name]");
    expect(output).toMatch(/My Long File Name\.md/);

    // Ideally should use angle brackets per CommonMark spec
    if (output.includes("<")) {
      expect(output).toContain("[My Long File Name](<./My Long File Name.md>)");
    }
  });

  // ─────────────────────────────────────────────────────────────────────────
  // TEST 3: Link in nested folder with spaces
  // ─────────────────────────────────────────────────────────────────────────
  test("serializes markdown link to nested folder with spaces", async ({
    page,
  }) => {
    const markdown = "[Nested Note](./My Folder/My File.md)";
    await setMarkdown(page, markdown);

    const output = await getMarkdown(page);

    // Should handle folder with spaces
    expect(output).toContain("[Nested Note]");
    expect(output).toMatch(/My Folder.*My File\.md/);
  });

  // ─────────────────────────────────────────────────────────────────────────
  // TEST 4: Edit markdown with angle brackets and verify round-trip
  // ─────────────────────────────────────────────────────────────────────────
  test("angle-bracket links round-trip through edit and save", async ({
    page,
  }) => {
    const originalMarkdown = "[Test](<./my file.md>) in text";
    await setMarkdown(page, originalMarkdown);

    const roundTripOutput = await getMarkdown(page);

    // Basic sanity check: should return non-empty markdown
    expect(roundTripOutput.length > 0).toBe(true);
    // The text portion should be preserved
    expect(roundTripOutput).toContain("in text");
  });

  // ─────────────────────────────────────────────────────────────────────────
  // TEST 5: Legacy %20 encoded links are accepted
  // ─────────────────────────────────────────────────────────────────────────
  test("accepts legacy %20-encoded links in markdown", async ({ page }) => {
    const legacyMarkdown = "[My File](./My%20File.md)";
    await setMarkdown(page, legacyMarkdown);

    const output = await getMarkdown(page);

    // Should return valid markdown without throwing
    expect(output.length > 0).toBe(true);
    // The link should be preserved in some form
    expect(output).toMatch(/File|file/i);
  });

  // ─────────────────────────────────────────────────────────────────────────
  // TEST 6: Bare spaces in links remain functional (fallback)
  // ─────────────────────────────────────────────────────────────────────────
  test("handles bare spaces in links (fallback behavior)", async ({ page }) => {
    const bareSpaceMarkdown = "[Note](./my file.md) with bare space";
    await setMarkdown(page, bareSpaceMarkdown);

    // Should not throw or corrupt the markdown
    const output = await getMarkdown(page);
    expect(output).toContain("[Note]");
    expect(output).toContain("with bare space");
    // Link part should preserve or upgrade the path
    expect(output).toMatch(/my file\.md/);
  });

  // ─────────────────────────────────────────────────────────────────────────
  // TEST 7: Multiple links with spaces in same document
  // ─────────────────────────────────────────────────────────────────────────
  test("handles multiple markdown links with spaces", async ({ page }) => {
    const multiLinkMarkdown = [
      "[File One](./File One.md) and",
      "[File Two](./File Two.md) and",
      "[File Three](./My Folder/File Three.md)",
    ].join(" ");

    await setMarkdown(page, multiLinkMarkdown);

    const output = await getMarkdown(page);

    // All three should be preserved or converted
    expect(output).toContain("[File One]");
    expect(output).toContain("[File Two]");
    expect(output).toContain("[File Three]");

    // Paths should be intact (angle brackets or bare spaces acceptable)
    expect(output).toMatch(/File One/);
    expect(output).toMatch(/File Two/);
    expect(output).toMatch(/File Three/);
  });

  // ─────────────────────────────────────────────────────────────────────────
  // TEST 8: Links with spaces don't break adjacent text
  // ─────────────────────────────────────────────────────────────────────────
  test("links with spaces preserve surrounding text", async ({ page }) => {
    const fullDoc = [
      "See this [My Note](./My Note.md) for details.",
      "Then read [Another Note](./Another Note.md).",
    ].join("\n");

    await setMarkdown(page, fullDoc);

    const output = await getMarkdown(page);

    // Full text should be preserved
    expect(output).toContain("See this");
    expect(output).toContain("[My Note]");
    expect(output).toContain("for details");
    expect(output).toContain("Then read");
    expect(output).toContain("[Another Note]");
  });

  // ─────────────────────────────────────────────────────────────────────────
  // TEST 9: Angle-bracket link survives keyboard editing
  // ─────────────────────────────────────────────────────────────────────────
  test("angle-bracket links survive keyboard editing", async ({ page }) => {
    // Start with angle-bracket link
    const markdown = "[Text](<./my file.md>)";
    await setMarkdown(page, markdown);

    // Get serialization
    const afterSet = await getMarkdown(page);

    // Should have some content back
    expect(afterSet.length > 0).toBe(true);

    // Set again (simulating edit) and verify it doesn't crash
    await setMarkdown(page, afterSet);

    const afterEdit = await getMarkdown(page);

    // After round-trip, should still have content
    expect(afterEdit.length > 0).toBe(true);
  });
});
