import { test, expect, Page } from "@playwright/test";
import path from "path";

const HARNESS = `file://${path.resolve(__dirname, "harness", "toc-pane.html")}`;

// Helper: navigate to harness and wait until the Inspector API is ready
async function loadHarness(page: Page) {
  await page.goto(HARNESS);
  await page.waitForFunction(() => !!(window as any).tocPaneAPI, {
    timeout: 10_000,
  });
}

// Helper: switch to Properties tab
async function openProperties(page: Page) {
  await page.evaluate(() =>
    (window as any).tocPaneAPI.setActiveTab("properties"),
  );
}

// Helper: switch to Links tab
async function openLinks(page: Page) {
  await page.evaluate(() => (window as any).tocPaneAPI.setActiveTab("links"));
}

const GROUP_TITLE = ".inspector-group-title";

// ── Tabs ─────────────────────────────────────────────────────────────────────

test.describe("@smoke Inspector — tabs", () => {
  test("Outline tab is active by default", async ({ page }) => {
    await loadHarness(page);
    await expect(page.locator(".inspector.is-open")).toHaveCount(1);
    await expect(
      page.locator('[role="tab"][data-tab="outline"]'),
    ).toHaveAttribute("aria-selected", "true");
    await expect(
      page.locator('[role="tab"][data-tab="properties"]'),
    ).toHaveAttribute("aria-selected", "false");
  });

  test("Shows Outline, Properties, Links and Local graph tabs and no Search tab", async ({
    page,
  }) => {
    await loadHarness(page);
    await expect(page.locator('.inspector [role="tab"]')).toHaveCount(4);
    await expect(
      page.locator('[role="tab"][data-tab="localGraph"]'),
    ).toHaveCount(1);
    await expect(page.locator('[role="tab"][data-tab="search"]')).toHaveCount(
      0,
    );
    await expect(page.locator('[role="tab"][data-tab="links"]')).toHaveCount(1);
  });

  test("Clicking Properties tab shows the properties panel", async ({
    page,
  }) => {
    await loadHarness(page);
    await page.click('[role="tab"][data-tab="properties"]');
    await expect(
      page.locator('.inspector-tab-panel[data-tab="properties"]'),
    ).toBeVisible();
    await expect(
      page.locator('.inspector-tab-panel[data-tab="outline"]'),
    ).toBeHidden();
  });

  test("Clicking Links tab shows the links panel", async ({ page }) => {
    await loadHarness(page);
    await page.click('[role="tab"][data-tab="links"]');
    await expect(
      page.locator('.inspector-tab-panel[data-tab="links"]'),
    ).toBeVisible();
  });

  test("Outline lists headings and navigates when one is clicked", async ({
    page,
  }) => {
    await loadHarness(page);
    await page.evaluate(() =>
      (window as any).tocPaneAPI.setAnchors([
        {
          id: "h1",
          textContent: "Title",
          level: 1,
          itemIndex: 0,
          pos: 1,
          isActive: false,
        },
        {
          id: "h2",
          textContent: "Section",
          level: 2,
          itemIndex: 1,
          pos: 20,
          isActive: true,
        },
      ]),
    );
    const items = page.locator(".inspector-outline-item");
    await expect(items).toHaveCount(2);
    await expect(page.locator(".inspector-outline-item.is-active")).toHaveText(
      "Section",
    );
    await items.first().click();
    expect(
      await page.evaluate(() => (window as any).tocPaneAPI.getNavigated()),
    ).toEqual(["h1"]);
  });

  test("Outline shows an empty state without headings", async ({ page }) => {
    await loadHarness(page);
    await expect(page.locator(".ui-empty-state")).toContainText(
      "No headings yet",
    );
  });

  test("Close button hides the Inspector", async ({ page }) => {
    await loadHarness(page);
    await page.click(".inspector .ui-side-panel-close");
    await expect(page.locator(".inspector.is-open")).toHaveCount(0);
  });
});

// ── Front Matter section ─────────────────────────────────────────────────────

