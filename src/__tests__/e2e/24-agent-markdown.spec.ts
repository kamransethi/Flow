/**
 * Spec 120 (agent Markdown syntax awareness) — wiring that only a real
 * VS Code window can prove: the Writing status item flags the missing skill
 * for a Markdown document in the Flow custom editor, its tooltip's "Add
 * Markdown skill" link writes the skill to disk and clears the flag, and a
 * file written straight to disk gets flow-markdown
 * diagnostics in the Problems panel.
 */
import { test, expect } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode, waitForEditor } from "./helpers/launch";

test.describe("Agent Markdown syntax", () => {
  test("Writing status tooltip link writes the repo skill and clears the flag", async () => {
    const session = await launchVSCode();
    try {
      const { window, workspaceDir } = session;
      const frame = await waitForEditor(window);

      // Spec 125: the skill state is part of the shared Writing status item
      // (flow.status.writing): a sparkle icon, and "Add Markdown skill" in
      // its tooltip.
      const writing = frame.locator(
        '.flow-status-host-item[data-status-id="flow.status.writing"]',
      );
      const sparkle = writing.locator(".codicon-sparkle");
      await expect(sparkle).toHaveCount(1, { timeout: 20000 });

      const addLink = frame.locator(".flow-status-tip-link", {
        hasText: "Add Markdown skill",
      });
      await expect(async () => {
        await writing.hover();
        await expect(addLink.first()).toBeVisible({ timeout: 2000 });
      }).toPass({ timeout: 20000 });
      await addLink.first().click();

      const skillFile = path.join(
        workspaceDir,
        ".opencode",
        "skills",
        "flow-markdown",
        "SKILL.md",
      );
      await expect
        .poll(() => fs.existsSync(skillFile), { timeout: 10000 })
        .toBe(true);
      expect(fs.readFileSync(skillFile, "utf8")).toContain(
        "generated-by: flow-editor",
      );
      await expect(sparkle).toHaveCount(0, { timeout: 10000 });
    } finally {
      await session.teardown("agent-markdown-skill");
    }
  });

  test("a file written to disk shows flow-markdown problems", async () => {
    const session = await launchVSCode();
    try {
      const { window, workspaceDir } = session;
      await waitForEditor(window);

      fs.writeFileSync(
        path.join(workspaceDir, "agent-written.md"),
        "# Agent output\n\nThe ==Q3 deadline== moved.\n",
      );

      // Open Problems by clicking the status-bar counter, not Meta+Shift+M:
      // with focus inside the Flow editor webview the keystroke is
      // delivered to the webview and the panel intermittently never opened.
      const problems = window.locator(".markers-panel");
      await expect(async () => {
        if (!(await problems.isVisible())) {
          await window.locator('[id="status.problems"]').click();
        }
        await expect(problems).toBeVisible({ timeout: 2000 });
      }).toPass({ timeout: 20000 });
      await expect(
        problems.locator(".monaco-list-row", { hasText: "FM001" }).first(),
      ).toBeVisible({ timeout: 15000 });
    } finally {
      await session.teardown("agent-markdown-problems");
    }
  });
});
