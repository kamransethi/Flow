/**
 * Playwright Wikilink Stress Test Suite
 *
 * Tests all wikilink patterns from the note-management stress vault:
 *   TC-STRESS-001  — Basic [[target]] renders as wikilink node
 *   TC-STRESS-002  — Aliased [[target|alias]] shows alias text
 *   TC-STRESS-003  — Heading anchor [[target#section]] resolves via base identifier
 *   TC-STRESS-004  — Anchor + alias [[target#section|alias]] shows alias, resolves correctly
 *   TC-STRESS-005  — Broken link [[missing]] shows wikilink-broken class
 *   TC-STRESS-006  — Non-markdown file target [[data/file.csv]] resolves if in index
 *   TC-STRESS-007  — Embedded ![[file]] renders with wikilink-embedded class
 *   TC-STRESS-008  — Broken anchor [[valid-note#missing-section]] counts as valid (base exists)
 *   TC-STRESS-ROUND-ALIAS   — [[target|alias]] round-trips through serializer
 *   TC-STRESS-ROUND-ANCHOR  — [[target#anchor]] round-trips through serializer
 *   TC-STRESS-ROUND-COMBO   — [[target#anchor|alias]] round-trips through serializer
 *   TC-STRESS-ROUND-EMBED   — ![[target]] round-trips through serializer
 *   TC-STRESS-FULL          — Multi-section document: all valid links valid, broken broken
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
  await page.waitForTimeout(100);
}

async function getMarkdown(page: Page): Promise<string> {
  return page.evaluate(() => (window as any).editorAPI.getMarkdown());
}

async function setNoteIndex(
  page: Page,
  ids: string[],
  titles: Record<string, string> = {},
): Promise<void> {
  await page.evaluate(
    ({ ids, titles }) => {
      (window as any).editorAPI.setNoteIndex(ids, titles);
    },
    { ids, titles },
  );
  await page.waitForTimeout(50);
}

// ---------------------------------------------------------------------------
// Stress vault note index — all valid files in the vault
// ---------------------------------------------------------------------------

const VAULT_NOTES = [
  "architecture/api-gateway",
  "architecture/message-queue",
  "architecture/system-overview",
  "note-policy/note-policy-overview",
  "note-policy/tagging-rules",
  "note-policy/linking-guidelines",
  "note-policy/priority-matrix",
  "notebooks/notebook-guide",
  "notebooks/note-submission-format",
  "notebooks/flat-file-import",
  "decisions/review-workflow",
  "decisions/merge-proposal",
  "decisions/archive-reasons",
  "decisions/export-generation",
  "integrations/tag-mapping",
  "integrations/sync-service-integration",
  "integrations/soft-sync-vs-hard-sync",
  "workflow/tagging-engine",
  "workflow/note-orchestration",
  "workflow/review-checklist",
  "workflow/note-intake",
  // Non-markdown files
  "data/notebook-codes.txt",
  "data/error-codes.txt",
  "data/note-limits-2024-q4.csv",
  "data/sample-notes.csv",
];

const VAULT_TITLES: Record<string, string> = {
  "architecture/api-gateway": "API Gateway",
  "architecture/message-queue": "Message Queue",
  "architecture/system-overview": "System Overview",
  "note-policy/note-policy-overview": "Note Policy Overview",
  "note-policy/tagging-rules": "Tagging Rules",
  "note-policy/linking-guidelines": "Linking Guidelines",
  "note-policy/priority-matrix": "Note Priority Matrix",
  "notebooks/notebook-guide": "Notebook Guide",
  "notebooks/note-submission-format": "Note Submission Format",
  "notebooks/flat-file-import": "Flat File Import",
  "decisions/review-workflow": "Review Workflow",
  "decisions/merge-proposal": "Merge Proposal",
  "decisions/archive-reasons": "Archive Reasons",
  "decisions/export-generation": "Export Generation",
  "integrations/tag-mapping": "Tag Mapping",
  "integrations/sync-service-integration": "Sync Service Integration",
  "integrations/soft-sync-vs-hard-sync": "Soft Sync vs Hard Sync",
  "workflow/tagging-engine": "Tagging Engine",
  "workflow/note-orchestration": "Note Orchestration Flow",
  "workflow/review-checklist": "Review Checklist",
  "workflow/note-intake": "Note Intake",
  "data/notebook-codes.txt": "notebook-codes.txt",
  "data/error-codes.txt": "error-codes.txt",
  "data/note-limits-2024-q4.csv": "note-limits-2024-q4.csv",
  "data/sample-notes.csv": "sample-notes.csv",
};

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

test.describe("Wikilink Stress Test Suite", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(WIKILINKS_PAGE);
    await waitForEditor(page);
    await setNoteIndex(page, VAULT_NOTES, VAULT_TITLES);
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-001: Basic [[target]] renders as wikilink node
  // -------------------------------------------------------------------------
  test("TC-STRESS-001: basic [[target]] renders as wikilink node", async ({
    page,
  }) => {
    await setMarkdown(page, "See [[workflow/note-orchestration]] for details.");

    const link = page.locator("[data-wikilink]");
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute(
      "data-wikilink-id",
      "workflow/note-orchestration",
    );
    await expect(link).toHaveClass(/wikilink-valid/);
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-002: Aliased [[target|alias]] shows alias text
  // -------------------------------------------------------------------------
  test("TC-STRESS-002: aliased [[target|alias]] shows alias text, not identifier", async ({
    page,
  }) => {
    await setMarkdown(
      page,
      "Submit via [[workflow/note-intake|quick capture]] process.",
    );

    const link = page.locator("[data-wikilink]");
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute(
      "data-wikilink-id",
      "workflow/note-intake",
    );
    await expect(link).toHaveText("quick capture");
    await expect(link).toHaveClass(/wikilink-valid/);
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-003: Heading anchor [[target#section]] resolves via base identifier
  // -------------------------------------------------------------------------
  test("TC-STRESS-003: [[target#section]] resolves valid when base note exists", async ({
    page,
  }) => {
    await setMarkdown(
      page,
      "See [[note-policy/priority-matrix#high-priority]] for priorities.",
    );

    const link = page.locator("[data-wikilink]");
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute(
      "data-wikilink-id",
      "note-policy/priority-matrix#high-priority",
    );
    await expect(link).toHaveClass(/wikilink-valid/);
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-004: Anchor + alias [[target#section|alias]]
  // -------------------------------------------------------------------------
  test("TC-STRESS-004: [[target#section|alias]] shows alias and resolves valid", async ({
    page,
  }) => {
    await setMarkdown(
      page,
      "Based on [[note-policy/priority-matrix#high-priority|Priority level]].",
    );

    const link = page.locator("[data-wikilink]");
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute(
      "data-wikilink-id",
      "note-policy/priority-matrix#high-priority",
    );
    await expect(link).toHaveText("Priority level");
    await expect(link).toHaveClass(/wikilink-valid/);
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-005: Broken link [[missing]] shows wikilink-broken class
  // -------------------------------------------------------------------------
  test("TC-STRESS-005: [[broken-target]] renders as broken", async ({
    page,
  }) => {
    await setMarkdown(
      page,
      "The [[workflow/duplicate-detection]] module is unimplemented.",
    );

    const link = page.locator("[data-wikilink]");
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute(
      "data-wikilink-id",
      "workflow/duplicate-detection",
    );
    await expect(link).toHaveClass(/wikilink-broken/);
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-006: Non-markdown file target [[data/file.csv]]
  // -------------------------------------------------------------------------
  test("TC-STRESS-006: non-markdown [[data/file.csv]] resolves if in index", async ({
    page,
  }) => {
    await setMarkdown(
      page,
      "Note limits are in [[data/note-limits-2024-q4.csv]].",
    );

    const link = page.locator("[data-wikilink]");
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute(
      "data-wikilink-id",
      "data/note-limits-2024-q4.csv",
    );
    await expect(link).toHaveClass(/wikilink-valid/);
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-007: Embedded ![[file]] renders with wikilink-embedded class
  // -------------------------------------------------------------------------
  test("TC-STRESS-007: ![[file]] renders with wikilink-embedded class", async ({
    page,
  }) => {
    await setMarkdown(page, "Embed: ![[data/note-limits-2024-q4.csv]]");

    const link = page.locator("[data-wikilink]");
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute(
      "data-wikilink-id",
      "data/note-limits-2024-q4.csv",
    );
    await expect(link).toHaveAttribute("data-wikilink-embedded", "");
    await expect(link).toHaveClass(/wikilink-embedded/);
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-008: Broken anchor [[valid-note#nonexistent-section]] → valid
  // (anchor existence is not validated, only the base note)
  // -------------------------------------------------------------------------
  test("TC-STRESS-008: [[valid-note#missing-section]] resolves valid (base exists)", async ({
    page,
  }) => {
    await setMarkdown(
      page,
      "See [[note-policy/priority-matrix#normal]] for details.",
    );

    const link = page.locator("[data-wikilink]");
    await expect(link).toBeVisible();
    // base note (priority-matrix) IS in the index → valid
    await expect(link).toHaveClass(/wikilink-valid/);
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-ROUND-ALIAS: [[target|alias]] round-trips
  // -------------------------------------------------------------------------
  test("TC-STRESS-ROUND-ALIAS: [[target|alias]] round-trips through serializer", async ({
    page,
  }) => {
    const md =
      "Check the [[integrations/sync-service-integration|Sync service integration]] now.";
    await setMarkdown(page, md);
    const out = await getMarkdown(page);
    expect(out).toContain(
      "[[integrations/sync-service-integration|Sync service integration]]",
    );
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-ROUND-ANCHOR: [[target#anchor]] round-trips
  // -------------------------------------------------------------------------
  test("TC-STRESS-ROUND-ANCHOR: [[target#anchor]] round-trips through serializer", async ({
    page,
  }) => {
    const md = "See [[note-policy/tagging-rules#max-tags]] for limits.";
    await setMarkdown(page, md);
    const out = await getMarkdown(page);
    expect(out).toContain("[[note-policy/tagging-rules#max-tags]]");
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-ROUND-COMBO: [[target#anchor|alias]] round-trips
  // -------------------------------------------------------------------------
  test("TC-STRESS-ROUND-COMBO: [[target#anchor|alias]] round-trips through serializer", async ({
    page,
  }) => {
    const md =
      "Based on [[decisions/archive-reasons#stale-content|archive notice]].";
    await setMarkdown(page, md);
    const out = await getMarkdown(page);
    expect(out).toContain(
      "[[decisions/archive-reasons#stale-content|archive notice]]",
    );
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-ROUND-EMBED: ![[target]] round-trips
  // -------------------------------------------------------------------------
  test("TC-STRESS-ROUND-EMBED: ![[target]] round-trips through serializer", async ({
    page,
  }) => {
    const md = "Data: ![[data/sample-notes.csv]]";
    await setMarkdown(page, md);
    const out = await getMarkdown(page);
    expect(out).toContain("![[data/sample-notes.csv]]");
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-FULL: Full note-orchestration.md document
  // -------------------------------------------------------------------------
  test("TC-STRESS-FULL: multi-section document — valid links valid, broken broken", async ({
    page,
  }) => {
    // Self-contained stand-in for the former note-orchestration.md fixture.
    // Exercises the same valid identifiers (all present in VAULT_NOTES) plus a
    // broken identifier (workflow/duplicate-detection, absent from the index), all in
    // paragraph/blockquote context the minimal harness renders.
    const md = [
      "# Note Orchestration",
      "",
      "The orchestration flow begins at [[workflow/note-intake]] and feeds the [[workflow/tagging-engine]].",
      "",
      "Decisions are backed by [[note-policy/note-policy-overview]] and produce output via [[decisions/export-generation]].",
      "",
      "Note data is sourced from [[integrations/sync-service-integration]] using [[data/sample-notes.csv]].",
      "",
      "The [[workflow/duplicate-detection]] note is not yet part of the vault and should render as broken.",
    ].join("\n");

    await setMarkdown(page, md);
    // Allow rendering
    await page.waitForTimeout(200);

    const allLinks = page.locator("[data-wikilink]");
    const count = await allLinks.count();
    expect(count).toBeGreaterThan(5);

    // Known valid identifiers in paragraph/blockquote context (not in tables or lists,
    // since the minimal harness only includes paragraph + blockquote extensions)
    const validIds = [
      "workflow/note-intake",
      "decisions/export-generation",
      "workflow/tagging-engine",
      "note-policy/note-policy-overview",
      "integrations/sync-service-integration",
      "data/sample-notes.csv",
    ];
    for (const id of validIds) {
      const link = page.locator(`[data-wikilink-id="${id}"]`).first();
      await expect(link, `${id} should be valid`).toHaveClass(/wikilink-valid/);
    }

    // Known broken identifier in this document
    const brokenLink = page.locator(
      '[data-wikilink-id="workflow/duplicate-detection"]',
    );
    await expect(brokenLink).toHaveClass(/wikilink-broken/);
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-MULTI: multiple wikilink patterns in one paragraph
  // -------------------------------------------------------------------------
  test("TC-STRESS-MULTI: mixed patterns coexist in one document", async ({
    page,
  }) => {
    const md = [
      "Basic: [[workflow/note-orchestration]]",
      "Aliased: [[workflow/note-intake|intake]]",
      "Anchored: [[note-policy/priority-matrix#high-priority]]",
      "Combo: [[note-policy/priority-matrix#high|High priority]]",
      "Broken: [[workflow/duplicate-detection]]",
      "CSV: [[data/sample-notes.csv]]",
      "Embed: ![[data/note-limits-2024-q4.csv]]",
    ].join("\n\n");

    await setMarkdown(page, md);
    await page.waitForTimeout(200);

    // Each paragraph should have exactly one wikilink node
    const allLinks = page.locator("[data-wikilink]");
    expect(await allLinks.count()).toBe(7);

    // Alias text
    const aliasLink = page.locator('[data-wikilink-id="workflow/note-intake"]');
    await expect(aliasLink).toHaveText("intake");

    // Anchor+alias text
    const comboLink = page.locator(
      '[data-wikilink-id="note-policy/priority-matrix#high"]',
    );
    await expect(comboLink).toHaveText("High priority");

    // Broken
    await expect(
      page.locator('[data-wikilink-id="workflow/duplicate-detection"]'),
    ).toHaveClass(/wikilink-broken/);

    // Embedded
    await expect(
      page.locator('[data-wikilink-id="data/note-limits-2024-q4.csv"]'),
    ).toHaveClass(/wikilink-embedded/);
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-TABLE-001: Wikilinks inside GFM table cells render as nodes
  // -------------------------------------------------------------------------
  test("TC-STRESS-TABLE-001: wikilinks in table cells render as nodes, not raw text", async ({
    page,
  }) => {
    const md = [
      "| File | Description |",
      "| ---- | ----------- |",
      "| [[architecture/system-overview]] | High-level platform architecture |",
      "| [[architecture/api-gateway]] | REST/async API layer |",
    ].join("\n");

    await setMarkdown(page, md);
    await page.waitForTimeout(150);

    // Both table-cell wikilinks should render as nodes
    const links = page.locator("[data-wikilink]");
    await expect(links).toHaveCount(2);

    const first = page.locator(
      '[data-wikilink-id="architecture/system-overview"]',
    );
    await expect(first).toBeVisible();
    await expect(first).toHaveClass(/wikilink-valid/);

    const second = page.locator(
      '[data-wikilink-id="architecture/api-gateway"]',
    );
    await expect(second).toBeVisible();
    await expect(second).toHaveClass(/wikilink-valid/);
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-TABLE-002: Broken wikilinks in table cells get broken state
  // -------------------------------------------------------------------------
  test("TC-STRESS-TABLE-002: broken wikilinks in table cells show broken class", async ({
    page,
  }) => {
    const md = [
      "| Link | Status |",
      "| ---- | ------ |",
      "| [[workflow/duplicate-detection]] | broken |",
      "| [[workflow/note-orchestration]] | valid |",
    ].join("\n");

    await setMarkdown(page, md);
    await page.waitForTimeout(150);

    const brokenLink = page.locator(
      '[data-wikilink-id="workflow/duplicate-detection"]',
    );
    await expect(brokenLink).toHaveClass(/wikilink-broken/);

    const validLink = page.locator(
      '[data-wikilink-id="workflow/note-orchestration"]',
    );
    await expect(validLink).toHaveClass(/wikilink-valid/);
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-TABLE-003: Anchor wikilinks in table cells resolve via base id
  // Note: [[target|alias]] uses | which conflicts with GFM table column syntax;
  // alias wikilinks cannot be used inside table cells without escaping.
  // This test verifies anchor wikilinks (which use # not |) work in table cells.
  // -------------------------------------------------------------------------
  test("TC-STRESS-TABLE-003: anchor wikilinks in table cells resolve valid", async ({
    page,
  }) => {
    const md = [
      "| Section | Description |",
      "| ------- | ----------- |",
      "| [[note-policy/priority-matrix#high-priority]] | High priority |",
      "| [[note-policy/tagging-rules#max-tags]] | Max tags |",
    ].join("\n");

    await setMarkdown(page, md);
    await page.waitForTimeout(150);

    const priorityLink = page.locator(
      '[data-wikilink-id="note-policy/priority-matrix#high-priority"]',
    );
    await expect(priorityLink).toBeVisible();
    await expect(priorityLink).toHaveClass(/wikilink-valid/);

    const dtiLink = page.locator(
      '[data-wikilink-id="note-policy/tagging-rules#max-tags"]',
    );
    await expect(dtiLink).toBeVisible();
    await expect(dtiLink).toHaveClass(/wikilink-valid/);
  });

  // -------------------------------------------------------------------------
  // TC-STRESS-LIST-001: Wikilinks inside bullet list items render as nodes
  // -------------------------------------------------------------------------
  test("TC-STRESS-LIST-001: wikilinks in bullet list items render as nodes", async ({
    page,
  }) => {
    const md = [
      "- See [[workflow/note-orchestration]] for orchestration",
      "- Refer to [[note-policy/priority-matrix]] for priorities",
      "- Broken: [[workflow/duplicate-detection]]",
    ].join("\n");

    await setMarkdown(page, md);
    await page.waitForTimeout(150);

    const links = page.locator("[data-wikilink]");
    await expect(links).toHaveCount(3);

    await expect(
      page.locator('[data-wikilink-id="workflow/note-orchestration"]'),
    ).toHaveClass(/wikilink-valid/);
    await expect(
      page.locator('[data-wikilink-id="note-policy/priority-matrix"]'),
    ).toHaveClass(/wikilink-valid/);
    await expect(
      page.locator('[data-wikilink-id="workflow/duplicate-detection"]'),
    ).toHaveClass(/wikilink-broken/);
  });
});