test.describe("@smoke Inspector — Properties tab", () => {
  test("Core keys (Status, Icon, Title, Description, Category) render even with null frontmatter", async ({
    page,
  }) => {
    await loadHarness(page);
    await openProperties(page);

    // All 5 core keys should appear as labels
    const labels = page.locator(".inspector-prop-label");
    await expect(labels.filter({ hasText: "Status" })).toHaveCount(1);
    await expect(labels.filter({ hasText: "Icon" })).toHaveCount(1);
    await expect(labels.filter({ hasText: "Title" })).toHaveCount(1);
    await expect(labels.filter({ hasText: "Description" })).toHaveCount(1);
    await expect(labels.filter({ hasText: "Category" })).toHaveCount(1);
  });

  test("Front matter group header is visible", async ({ page }) => {
    await loadHarness(page);
    await openProperties(page);

    await expect(
      page.locator(GROUP_TITLE).filter({ hasText: "Front matter" }),
    ).toHaveCount(1);
  });

  test("setFrontmatter populates fields from YAML", async ({ page }) => {
    await loadHarness(page);
    await openProperties(page);

    await page.evaluate(() => {
      (window as any).tocPaneAPI.setFrontmatter(
        "Status: Active\nDate: 2025-06-01\nURL: https://example.com\nCustomField: hello",
      );
    });

    // Custom field should appear
    const customLabel = page.locator(".inspector-prop-label", {
      hasText: "CustomField",
    });
    await expect(customLabel).toHaveCount(1);

    // Date field renders as a text input with the provided value
    const dateRow = page.locator(".inspector-prop-row", {
      has: page.locator(".inspector-prop-label", { hasText: "Date" }),
    });
    await expect(dateRow.locator(".inspector-prop-input")).toHaveValue(
      "2025-06-01",
    );
  });

  test("Status field renders as a colored pill button", async ({ page }) => {
    await loadHarness(page);
    await openProperties(page);

    await page.evaluate(() => {
      (window as any).tocPaneAPI.setFrontmatter("Status: Done");
    });

    // Both status and category render as pills; verify count and that "Done" appears
    const pills = page.locator(".inspector-pill");
    await expect(pills).toHaveCount(2);
    await expect(pills.filter({ hasText: "Done" })).toHaveCount(1);
  });

  test("Clicking status pill opens dropdown with suggested statuses", async ({
    page,
  }) => {
    await loadHarness(page);
    await openProperties(page);

    await page.evaluate(() => {
      (window as any).tocPaneAPI.setFrontmatter("Status: Draft");
    });

    await page.locator(".inspector-pill").first().click();
    await expect(page.locator(".ui-menu")).toBeVisible();

    const options = page.locator('[role="menuitemradio"]');
    const optionCount = await options.count();
    expect(optionCount).toBeGreaterThan(3);
  });

  test("Clicking the status pill again closes its menu instead of stacking", async ({
    page,
  }) => {
    // Bug: clicking the Properties status pill twice showed two dropdowns.
    await loadHarness(page);
    await openProperties(page);
    await page.evaluate(() => {
      (window as any).tocPaneAPI.setFrontmatter("Status: Done");
    });
    const pill = page.locator(".inspector-pill").first();
    await pill.click();
    await expect(page.locator(".ui-menu")).toHaveCount(1);
    await pill.click();
    await expect(page.locator(".ui-menu")).toHaveCount(0);
  });

  test("Category pill opens a styled category dropdown and toggles closed", async ({
    page,
  }) => {
    // Bug: the category dropdown had no CSS and its labels spilled over the panel.
    await loadHarness(page);
    await openProperties(page);
    await page.evaluate(() => {
      (window as any).tocPaneAPI.setFrontmatter("Category: Purple");
    });
    const pill = page.locator(".inspector-pill", { hasText: "Purple" });
    await pill.click();
    const dropdown = page.locator(".cat-dropdown");
    await expect(dropdown).toBeVisible();
    expect(await dropdown.evaluate((el) => getComputedStyle(el).display)).toBe(
      "grid",
    );
    await pill.click();
    await expect(dropdown).toHaveCount(0);
  });

  test("Selecting a status option dispatches flowPropertyChange event", async ({
    page,
  }) => {
    await loadHarness(page);
    await openProperties(page);

    await page.evaluate(() => {
      (window as any).tocPaneAPI.setFrontmatter("Status: Draft");
      // Listen for the custom event
      (window as any).__lastPropertyChange = null;
      window.addEventListener("flowPropertyChange", (e: Event) => {
        (window as any).__lastPropertyChange = (e as CustomEvent).detail;
      });
    });

    await page.locator(".inspector-pill").first().click();
    await page
      .locator('[role="menuitemradio"]', { hasText: "Active" })
      .first()
      .click();

    const detail = await page.evaluate(
      () => (window as any).__lastPropertyChange,
    );
    expect(detail).not.toBeNull();
    expect(detail.key).toBe("Status");
    expect(detail.value).toBe("Active");
  });

  test("setFrontmatter(null) shows only core keys with empty values", async ({
    page,
  }) => {
    await loadHarness(page);
    await openProperties(page);

    // Set then clear
    await page.evaluate(() => {
      (window as any).tocPaneAPI.setFrontmatter(
        "Status: Active\nCustom: value",
      );
    });
    await page.evaluate(() => {
      (window as any).tocPaneAPI.setFrontmatter(null);
    });

    // Custom field should be gone
    const customLabel = page.locator(".inspector-prop-label", {
      hasText: "Custom",
    });
    await expect(customLabel).toHaveCount(0);
    // Core keys still present
    await expect(
      page.locator(".inspector-prop-label", { hasText: "Status" }),
    ).toHaveCount(1);
  });
});

