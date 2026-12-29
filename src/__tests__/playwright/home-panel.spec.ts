/**
 * Flow Home sidebar (spec 160) — Playwright tests.
 *
 * Drives the real `src/webview/home-panel/index.tsx` bundle the way the
 * extension host does: a flattened `{ type: "homeSnapshot", snapshot }`
 * message. The host side (snapshot builder, action map) is covered by Jest.
 */

import { test, expect, type Page } from "@playwright/test";
import {
  makeSetup,
  makeSkills,
  makeSnapshot,
  makeWorkspace,
} from "../webview/home-panel/homeFixtures";

const PAGE_URL = "/home-panel.html";

const fixtureSnapshot = () =>
  makeSnapshot({
    workspace: makeWorkspace(),
    skills: makeSkills(),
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
  test("@smoke renders the Note, Workspace, Skills and Setup tabs", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await load(page);
    const tabs = page.getByRole("tab");
    await expect(tabs).toHaveCount(4);
    await expect(tabs.nth(0)).toContainText("Note");
    await expect(tabs.nth(1)).toContainText("Workspace");
    await expect(tabs.nth(2)).toContainText("Skills");
    await expect(tabs.nth(3)).toContainText("Setup");
    await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toBeVisible();
  });

  test("all four tabs fit a 320px sidebar without clipping", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await load(page);
    const fit = await page.evaluate(() => {
      const list = document.querySelector<HTMLElement>(
        ".home-tabs [role=tablist]",
      )!;
      const listRight = list.getBoundingClientRect().right;
      return Array.from(
        list.querySelectorAll<HTMLElement>("[role=tab]"),
        (tab) => {
          const label = tab.querySelector<HTMLElement>(".ui-tab-label")!;
          return {
            inside: tab.getBoundingClientRect().right <= listRight + 0.5,
            whole: label.scrollWidth <= label.clientWidth,
          };
        },
      );
    });
    expect(fit).toEqual(
      Array.from({ length: 4 }, () => ({ inside: true, whole: true })),
    );
  });

  test("arrow keys move between tabs and tell the host", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await load(page);
    await page.getByRole("tab").nth(0).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab").nth(1)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab").nth(2)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab").nth(3)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("tab").nth(2)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("tab").nth(1)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await posted(page)).toContainEqual({
      type: "homeSetTab",
      tab: "setup",
    });
  });

  test("clicking an action row posts homeRunAction with its id", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await load(page);
    await page.getByRole("button", { name: "Flow settings" }).click();
    expect(await posted(page)).toContainEqual({
      type: "homeRunAction",
      actionId: "settings",
    });
    await page.getByRole("button", { name: "Search notes" }).click();
    expect(await posted(page)).toContainEqual({
      type: "homeRunAction",
      actionId: "search",
    });
  });

  test("Skills tab shows Installed and Sources, with Remove in red", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await load(page);
    await page.getByRole("tab", { name: /Skills/ }).click();
    await expect(page.getByText("Installed · 3")).toBeVisible();
    await expect(page.getByText("Sources · 3")).toBeVisible();
    await expect(page.getByText("Updated 3 min ago")).toBeVisible();
    const remove = page.getByRole("button", {
      name: "Remove acme/agent-skills",
    });
    const color = await remove.evaluate((el) => getComputedStyle(el).color);
    const [r, g, b] = color.match(/\d+/g)?.map(Number) ?? [0, 0, 0];
    expect(r).toBeGreaterThan(g + 40);
    expect(r).toBeGreaterThan(b + 40);
    await remove.click();
    expect(await posted(page)).toContainEqual({
      type: "homeRunAction",
      actionId: "src:remove",
    });
  });

  test("the mini graph hides its labels at 220px", async ({ page }) => {
    await page.setViewportSize({ width: 420, height: 640 });
    await load(page);
    const labels = page.locator(".home-graph-label");
    await expect(labels.first()).toBeVisible();
    await page.setViewportSize({ width: 220, height: 640 });
    await expect(labels).toHaveCount(0);
    await expect(page.locator(".home-graph svg")).toBeVisible();
  });

  test("@smoke shows the status strip, opens Workspace and renders the Share card", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await load(page);
    const strip = page.locator(".home-share-strip");
    await expect(strip).toContainText("3 changes not shared");
    await strip.click();
    await expect(page.getByRole("tab", { name: /Workspace/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByText("Main workspace")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Save & share 3" }),
    ).toBeEnabled();
    await expect(
      page.getByRole("button", { name: "Get latest" }),
    ).toBeDisabled();
    await expect(page.getByText("Last shared by Alex · 2h ago")).toBeVisible();
    await expect(page.locator("details.home-health")).not.toHaveAttribute(
      "open",
      "",
    );
    await page.getByRole("button", { name: /Website Redesign/ }).click();
    expect(await posted(page)).toContainEqual({
      type: "homeRunAction",
      actionId: "share:diff:Website Redesign.md",
    });
    await expect(page.locator("body")).not.toContainText(/\bgit\b/i);
  });
});
