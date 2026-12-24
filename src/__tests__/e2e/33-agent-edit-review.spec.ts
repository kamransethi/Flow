import { test, expect, type Frame } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import {
  launchVSCode,
  waitForEditor,
  type VSCodeSession,
  MOD,
} from "./helpers/launch";

/**
 * Spec 142 AC 8, 12, 13, 18 in the real extension: an external write to the
 * open file opens the review; Revert all writes the snapshot back through the
 * normal save path; Open diff opens VS Code's diff editor against the
 * snapshot; a normal save raises no review.
 */

const FIXTURE = "typing-sync.md";
const AGENT =
  "# Typing Sync\n\nAlpha paragraph.\n\nBeta paragraph, rewritten by the agent.\n\nGamma paragraph.\n\nDelta paragraph from the agent.\n";

async function open(): Promise<{
  session: VSCodeSession;
  frame: Frame;
  filePath: string;
}> {
  const session = await launchVSCode(FIXTURE);
  const frame = await waitForEditor(session.window);
  await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
    timeout: 30000,
  });
  return { session, frame, filePath: path.join(session.workspaceDir, FIXTURE) };
}

/** An external tool writes the file while the editor is idle. */
async function externalWrite(
  session: VSCodeSession,
  filePath: string,
): Promise<void> {
  await session.window.waitForTimeout(2500);
  fs.writeFileSync(filePath, AGENT, "utf8");
}

test.describe("Agent edit review", () => {
  test("external write → review bar → Revert all restores the file on disk", async () => {
    const { session, frame, filePath } = await open();
    try {
      const original = fs.readFileSync(filePath, "utf8");
      await externalWrite(session, filePath);
      const bar = frame.getByTestId("agent-review-bar");
      await expect(bar).toBeVisible({ timeout: 15000 });
      await expect(bar).toContainText("Agent changed 2 blocks");
      await expect(frame.locator(".agent-review-changed")).toContainText(
        "rewritten by the agent",
      );
      await expect(frame.locator(".agent-review-added")).toContainText(
        "Delta paragraph",
      );

      await bar.getByRole("button", { name: "Revert all" }).click();
      await expect(bar).toHaveCount(0);
      await expect
        .poll(() => fs.readFileSync(filePath, "utf8").trim(), {
          timeout: 15000,
        })
        .toBe(original.trim());
    } finally {
      await session.teardown("agent-review-revert-all");
    }
  });

  test("Open diff opens VS Code's diff editor against the snapshot", async () => {
    const { session, frame, filePath } = await open();
    try {
      await externalWrite(session, filePath);
      const bar = frame.getByTestId("agent-review-bar");
      await expect(bar).toBeVisible({ timeout: 15000 });
      await bar.getByRole("button", { name: "Open diff" }).click();
      await expect(
        session.window.locator(".tab", {
          hasText: "typing-sync.md (before agent) <-> now",
        }),
      ).toBeVisible({ timeout: 15000 });
    } finally {
      await session.teardown("agent-review-open-diff");
    }
  });

  test("a normal save raises no review (AC 18)", async () => {
    const { session, frame, filePath } = await open();
    try {
      await frame
        .locator(".tiptap.ProseMirror p", { hasText: "Alpha" })
        .click();
      await session.window.keyboard.press("End");
      await session.window.keyboard.type(" typed");
      await session.window.keyboard.press(`${MOD}+s`);
      await expect
        .poll(() => fs.readFileSync(filePath, "utf8"), { timeout: 15000 })
        .toContain("Alpha paragraph. typed");
      await session.window.waitForTimeout(3000);
      await expect(frame.getByTestId("agent-review-bar")).toHaveCount(0);
      await expect(frame.getByTestId("external-change-bar")).toHaveCount(0);
    } finally {
      await session.teardown("agent-review-own-save");
    }
  });
});