// ── History section ───────────────────────────────────────────────────────────

test.describe("@smoke Inspector — History", () => {
  test("History group header is visible in the Properties tab", async ({
    page,
  }) => {
    await loadHarness(page);
    await openProperties(page);

    await expect(
      page.locator(GROUP_TITLE).filter({ hasText: "History" }),
    ).toHaveCount(1);
  });

  test("Opening Properties tab for the first time triggers git history request", async ({
    page,
  }) => {
    await loadHarness(page);
    // Switch to properties — should trigger onGitHistoryRequest
    await page.click('[role="tab"][data-tab="properties"]');

    const reqs = await page.evaluate(() =>
      (window as any).tocPaneAPI.getHistoryRequests(),
    );
    expect(reqs.length).toBe(1);
  });

  test("setGitHistory renders commit list", async ({ page }) => {
    await loadHarness(page);
    await openProperties(page);

    await page.evaluate(() => {
      (window as any).tocPaneAPI.setGitHistory([
        {
          hash: "abc1234def",
          shortHash: "abc1234",
          message: "feat: add feature",
          date: 1748822400,
          author: "Alice",
        },
        {
          hash: "bcd2345efg",
          shortHash: "bcd2345",
          message: "fix: bug fix",
          date: 1748736000,
          author: "Bob",
        },
      ]);
    });

    // The history always starts with a "Current changes" working-tree row that
    // also carries the .inspector-commit class, so 2 commits = 3 rows.
    const commits = page.locator(".inspector-commit");
    await expect(commits).toHaveCount(3);

    const firstHash = page.locator(".inspector-commit-hash").first();
    await expect(firstHash).toContainText("abc1234");

    const firstMsg = page.locator(".inspector-commit-message").first();
    await expect(firstMsg).toContainText("feat: add feature");
  });

  test('setGitHistory with empty array shows "No git history found"', async ({
    page,
  }) => {
    await loadHarness(page);
    await openProperties(page);

    await page.evaluate(() => {
      (window as any).tocPaneAPI.setGitHistory([]);
    });

    const empty = page.locator(".ui-empty-state", {
      hasText: "No git history found",
    });
    await expect(empty).toHaveCount(1);
  });

  test("Clicking a commit triggers diff request with correct hash", async ({
    page,
  }) => {
    await loadHarness(page);
    await openProperties(page);

    await page.evaluate(() => {
      (window as any).tocPaneAPI.setGitHistory([
        {
          hash: "abc1234def",
          shortHash: "abc1234",
          message: "feat: add feature",
          date: 1748822400,
        },
      ]);
    });

    // Skip the "Current changes" working-tree row and click the first commit.
    await page.click(".inspector-commit:not(.inspector-commit-working)");
    const reqs = await page.evaluate(() =>
      (window as any).tocPaneAPI.getDiffRequests(),
    );
    expect(reqs).toContain("abc1234def");
  });
});

