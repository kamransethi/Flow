import { test, expect, type Frame, type Page } from "@playwright/test";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  launchVSCode,
  waitForEditor,
  MOD,
  type VSCodeSession,
} from "./helpers/launch";

/**
 * Spec 262: invoking Flow: Open feature tour must land in the new tour window
 * with README.md active in the Flow editor, and reopening that folder without
 * the pending-open marker must not force README open again.
 */

const EXTENSION_ID = "kamransethi.gpt-ai-markdown-editor";

async function findFrame(
  window: Awaited<ReturnType<typeof launchVSCode>>["window"],
  probe: (frame: Frame) => Promise<boolean>,
  timeoutMs = 30_000,
): Promise<Frame> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const frame of window.frames()) {
      try {
        if (await probe(frame)) return frame;
      } catch {
        // Navigating or not ours.
      }
    }
    await window.waitForTimeout(300);
  }
  throw new Error(`No matching webview frame within ${timeoutMs}ms`);
}

async function invokeFeatureTour(session: VSCodeSession): Promise<Page> {
  await session.window.keyboard.press(`${MOD}+Shift+P`);
  const input = session.window.locator(".quick-input-widget input").first();
  await expect(input).toBeVisible({ timeout: 15_000 });
  await input.fill(">Open feature tour");
  const command = session.window
    .locator(".quick-input-list .monaco-list-row", {
      hasText: "Open feature tour",
    })
    .first();
  await expect(command).toBeVisible({ timeout: 15_000 });
  const newWindowPromise = session.app.waitForEvent("window", {
    timeout: 45_000,
  });
  await command.click();
  const tourWindow = await newWindowPromise;
  await tourWindow.waitForLoadState("domcontentloaded");
  return tourWindow;
}

test.describe("Feature tour opens README (spec 262)", () => {
  test("command opens README active in the tour window; manual reopen does not", async () => {
    const captureDir = process.env.FLOW_CAPTURE_ACCEPTANCE;
    const sourceDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "flow-tour-open-readme-"),
    );
    fs.copyFileSync(
      path.join(__dirname, "fixtures", "sample.md"),
      path.join(sourceDir, "sample.md"),
    );
    const userDataDir = path.join(sourceDir, ".vscode-user");
    const cacheDir = path.join(
      userDataDir,
      "User",
      "globalStorage",
      EXTENSION_ID,
      "feature-tour",
    );
    const marker = path.join(cacheDir, ".flow-open-readme.json");
    const first = await launchVSCode(
      "sample.md",
      { "flow.aiConnection": "disabled" },
      { workspaceDir: sourceDir },
    );
    try {
      const { window } = first;
      const editor = await waitForEditor(window);
      await expect(editor.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30_000,
      });

      const tourWindow = await invokeFeatureTour(first);

      await expect(
        tourWindow.locator(".tabs-container .tab.active", {
          hasText: "README.md",
        }),
      ).toBeVisible({ timeout: 30_000 });
      const tourFrame = await findFrame(tourWindow, (frame) =>
        frame.evaluate(
          () =>
            !!document.querySelector(".tiptap.ProseMirror") &&
            !!document
              .querySelector(".tiptap.ProseMirror")
              ?.textContent?.includes("Flow feature tour"),
        ),
      );
      await expect(tourFrame.locator(".tiptap.ProseMirror")).toContainText(
        "Flow feature tour",
      );

      if (captureDir) {
        fs.mkdirSync(captureDir, { recursive: true });
        await tourWindow.addStyleTag({
          content: ".notifications-toasts { display: none !important; }",
        });
        await tourWindow.screenshot({
          path: path.join(captureDir, "feature-tour-readme-active.png"),
        });
      }

      // Marker is consumed by the tour window; close the tab so hot exit does
      // not restore it on the manual reopen below.
      await expect
        .poll(() => fs.existsSync(marker), { timeout: 5_000 })
        .toBe(false);
      await tourWindow.keyboard.press(`${MOD}+w`);
      await tourWindow.waitForTimeout(500);
      await first.teardown("feature-tour-open-readme");

      const second = await launchVSCode(
        "README.md",
        { "flow.aiConnection": "disabled" },
        {
          workspaceDir: cacheDir,
          userDataDir,
          openFile: false,
          skipSettle: true,
        },
      );
      try {
        await expect(second.window.locator(".monaco-workbench")).toBeVisible({
          timeout: 15_000,
        });
        await second.window.waitForTimeout(3_000);
        await expect(
          second.window.locator(".tabs-container .tab", {
            hasText: "README.md",
          }),
        ).toHaveCount(0);
        expect(fs.existsSync(marker)).toBe(false);
        if (captureDir) {
          await second.window.addStyleTag({
            content: ".notifications-toasts { display: none !important; }",
          });
          await second.window.screenshot({
            path: path.join(captureDir, "feature-tour-manual-reopen.png"),
          });
        }
      } finally {
        await second.teardown("feature-tour-open-readme-manual");
      }
    } finally {
      await first.teardown("feature-tour-open-readme-cleanup");
      fs.rmSync(sourceDir, { recursive: true, force: true, maxRetries: 20 });
    }
  });

  test("re-invoking surfaces README in an already-open tour window", async () => {
    const sourceDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "flow-tour-open-readme-again-"),
    );
    fs.copyFileSync(
      path.join(__dirname, "fixtures", "sample.md"),
      path.join(sourceDir, "sample.md"),
    );
    const userDataDir = path.join(sourceDir, ".vscode-user");
    const marker = path.join(
      userDataDir,
      "User",
      "globalStorage",
      EXTENSION_ID,
      "feature-tour",
      ".flow-open-readme.json",
    );
    const session = await launchVSCode(
      "sample.md",
      { "flow.aiConnection": "disabled" },
      { workspaceDir: sourceDir },
    );
    try {
      const editor = await waitForEditor(session.window);
      await expect(editor.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30_000,
      });
      const tourWindow = await invokeFeatureTour(session);
      await expect(
        tourWindow.locator(".tabs-container .tab.active", {
          hasText: "README.md",
        }),
      ).toBeVisible({ timeout: 30_000 });
      await tourWindow.keyboard.press(`${MOD}+w`);
      await tourWindow.waitForTimeout(800);
      await expect(
        tourWindow.locator(".tabs-container .tab.active", {
          hasText: "README.md",
        }),
      ).toHaveCount(0);

      await session.window.bringToFront().catch(() => undefined);
      await session.window.keyboard.press(`${MOD}+Shift+P`);
      const input = session.window.locator(".quick-input-widget input").first();
      await expect(input).toBeVisible({ timeout: 15_000 });
      await input.fill(">Open feature tour");
      await session.window
        .locator(".quick-input-list .monaco-list-row", {
          hasText: "Open feature tour",
        })
        .first()
        .click();
      await expect(
        tourWindow.locator(".tabs-container .tab.active", {
          hasText: "README.md",
        }),
      ).toBeVisible({ timeout: 30_000 });
      await expect
        .poll(() => fs.existsSync(marker), { timeout: 5_000 })
        .toBe(false);
      await session.window.waitForTimeout(1_000);
      for (const extra of session.app.windows()) {
        if (extra === session.window || extra === tourWindow) continue;
        await expect(
          extra.locator(".tabs-container .tab.active", {
            hasText: "README.md",
          }),
        ).toBeVisible({ timeout: 30_000 });
      }
    } finally {
      await session.teardown("feature-tour-open-readme-again");
      fs.rmSync(sourceDir, { recursive: true, force: true, maxRetries: 20 });
    }
  });
});
