/**
 * Flow Home stewardship cockpit (spec 246 one column, spec 267 slice 1) —
 * Playwright tests. Drives the real `src/webview/home-panel/index.tsx` bundle
 * the way the extension host does: a flattened `{ type: "homeSnapshot",
 * snapshot }` message.
 */

import { test, expect, type Page } from "@playwright/test";
import {
  makeLeft,
  makeSetup,
  makeShare,
  makeSnapshot,
  makeWorkspace,
  makeZeroFrontmatterPipeline,
} from "../webview/home-panel/homeFixtures";

const PAGE_URL = "/home-panel.html";

const fixtureSnapshot = () =>
  makeSnapshot({
    workspace: makeWorkspace(),
    setup: makeSetup(),
  });

async function post(page: Page, data: unknown): Promise<void> {
  await page.evaluate(
    (m) => window.dispatchEvent(new MessageEvent("message", { data: m })),
    data,
  );
}

async function load(page: Page): Promise<void> {
  await page.goto(PAGE_URL);
  await page.waitForFunction(() =>
    (window as unknown as { __posted: Array<{ type: string }> }).__posted.some(
      (m) => m.type === "homeReady",
    ),
  );
  await post(page, { type: "homeSnapshot", snapshot: fixtureSnapshot() });
}

const posted = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __posted: Array<Record<string, unknown>> })
        .__posted,
  );