// ── Diff overlay ──────────────────────────────────────────────────────────────

test.describe("@smoke Inspector — Diff overlay", () => {
  test("showDiffOverlay renders a full-panel overlay with diff content", async ({
    page,
  }) => {
    await loadHarness(page);
    await openProperties(page);

    await page.evaluate(() => {
      const diff = [
        "diff --git a/notes/todo.md b/notes/todo.md",
        "--- a/notes/todo.md",
        "+++ b/notes/todo.md",
        "@@ -1,3 +1,4 @@",
        " # Todo",
        "+- New item",
        " - Old item",
      ].join("\n");
      (window as any).tocPaneAPI.showDiffOverlay(
        diff,
        "abc1234def5678",
        "feat: add feature",
      );
    });

    const overlay = page.locator(".diff-overlay");
    await expect(overlay).toBeVisible();

    // The overlay uses CodeMirror MergeView — check the merge container is mounted
    // rather than asserting internal CM class names which may change.
    await expect(
      page.locator(".diff-overlay-merge .cm-mergeView"),
    ).toBeVisible();
  });

  test("Back button in diff overlay hides the overlay", async ({ page }) => {
    await loadHarness(page);
    await openProperties(page);

    await page.evaluate(() => {
      (window as any).tocPaneAPI.showDiffOverlay(
        "+ added line",
        "abc1234",
        "test commit",
      );
    });

    await expect(page.locator(".diff-overlay")).toBeVisible();
    await page.click(".diff-overlay-back");
    await expect(page.locator(".diff-overlay")).toHaveCount(0);
  });
});

// ── Links tab ─────────────────────────────────────────────────────────────────

const REF = (key: string, extra: Record<string, unknown> = {}) => ({
  key,
  notePath: `notes/${key}.md`,
  title: `Note ${key}`,
  fragment: null,
  occurrenceCount: 1,
  broken: false,
  ...extra,
});

