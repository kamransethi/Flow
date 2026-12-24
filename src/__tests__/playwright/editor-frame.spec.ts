/**
 * Editor frame geometry: the paper card and the Properties panel share one
 * desk inset, align at the top, clear the statusbar, and sit on the measured
 * ribbon height (same 72px ribbon as the Office viewer). Also checks the
 * Find bar and shared PanelShell header alignment.
 */
import { test, expect, type Page } from "@playwright/test";

type Box = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

async function openFrame(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/editor-frame.html");
  await expect(page.locator(".inspector.is-open")).toBeVisible();
}

test.describe("Editor frame alignment @smoke", () => {
  test("paper and Properties share the desk inset and clear the statusbar", async ({
    page,
  }) => {
    await openFrame(page);
    const geometry = await page.evaluate(() => {
      const box = (selector: string): Box => {
        const rect = document.querySelector(selector)!.getBoundingClientRect();
        return {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        };
      };
      return {
        titlebar: box(".flow-titlebar"),
        toolbar: box(".formatting-toolbar"),
        statusbar: box(".flow-statusbar"),
        paper: box(".editor-paper"),
        inspector: box(".inspector.is-open"),
        viewportWidth: window.innerWidth,
      };
    });

    expect(geometry.titlebar.height).toBe(48);
    expect(geometry.toolbar.height).toBe(72);
    expect(geometry.statusbar.height).toBe(24);
    expect(geometry.paper.top - geometry.toolbar.bottom).toBeCloseTo(12, 1);
    expect(geometry.inspector.top - geometry.toolbar.bottom).toBeCloseTo(12, 1);
    expect(
      Math.abs(geometry.paper.top - geometry.inspector.top),
    ).toBeLessThanOrEqual(0.5);
    expect(geometry.paper.left).toBeCloseTo(12, 1);
    expect(geometry.viewportWidth - geometry.inspector.right).toBeCloseTo(
      12,
      1,
    );
    expect(geometry.inspector.left - geometry.paper.right).toBeCloseTo(12, 1);
    expect(geometry.statusbar.top - geometry.inspector.bottom).toBeCloseTo(
      12,
      1,
    );
  });

  test("without a statusbar the Properties panel keeps its bottom inset", async ({
    page,
  }) => {
    await openFrame(page);
    const bottomGap = await page.evaluate(() => {
      document.querySelector(".flow-statusbar")?.remove();
      const inspector = document
        .querySelector(".inspector.is-open")!
        .getBoundingClientRect();
      return window.innerHeight - inspector.bottom;
    });
    expect(bottomGap).toBeCloseTo(12, 1);
  });

  test("Find sits below the ribbon and uses the right desk inset", async ({
    page,
  }) => {
    await openFrame(page);
    const geometry = await page.evaluate(() => {
      const bar = document.createElement("div");
      bar.className = "ui-find-bar";
      document.body.append(bar);
      const find = bar.getBoundingClientRect();
      const toolbar = document
        .querySelector(".formatting-toolbar")!
        .getBoundingClientRect();
      return {
        topGap: find.top - toolbar.bottom,
        rightGap: window.innerWidth - find.right,
      };
    });
    expect(geometry.topGap).toBeCloseTo(4, 1);
    expect(geometry.rightGap).toBeCloseTo(12, 1);
  });

  test("panel shell header matches the editor titlebar", async ({ page }) => {
    await openFrame(page);
    const geometry = await page.evaluate(() => {
      const titlebar = document.querySelector(".flow-titlebar")!;
      const brand = document.querySelector(".flow-brandmark")!;
      const header = document.createElement("header");
      header.className = "ui-panel-shell-header";
      const mark = document.createElement("span");
      mark.className = "ui-panel-shell-mark";
      const tag = document.createElement("span");
      tag.className = "ui-panel-shell-tag";
      tag.textContent = "Offline";
      header.append(mark, tag);
      document.body.append(header);
      const titleStyle = getComputedStyle(titlebar);
      const headerStyle = getComputedStyle(header);
      return {
        titlebarPadLeft: titleStyle.paddingLeft,
        headerPadLeft: headerStyle.paddingLeft,
        titlebarHeight: titlebar.getBoundingClientRect().height,
        headerHeight: header.getBoundingClientRect().height,
        brandRadius: getComputedStyle(brand).borderRadius,
        markRadius: getComputedStyle(mark).borderRadius,
        tagBorder: getComputedStyle(tag).borderTopWidth,
        tagBoxSizing: getComputedStyle(tag).boxSizing,
      };
    });

    expect(geometry.headerPadLeft).toBe(geometry.titlebarPadLeft);
    expect(geometry.headerPadLeft).toBe("16px");
    expect(geometry.headerHeight).toBe(geometry.titlebarHeight);
    expect(geometry.markRadius).toBe(geometry.brandRadius);
    expect(geometry.tagBorder).toBe("1px");
    expect(geometry.tagBoxSizing).toBe("border-box");
  });
});