test.describe("Flow Home cockpit", () => {
  test("@smoke renders one column without leftovers and with tier-1 Inbox above Pipeline", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await load(page);
    await expect(page.getByRole("tab")).toHaveCount(0);
    await expect(page.locator(".home-brand")).toHaveText("Flow");
    const header = page.locator(".home-header");
    await expect(
      header.getByRole("button", { name: "New note" }),
    ).toBeVisible();
    await expect(
      header.getByRole("button", { name: "More actions" }),
    ).toBeVisible();
    await expect(page.locator(".home-share-strip")).toHaveCount(0);
    await expect(page.locator("#section-share")).toHaveCount(0);
    const text = (await page.locator(".home-app").innerText()).toLowerCase();
    const at = (s: string) => text.indexOf(s.toLowerCase());
    expect(at("Inbox")).toBeGreaterThanOrEqual(0);
    expect(at("Inbox")).toBeLessThan(at("Pipeline"));
    expect(at("Pipeline")).toBeLessThan(at("Docs"));
    expect(at("Docs")).toBeLessThan(at("Continue"));
    expect(at("Continue")).toBeLessThan(at("This note"));
    for (const gone of ["get started", "create", "workspace health"]) {
      expect(text).not.toContain(gone);
    }
    await expect(page.locator("#section-attention")).toHaveCount(0);
    await expect(page.locator("#section-health")).toHaveCount(0);
    await expect(page.locator("#section-create")).toHaveCount(0);
  });

  test("overflow menu lists Settings and Show log by default", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await load(page);
    await page.getByRole("button", { name: "More actions" }).click();
    const items = page.getByRole("menuitem");
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText("Settings");
    await expect(items.nth(1)).toContainText("Show log");
    await items.nth(0).click();
    expect(await posted(page)).toContainEqual({
      type: "homeRunAction",
      actionId: "settings",
    });
  });

  test("keyboard: Tab reaches New note then More actions, Enter opens the menu, Escape closes it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await load(page);
    await page.locator(".home-brand").click();
    const header = page.locator(".home-header");
    await header.getByRole("button", { name: "New note" }).focus();
    await page.keyboard.press("Tab");
    const more = header.getByRole("button", { name: "More actions" });
    await expect(more).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test("@smoke shows the status strip, Share card, file diff action and no Git words", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await load(page);
    await post(page, {
      type: "homeSnapshot",
      snapshot: makeSnapshot({
        workspace: makeWorkspace(),
        setup: makeSetup(),
        share: makeShare(),
      }),
    });
    const strip = page.locator(".home-share-strip");
    await expect(strip).toContainText("3 changes not shared");
    await expect(page.getByText("Main workspace")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Save & share 3" }),
    ).toBeEnabled();
    await expect(
      page.getByRole("button", { name: "Get latest" }),
    ).toBeDisabled();
    await expect(page.getByText("Last shared by Alex · 2h ago")).toBeVisible();
    await page.getByRole("button", { name: /Website Redesign/ }).click();
    expect(await posted(page)).toContainEqual({
      type: "homeRunAction",
      actionId: "share:diff:Website Redesign.md",
    });
    await expect(page.locator("body")).not.toContainText(/\bgit\b/i);
  });

  test("focus message scrolls to a named section", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await load(page);
    await post(page, { type: "homeFocusSection", section: "docs" });
    await expect(page.locator("#section-docs")).toBeVisible();
  });

  test("shows at most 3 Inbox items with View all and hides at 0", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await load(page);
    const items = Array.from({ length: 4 }, (_, i) => ({
      id: `p${i}`,
      kind: "comment" as const,
      problem: `Problem ${i}`,
      actionLabel: "Open note",
      actionId: `open:${i}`,
    }));
    await post(page, {
      type: "homeSnapshot",
      snapshot: makeSnapshot({
        left: makeLeft({ inbox: items, inboxTotal: items.length }),
      }),
    });
    await expect(page.getByText("Problem 0")).toBeVisible();
    await expect(page.getByText("Problem 3")).toHaveCount(0);
    await page.getByRole("button", { name: "View all 4" }).click();
    await expect(page.getByText("Problem 3")).toBeVisible();
    await post(page, {
      type: "homeSnapshot",
      snapshot: makeSnapshot({
        left: makeLeft({ inbox: [], inboxTotal: 0 }),
      }),
    });
    await expect(page.locator("#section-inbox")).toHaveCount(0);
  });

  test("shows one designed state line with at most one action", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await load(page);
    await post(page, {
      type: "homeSnapshot",
      snapshot: makeSnapshot({
        left: makeLeft({
          state: {
            kind: "noFolder",
            text: "Open a folder to see your notes.",
            actionLabel: "Open folder",
            actionId: "openFolder",
          },
        }),
      }),
    });
    const state = page.locator(".home-state");
    await expect(state).toContainText("Open a folder to see your notes.");
    await expect(state.getByRole("button")).toHaveCount(1);
  });

  test("@smoke filters the Docs mini sheet from Pipeline chips", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await load(page);
    const docs = page.locator("#section-docs");
    await expect(docs.locator("tbody tr")).toHaveCount(8);
    const headers = await docs.locator("thead th").allInnerTexts();
    expect(headers.map((h) => h.trim())).toEqual(["Title", "Status", "Owner"]);
    const group = page.getByRole("group", { name: "Filter docs by status" });
    await expect(group).toBeVisible();
    const inProgress = group.getByRole("button", { name: /In progress/ });
    await expect(inProgress).toHaveAttribute("aria-pressed", "false");
    await inProgress.click();
    await expect(inProgress).toHaveAttribute("aria-pressed", "true");
    await expect(docs.locator("tbody tr")).toHaveCount(2);
    await expect(docs.locator("tbody tr").first()).toContainText("In progress");
    await group.getByRole("button", { name: /No status/ }).click();
    await expect(docs.locator("tbody tr")).toHaveCount(2);
    const missingLabels = await docs
      .locator(".home-status-pill")
      .allInnerTexts();
    expect(missingLabels.sort()).toEqual(["No frontmatter", "No status"]);
    await group.getByRole("button", { name: /^All/ }).click();
    await expect(docs.locator("tbody tr")).toHaveCount(8);
  });

  test("Owner column is hidden at 240px and shown at 320px and 480px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 240, height: 900 });
    await load(page);
    const ownerHeader = page.locator("#section-docs thead .home-docs-owner");
    await expect(ownerHeader).toBeHidden();
    await page.setViewportSize({ width: 320, height: 900 });
    await expect(ownerHeader).toBeVisible();
    await expect(
      page.locator("#section-docs tbody .home-docs-owner").first(),
    ).toBeVisible();
    await page.setViewportSize({ width: 480, height: 900 });
    await expect(ownerHeader).toBeVisible();
    await expect(page.locator("#section-docs tbody tr")).toHaveCount(8);
  });

  test("zero-frontmatter fixture shows guidance and No frontmatter pills", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await load(page);
    await post(page, {
      type: "homeSnapshot",
      snapshot: makeSnapshot({
        left: makeLeft({ pipeline: makeZeroFrontmatterPipeline() }),
      }),
    });
    await expect(page.locator("#section-pipeline")).toContainText(
      "No frontmatter yet",
    );
    await expect(page.getByRole("group")).toHaveCount(0);
    const pills = page.locator("#section-docs .home-status-pill");
    await expect(pills).toHaveCount(3);
    for (const pill of await pills.all()) {
      await expect(pill).toHaveText("No frontmatter");
    }
  });

  test("status pill menu writes via HOME_SET_STATUS, shows conflict and undo", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 480, height: 900 });
    await load(page);
    const pill = page.getByRole("button", {
      name: "Status for Alpha Plan: In progress",
    });
    await expect(pill).toHaveAttribute("aria-haspopup", "menu");
    await pill.click();
    const menu = page.getByRole("menu", {
      name: "Change status for Alpha Plan",
    });
    await expect(menu).toBeVisible();
    await menu.getByRole("menuitem", { name: "Done", exact: true }).click();
    expect(await posted(page)).toContainEqual({
      type: "homeSetStatus",
      workspacePath: "/ws",
      notePath: "Alpha Plan.md",
      value: "Done",
      expectedMtime: 1_700_000_000_000,
    });
    await post(page, {
      type: "homeStatusResult",
      ok: false,
      kind: "conflict",
      message:
        "This note changed on disk after the sheet loaded. Nothing was written; reload the sheet and try again.",
      canUndo: true,
      notePath: "Alpha Plan.md",
    });
    const notice = page.locator(".home-status-notice");
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("This note changed on disk");
    await notice.getByRole("button", { name: "Undo" }).click();
    expect(await posted(page)).toContainEqual({
      type: "homeUndoStatus",
      workspacePath: "/ws",
    });
  });

  test("keyboard and ARIA: pill menu opens with Enter, closes with Escape and restores focus", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 480, height: 900 });
    await load(page);
    const pill = page.getByRole("button", {
      name: "Status for Alpha Plan: In progress",
    });
    await pill.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", {
      name: "Change status for Alpha Plan",
    });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(pill).toBeFocused();
    const chips = page.getByRole("group", { name: "Filter docs by status" });
    await expect(chips.getByRole("button").first()).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("Open full sheet posts the sheet action id", async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 900 });
    await load(page);
    await page.getByRole("button", { name: "Open full sheet" }).click();
    expect(await posted(page)).toContainEqual({
      type: "homeRunAction",
      actionId: "openSheets",
    });
  });
});