test.describe("@smoke Inspector — Links tab", () => {
  test("Shows a loading state until the first reply", async ({ page }) => {
    await loadHarness(page);
    await openLinks(page);
    await expect(page.locator(".inspector-loading")).toContainText(
      "Loading links",
    );
  });

  test("setReferences renders Backlinks and Outgoing links groups with counts", async ({
    page,
  }) => {
    await loadHarness(page);
    await openLinks(page);

    await page.evaluate(
      ([outgoing, backlinks]) =>
        (window as any).tocPaneAPI.setReferences(outgoing, backlinks),
      [[REF("b")], [REF("c")]],
    );

    const titles = page.locator(GROUP_TITLE);
    await expect(titles.filter({ hasText: "Backlinks" })).toHaveCount(1);
    await expect(titles.filter({ hasText: "Outgoing links" })).toHaveCount(1);
    await expect(
      page.locator('[data-group="backlinks"] .ui-badge').first(),
    ).toHaveText("1");
    await expect(page.locator(".inspector-link")).toHaveCount(2);
  });

  test("Broken links carry a danger badge", async ({ page }) => {
    await loadHarness(page);
    await openLinks(page);
    await page.evaluate(
      ([outgoing]) => (window as any).tocPaneAPI.setReferences(outgoing, []),
      [[REF("gone", { broken: true })]],
    );
    const row = page.locator(".inspector-link.is-broken");
    await expect(row).toHaveCount(1);
    await expect(row.locator(".ui-badge")).toHaveText("Broken");
  });

  test("Clicking a link posts openFileLink for that note", async ({ page }) => {
    await loadHarness(page);
    await openLinks(page);
    await page.evaluate(
      ([outgoing]) => (window as any).tocPaneAPI.setReferences(outgoing, []),
      [[REF("b")]],
    );
    await page.evaluate(() => (window as any).tocPaneAPI.clearMessages());
    await page.click(".inspector-link");
    const messages = await page.evaluate(() =>
      (window as any).tocPaneAPI.getMessagesPosted(),
    );
    expect(messages).toContainEqual({
      type: "openFileLink",
      path: "notes/b.md",
    });
  });

  test("Empty outgoing and backlinks show one graceful empty state", async ({
    page,
  }) => {
    await loadHarness(page);
    await openLinks(page);

    await page.evaluate(() => (window as any).tocPaneAPI.setReferences([], []));

    await expect(
      page.locator(".ui-empty-state", { hasText: "No links yet" }),
    ).toHaveCount(1);
  });

  test("An empty group explains itself while the other has links", async ({
    page,
  }) => {
    await loadHarness(page);
    await openLinks(page);
    await page.evaluate(
      ([outgoing]) => (window as any).tocPaneAPI.setReferences(outgoing, []),
      [[REF("b")]],
    );
    await expect(
      page.locator(".ui-empty-state", { hasText: "No backlinks yet" }),
    ).toHaveCount(1);
  });

  test("Links tab has a refresh button", async ({ page }) => {
    await loadHarness(page);
    await openLinks(page);

    const refreshBtn = page.locator(".inspector-refresh");
    await expect(refreshBtn).toHaveCount(1);
    await expect(refreshBtn).toBeEnabled();
    await expect(refreshBtn).toHaveAttribute("aria-label", "Refresh links");
  });

  test("Refresh button posts refreshDocumentLinks message when clicked", async ({
    page,
  }) => {
    await loadHarness(page);
    await openLinks(page);

    await page.evaluate(() => (window as any).tocPaneAPI.clearMessages());
    await page.click(".inspector-refresh");

    const messages = await page.evaluate(() =>
      (window as any).tocPaneAPI.getMessagesPosted(),
    );
    expect(messages).toContainEqual({ type: "refreshDocumentLinks" });
  });

  test("Refresh button is disabled and busy after a click and resets after setReferences", async ({
    page,
  }) => {
    await loadHarness(page);
    await openLinks(page);

    await page.click(".inspector-refresh");

    await expect(page.locator(".inspector-refresh")).toBeDisabled();
    await expect(page.locator(".inspector-refresh.is-refreshing")).toHaveCount(
      1,
    );

    await page.evaluate(
      ([outgoing]) => (window as any).tocPaneAPI.setReferences(outgoing, []),
      [[REF("a")]],
    );

    await expect(page.locator(".inspector-refresh")).toBeEnabled();
    await expect(page.locator(".inspector-refresh.is-refreshing")).toHaveCount(
      0,
    );
    await expect(
      page.locator('[data-group="outgoing-links"] .ui-badge').first(),
    ).toHaveText("1");
  });

  test("Clicking refresh does not collapse the groups", async ({ page }) => {
    await loadHarness(page);
    await openLinks(page);
    await page.evaluate(
      ([outgoing]) => (window as any).tocPaneAPI.setReferences(outgoing, []),
      [[REF("a")]],
    );

    await page.click(".inspector-refresh");
    await expect(page.locator(".inspector-group").first()).toHaveJSProperty(
      "open",
      true,
    );
  });

  test("A group collapses when its header is clicked", async ({ page }) => {
    await loadHarness(page);
    await openLinks(page);
    await page.evaluate(
      ([outgoing]) => (window as any).tocPaneAPI.setReferences(outgoing, []),
      [[REF("a")]],
    );
    await page.locator('[data-group="outgoing-links"] summary').click();
    await expect(
      page.locator('[data-group="outgoing-links"]'),
    ).toHaveJSProperty("open", false);
  });
});
