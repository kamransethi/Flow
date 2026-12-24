import { test, expect, type Frame, type Page } from "@playwright/test";
import { launchVSCode } from "./helpers/launch";

/** The Office viewer's webview frame, once a document canvas has mounted. */
async function findOfficeFrame(
  window: Page,
  timeoutMs = 20_000,
): Promise<Frame> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const frame of window.frames()) {
      if (!frame.url().includes("vscode-webview")) continue;
      try {
        const mounted = await frame.evaluate(
          () => !!document.querySelector(".office-viewer-host canvas"),
        );
        if (mounted) return frame;
      } catch {
        // Frame is navigating or not ours; keep looking.
      }
    }
    await window.waitForTimeout(500);
  }
  throw new Error(`Office viewer did not render within ${timeoutMs}ms`);
}

async function findSpreadsheetFrame(
  window: Page,
  timeoutMs = 20_000,
): Promise<Frame> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const frame of window.frames()) {
      if (!frame.url().includes("vscode-webview")) continue;
      try {
        const mounted = await frame.evaluate(
          () => !!document.querySelector("#ironcalc-root"),
        );
        if (mounted) return frame;
      } catch {
        // Frame is navigating or not ours; keep looking.
      }
    }
    await window.waitForTimeout(500);
  }
  throw new Error(`Spreadsheet editor did not render within ${timeoutMs}ms`);
}

function webviewProblems(messages: string[]): string[] {
  return messages.filter((m) =>
    /Content Security Policy|Refused to|Failed to fetch|\[ooxml\]|worker/i.test(
      m,
    ),
  );
}

test.describe("Office viewer", () => {
  test("a .docx opened from the Explorer uses the Office viewer by default", async () => {
    const session = await launchVSCode("sample.md");
    try {
      const consoleMessages: string[] = [];
      session.window.on("console", (m) => consoleMessages.push(m.text()));
      await session.window
        .getByRole("treeitem", { name: "report.docx" })
        .dblclick();
      const frame = await findOfficeFrame(session.window);
      await expect(frame.locator(".office-page-count")).toHaveText("/ 2", {
        timeout: 20_000,
      });
      await expect(frame.locator(".office-viewer-host")).toContainText(
        "Page 1 alpha",
      );
      await expect(session.window).toHaveTitle(/report\.docx/);
      await expect(
        session.window.locator(".tab.dirty", { hasText: "report.docx" }),
      ).toHaveCount(0);
      expect(webviewProblems(consoleMessages)).toEqual([]);
    } finally {
      await session.teardown("office-docx");
    }
  });

  test("a .pptx opens in the Office viewer and navigates slides", async () => {
    const session = await launchVSCode("sample.md");
    try {
      const consoleMessages: string[] = [];
      session.window.on("console", (m) => consoleMessages.push(m.text()));
      await session.window
        .getByRole("treeitem", { name: "deck.pptx" })
        .dblclick();
      const frame = await findOfficeFrame(session.window);
      await expect(frame.locator(".office-page-count")).toHaveText("/ 3", {
        timeout: 20_000,
      });
      await expect(frame.locator(".office-viewer-host")).toContainText(
        "Slide 1 alpha",
        { timeout: 20_000 },
      );
      await frame.getByRole("button", { name: "Next slide" }).click();
      await expect(frame.locator(".office-page-input")).toHaveValue("2");
      await expect(frame.locator(".office-viewer-host")).toContainText(
        "Slide 2 beta",
        { timeout: 20_000 },
      );
      await expect(session.window).toHaveTitle(/deck\.pptx/);
      expect(webviewProblems(consoleMessages)).toEqual([]);
    } finally {
      await session.teardown("office-pptx");
    }
  });

  test("a .xlsx still opens the Spreadsheet editor", async () => {
    const session = await launchVSCode("sample.md");
    try {
      await session.window
        .getByRole("treeitem", { name: "sheet.xlsx" })
        .dblclick();
      const frame = await findSpreadsheetFrame(session.window);
      await expect(frame.locator("#ironcalc-root")).toBeVisible();
      await expect(session.window).toHaveTitle(/sheet\.xlsx/);
    } finally {
      await session.teardown("office-xlsx-spreadsheet");
    }
  });
});
