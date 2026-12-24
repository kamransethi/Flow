import { test, expect, type Frame, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode } from "./helpers/launch";

/**
 * Spec 160: Flow Home in a real VS Code. One webview view replaces the six
 * Flow tree views. For a note with one broken link, one placeholder and one
 * backlink it shows the counts in the Note tab, badges the activity bar,
 * repairs the link from Fix, and the legacy link-health focus command lands on
 * the Workspace tab.
 */

const NOTE = "flow-home-note.md";
const OLD_VIEWS = [
  "Graph",
  "Link health",
  "Integrations",
  "Writing",
  "Plugins",
  "Get started",
];

async function findFrame(
  window: Page,
  probe: (f: Frame) => Promise<boolean>,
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
    await window.waitForTimeout(400);
  }
  throw new Error("frame not found");
}

test.describe("Flow Home (spec 160)", () => {
  test("note counts, badge, Fix, and the legacy link health command", async () => {
    const session = await launchVSCode(NOTE, {
      "flow.home.enabled": true,
      "flow.aiConnection": "disabled",
      "flow.llmVisionProvider": "Disabled",
    });
    const { window } = session;
    try {
      // Wait for the note to open in the editor.
      await findFrame(window, (f) =>
        f.evaluate(() => !!document.querySelector(".tiptap.ProseMirror")),
      );

      // The legacy alias is not in the palette, so bind a chord to it.
      fs.writeFileSync(
        path.join(
          session.workspaceDir,
          ".vscode-user",
          "User",
          "keybindings.json",
        ),
        JSON.stringify([
          {
            key: "ctrl+alt+shift+f9",
            command: "flow.view.linkHealth.focus",
          },
        ]),
      );

      // Reveal the Flow container; the problems badge can overlap the icon.
      await window
        .locator('.activitybar .action-label[aria-label^="Flow"]')
        .first()
        .click({ force: true });

      const home = await findFrame(window, (f) =>
        f.evaluate(() => !!document.querySelector(".home-card")),
      );

      // Home is the only Flow view.
      const sidebar = window.locator(".part.sidebar");
      const headers = sidebar.locator(".pane-header");
      await expect(headers).toHaveCount(1);
      await expect(headers.first()).toContainText("Home");
      const sidebarText = (await sidebar.innerText()).toLowerCase();
      for (const old of OLD_VIEWS) {
        expect(sidebarText).not.toContain(old.toLowerCase());
      }

      // Note tab counts.
      await expect(home.getByRole("tab", { name: "Note" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expect(
        home
          .getByRole("tab", { name: "Linked from 1" })
          .or(home.getByText("Linked from 1", { exact: true })),
      ).toBeVisible();
      const problems = home.getByRole("group", { name: "Link problems" });
      await expect(problems.getByText("1 broken link")).toBeVisible();
      await expect(problems.getByRole("button", { name: /^Fix / })).toHaveCount(
        1,
      );
      await expect(home.getByText("1 placeholder · ignored")).toBeVisible();

      // Activity bar badge: the one broken link, not the placeholder.
      await expect(
        window.locator(
          ".part.activitybar .action-item:has(a[aria-label^='Flow']) .badge-content",
        ),
      ).toHaveText("1");

      // Fix repoints the link at the single candidate and saves the file.
      await problems.getByRole("button", { name: /^Fix / }).click();
      const file = path.join(session.workspaceDir, NOTE);
      await expect
        .poll(() => fs.readFileSync(file, "utf8"), { timeout: 20_000 })
        .toContain("](./flow-home-source.md)");
      expect(fs.readFileSync(file, "utf8")).not.toContain("old/");
      await expect(problems).toHaveCount(0, { timeout: 20_000 });
      await expect(home.getByText("1 placeholder · ignored")).toBeVisible();

      // The legacy link health focus command opens Home on Workspace.
      await window.keyboard.press("Control+Alt+Shift+F9");
      await expect(
        home.getByRole("tab", { name: "Workspace" }),
      ).toHaveAttribute("aria-selected", "true", { timeout: 10_000 });
    } finally {
      await session.teardown("flow-home");
    }
  });
});
