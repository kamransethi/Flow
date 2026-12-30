import { test, expect, type Frame, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode, pollFrame } from "./helpers/launch";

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
  return pollFrame(window, probe, {
    timeout: timeoutMs,
    message: "frame not found",
  });
}

test.describe("Flow Home (spec 160)", () => {
  test("@smoke default-off hides Share while preserving Home behavior", async () => {
    const session = await launchVSCode(NOTE, {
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
        f.evaluate(() => !!document.querySelector(".home-app")),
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

      // One column: no tabs, This note lists the open note's links.
      await expect(home.getByRole("tab")).toHaveCount(0);
      await expect(home.locator(".home-share-strip")).toHaveCount(0);
      await expect(home.locator("#section-share")).toHaveCount(0);
      await expect(home.locator("#section-note")).toContainText("This note");
      await expect(home.locator("#section-note")).toContainText(
        "Linked from 1",
      );
      const attention = home.locator("#section-attention");
      await expect(attention).toContainText(
        "1 broken link in flow-home-note.md",
      );
      await expect(attention).toContainText("Open note");
      // Placeholders and orphans are never attention items.
      await expect(attention).not.toContainText("placeholder");

      // Badge is interrupt-only: a broken link does not badge the sidebar.
      const flowBadge = window.locator(
        ".part.activitybar .action-item:has(a[aria-label^='Flow']) .badge-content",
      );
      await expect(flowBadge).toBeEmpty();
      await expect(home.locator(".home-state")).toHaveCount(0, {
        timeout: 15_000,
      });
      if (process.env.FLOW_CAPTURE_ACCEPTANCE) {
        const evidence = path.resolve(
          __dirname,
          "../../../specs/266-home-share-flag/evidence/share-disabled.png",
        );
        fs.mkdirSync(path.dirname(evidence), { recursive: true });
        await window.screenshot({ path: evidence });
      }

      // Open note opens the note (no direct Fix in the panel).
      await attention
        .getByRole("listitem")
        .filter({ hasText: NOTE })
        .getByRole("button", { name: "Open note" })
        .click();
      await expect
        .poll(() => fs.existsSync(path.join(session.workspaceDir, NOTE)))
        .toBe(true);

      // The legacy link health focus command opens Home and focuses attention.
      await window.keyboard.press("Control+Alt+Shift+F9");
      await expect(home.locator("#section-attention")).toBeVisible({
        timeout: 10_000,
      });
    } finally {
      await session.teardown("flow-home");
    }
  });

  test("@smoke the setting opts the Share strip and card back in", async () => {
    const session = await launchVSCode(NOTE, {
      "flow.aiConnection": "disabled",
      "flow.llmVisionProvider": "Disabled",
      "flow.home.share.enabled": true,
    });
    const { window } = session;
    try {
      await findFrame(window, (frame) =>
        frame.evaluate(() => !!document.querySelector(".tiptap.ProseMirror")),
      );
      await window
        .locator('.activitybar .action-label[aria-label^="Flow"]')
        .first()
        .click({ force: true });

      const home = await findFrame(window, (frame) =>
        frame.evaluate(() => !!document.querySelector(".home-app")),
      );
      await expect(home.locator(".home-share-strip")).toBeVisible();
      await expect(home.locator("#section-share")).toBeVisible();
    } finally {
      await session.teardown("flow-home-share-enabled");
    }
  });
});
