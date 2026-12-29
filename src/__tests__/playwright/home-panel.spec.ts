/**
 * Flow Home sidebar (spec 160, one-column left panel spec 242) — Playwright
 * tests. Drives the real `src/webview/home-panel/index.tsx` bundle the way
 * the extension host does: a flattened `{ type: "homeSnapshot", snapshot }`
 * message.
 */

import { test, expect, type Page } from "@playwright/test";
import {
  makeLeft,
  makeSetup,
  makeSnapshot,
  makeWorkspace,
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

test.describe("Flow Home panel", () => {
  test("@smoke renders one column with no tabs, header actions and section order", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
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
    const text = (await page.locator(".home-app").innerText()).toLowerCase();
    const at = (s: string) => text.indexOf(s.toLowerCase());
    expect(at("Main workspace")).toBeGreaterThanOrEqual(0);
    expect(at("Main workspace")).toBeLessThan(at("Needs attention"));
    expect(at("Needs attention")).toBeLessThan(at("Continue"));
    expect(at("Continue")).toBeLessThan(at("This note"));
    expect(at("This note")).toBeLessThan(at("Create"));
    expect(at("Create")).toBeLessThan(at("Workspace health"));
    await expect(page.locator("details.home-health")).not.toHaveAttribute(
      "open",
      "",
    );
  });

  test("overflow menu lists Skills library, Get started, Settings and Show log", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await load(page);
    await page.getByRole("button", { name: "More actions" }).click();
    const items = page.getByRole("menuitem");
    await expect(items).toHaveCount(4);
    await expect(items.nth(0)).toContainText("Skills library");
    await expect(items.nth(1)).toContainText("Get started");
    await expect(items.nth(2)).toContainText("Settings");
    await expect(items.nth(3)).toContainText("Show log");
    await items.nth(2).click();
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
    const brand = page.locator(".home-brand");
    await brand.click();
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

  test("focus message opens Workspace health and scrolls to a section", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await load(page);
    await expect(page.locator(".home-brand")).toBeVisible();
    await post(page, { type: "homeFocusSection", section: "health" });
    await expect(page.locator("details.home-health")).toHaveAttribute(
      "open",
      "",
    );
  });

  test("shows at most 3 attention items with View all", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto(PAGE_URL);
    await page.waitForFunction(() =>
      (
        window as unknown as { __posted: Array<{ type: string }> }
      ).__posted.some((m) => m.type === "homeReady"),
    );
    const items = Array.from({ length: 4 }, (_, i) => ({
      id: `p${i}`,
      problem: `Problem ${i}`,
      actionLabel: "Open note",
      actionId: `open:${i}`,
    }));
    await post(page, {
      type: "homeSnapshot",
      snapshot: makeSnapshot({
        left: makeLeft({ attention: items, attentionTotal: items.length }),
      }),
    });
    await expect(page.getByText("Problem 0")).toBeVisible();
    await expect(page.getByText("Problem 3")).toHaveCount(0);
    await page.getByRole("button", { name: "View all 4" }).click();
    await expect(page.getByText("Problem 3")).toBeVisible();
  });

  test("shows one designed state line with at most one action", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto(PAGE_URL);
    await page.waitForFunction(() =>
      (
        window as unknown as { __posted: Array<{ type: string }> }
      ).__posted.some((m) => m.type === "homeReady"),
    );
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
});
