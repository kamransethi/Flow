/**
 * Document-surface chrome parity for the two lightweight custom editors
 * (CLI diagrams and .ofk files): both sit on the shared PanelShell header and
 * status bar with the same 48px header, 16px inset and 12px desk inset as the
 * larger viewers.
 */
import { test, expect, type Page } from "@playwright/test";

async function box(
  page: Page,
  selector: string,
): Promise<{
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}> {
  return page.locator(selector).evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
    };
  });
}

async function headerGeometry(page: Page) {
  return page.evaluate(() => {
    const rect = (selector: string) => {
      const box = document.querySelector(selector)!.getBoundingClientRect();
      return {
        left: box.left,
        top: box.top,
        right: box.right,
        bottom: box.bottom,
        width: box.width,
        height: box.height,
      };
    };
    const header = document.querySelector(".ui-panel-shell-header")!;
    const mark = document.querySelector(".ui-panel-shell-mark")!;
    const style = getComputedStyle(header);
    return {
      header: rect(".ui-panel-shell-header"),
      headerPadLeft: style.paddingLeft,
      mark: rect(".ui-panel-shell-mark"),
      markRadius: getComputedStyle(mark).borderRadius,
      statusbar: rect(".flow-statusbar"),
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    };
  });
}

test.describe("Document surface chrome parity @smoke", () => {
  test("CLI diagram editor uses the shared PanelShell chrome", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 720 });
    await page.goto("/cli-diagram-panel.html");
    await expect(page.locator(".ui-panel-shell-header")).toBeVisible();
    await expect(page.locator(".ui-panel-shell-name")).toHaveText("D2");
    await expect(page.locator(".ui-panel-shell-file")).toHaveText("arch.d2");
    const geometry = await headerGeometry(page);
    expect(geometry.header.height).toBe(48);
    expect(geometry.headerPadLeft).toBe("16px");
    expect(geometry.header.left).toBe(0);
    expect(geometry.header.width).toBe(geometry.viewportWidth);
    expect(geometry.mark.width).toBe(28);
    expect(geometry.mark.height).toBe(28);
    expect(geometry.markRadius).toBe("6px");
    expect(geometry.statusbar.height).toBe(24);
    expect(geometry.viewportHeight - geometry.statusbar.bottom).toBeCloseTo(
      0,
      1,
    );
    const desk = await page.evaluate(() => {
      const r = (s: string) =>
        document.querySelector(s)!.getBoundingClientRect();
      return {
        bodyLeft: r(".cli-diagram-body").left,
        bodyTop: r(".cli-diagram-body").top,
        bodyRight: r(".cli-diagram-body").right,
        bodyBottom: r(".cli-diagram-body").bottom,
        paneLeft: r(".cli-diagram-preview-pane").left,
        paneTop: r(".cli-diagram-preview-pane").top,
        paneRight: r(".cli-diagram-preview-pane").right,
        paneBottom: r(".cli-diagram-preview-pane").bottom,
      };
    });
    expect(desk.paneLeft - desk.bodyLeft).toBeCloseTo(12, 1);
    expect(desk.paneTop - desk.bodyTop).toBeCloseTo(12, 1);
    expect(desk.bodyRight - desk.paneRight).toBeCloseTo(12, 1);
    expect(desk.bodyBottom - desk.paneBottom).toBeCloseTo(12, 1);
  });

  test("OpenFlowKit file editor uses the shared PanelShell chrome", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 720 });
    await page.goto("/ofk-file-editor.html");
    await expect(page.locator(".ui-panel-shell-header")).toBeVisible();
    await expect(page.locator(".ui-panel-shell-name")).toHaveText(
      "OpenFlowKit",
    );
    await expect(page.locator(".ui-panel-shell-file")).toHaveText(
      "flow-diagram.ofk",
    );
    const geometry = await headerGeometry(page);
    expect(geometry.header.height).toBe(48);
    expect(geometry.headerPadLeft).toBe("16px");
    expect(geometry.mark.width).toBe(28);
    expect(geometry.markRadius).toBe("6px");
    expect(geometry.statusbar.height).toBe(24);
    expect(geometry.viewportHeight - geometry.statusbar.bottom).toBeCloseTo(
      0,
      1,
    );
    await page.waitForSelector(".cli-diagram-preview-pane");
    const preview = await box(page, ".cli-diagram-preview-pane");
    const content = await box(page, ".cli-diagram-body");
    expect(preview.left - content.left).toBeCloseTo(12, 1);
    expect(preview.top - content.top).toBeCloseTo(12, 1);
    expect(content.right - preview.right).toBeCloseTo(12, 1);
    expect(content.bottom - preview.bottom).toBeCloseTo(12, 1);
    await expect(page.locator(".cli-diagram-source-pane")).toBeHidden();
    await page.getByRole("button", { name: "Edit source" }).click();
    const source = await box(page, ".cli-diagram-source-pane");
    const splitPreview = await box(page, ".cli-diagram-preview-pane");
    expect(source.width).toBeGreaterThan(100);
    expect(source.left - splitPreview.right).toBeCloseTo(12, 1);
    expect(content.right - source.right).toBeCloseTo(12, 1);
  });
});
