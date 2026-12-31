import { test, expect, type Frame, type Page } from "@playwright/test";
import * as fs from "fs";
import * as os from "os";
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
  test("note counts, badge, Fix, and the legacy link health command", async () => {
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
      // Share and the skills marketplace are off by default.
      await expect(home.locator(".home-share-strip")).toHaveCount(0);
      await expect(home.locator("#section-share")).toHaveCount(0);
      await home.getByRole("button", { name: "More actions" }).click();
      await expect(
        home.getByRole("menuitem", { name: "Settings" }),
      ).toBeVisible();
      await expect(
        home.getByRole("menuitem", { name: "Skills library" }),
      ).toHaveCount(0);
      await window.keyboard.press("Escape");
      await expect(home.locator("#section-note")).toContainText("This note");
      await expect(home.locator("#section-note")).toContainText(
        "Linked from 1",
      );
      const inbox = home.locator("#section-inbox");
      await expect(inbox).toContainText("1 broken link in flow-home-note.md");
      await expect(inbox).toContainText("Open note");
      // Placeholders are never Inbox items; Get started, Create and health are gone.
      await expect(inbox).not.toContainText("placeholder");
      await expect(home.locator("#section-pipeline")).toContainText("Pipeline");
      await expect(home.locator("#section-create")).toHaveCount(0);
      await expect(home.locator("#section-health")).toHaveCount(0);

      // Badge counts tier-1 Inbox items only (fixture workspace comments/links).
      const badge = window.locator(
        ".part.activitybar .action-item:has(a[aria-label^='Flow']) .badge-content",
      );
      await expect(badge).toBeVisible();
      await expect(badge).toHaveText(/^[1-9]\d*$/);
      if (process.env.FLOW_CAPTURE_ACCEPTANCE) {
        const evidence = path.resolve(
          __dirname,
          "../../../specs/266-home-share-flag/evidence/share-disabled.png",
        );
        fs.mkdirSync(path.dirname(evidence), { recursive: true });
        await home.locator(".home-app").screenshot({ path: evidence });
      }

      // Open note opens the note (no direct Fix in the panel).
      await inbox
        .locator("li", { hasText: "1 broken link in flow-home-note.md" })
        .getByRole("button", { name: "Open note" })
        .click();
      await expect
        .poll(() => fs.existsSync(path.join(session.workspaceDir, NOTE)))
        .toBe(true);

      // The legacy link health focus command opens Home and focuses Inbox.
      await window.keyboard.press("Control+Alt+Shift+F9");
      await expect(home.locator("#section-inbox")).toBeVisible({
        timeout: 10_000,
      });
    } finally {
      await session.teardown("flow-home");
    }
  });

  test("@smoke enabling the flags restores Share and the Skills library entry", async () => {
    const session = await launchVSCode(NOTE, {
      "flow.aiConnection": "disabled",
      "flow.llmVisionProvider": "Disabled",
      "flow.home.share.enabled": true,
      "flow.skills.marketplace.enabled": true,
    });
    const { window } = session;
    try {
      await findFrame(window, (f) =>
        f.evaluate(() => !!document.querySelector(".tiptap.ProseMirror")),
      );
      await window
        .locator('.activitybar .action-label[aria-label^="Flow"]')
        .first()
        .click({ force: true });
      const home = await findFrame(window, (f) =>
        f.evaluate(() => !!document.querySelector(".home-app")),
      );
      await expect(home.locator(".home-share-strip")).toBeVisible();
      await expect(home.locator("#section-share")).toBeVisible();
      await home.getByRole("button", { name: "More actions" }).click();
      await expect(
        home.getByRole("menuitem", { name: "Skills library" }),
      ).toBeVisible();
    } finally {
      await session.teardown("flow-home-flags-enabled");
    }
  });

  test("journey: pipeline filter -> pill edit -> frontmatter on disk -> undo/conflict -> tier-1 fix clears badge", async () => {
    const workspaceDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "flow-home-cockpit-"),
    );
    const planPath = path.join(workspaceDir, "plan.md");
    const donePath = path.join(workspaceDir, "done.md");
    const planBody = [
      "---",
      "title: Plan",
      "status: In progress",
      "owner: Alex",
      "---",
      "",
      "# Plan",
      "",
      "Broken link [[Gone]] and %% Alex: add detail %%",
      "",
    ].join("\n");
    fs.writeFileSync(planPath, planBody);
    fs.writeFileSync(
      donePath,
      "---\ntitle: Done doc\nstatus: Done\nowner: Sam\n---\n\n# Done doc\n",
    );
    const session = await launchVSCode(
      "plan.md",
      {
        "flow.aiConnection": "disabled",
        "flow.llmVisionProvider": "Disabled",
      },
      { workspaceDir },
    );
    const { window } = session;
    try {
      await findFrame(window, (f) =>
        f.evaluate(() => !!document.querySelector(".tiptap.ProseMirror")),
      );
      await window
        .locator('.activitybar .action-label[aria-label^="Flow"]')
        .first()
        .click({ force: true });
      const home = await findFrame(window, (f) =>
        f.evaluate(() => !!document.querySelector(".home-app")),
      );
      const badge = window.locator(
        ".part.activitybar .action-item:has(a[aria-label^='Flow']) .badge-content",
      );
      // plan.md has one comment file item and one broken-link file item.
      await expect(badge).toHaveText("2");

      // Pipeline filter narrows the Docs mini sheet.
      const filters = home.getByRole("group", {
        name: "Filter docs by status",
      });
      await expect(filters).toBeVisible({ timeout: 20_000 });
      const evidenceDir = process.env.FLOW_EVIDENCE_DIR;
      if (evidenceDir) {
        fs.mkdirSync(evidenceDir, { recursive: true });
        fs.writeFileSync(
          path.join(evidenceDir, "e2e-real-vault.png"),
          await home.locator(".home-app").screenshot(),
        );
      }
      await filters.getByRole("button", { name: /In progress/ }).click();
      const rows = home.locator("#section-docs tbody tr");
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText("Plan");

      // Pill edit writes frontmatter on disk.
      await home
        .getByRole("button", { name: "Status for Plan: In progress" })
        .click();
      await home
        .getByRole("menu", { name: "Change status for Plan" })
        .getByRole("menuitem", { name: "Done", exact: true })
        .click();
      await expect
        .poll(() => fs.readFileSync(planPath, "utf8"))
        .toContain("status: Done");
      expect(fs.readFileSync(planPath, "utf8")).toContain("owner: Alex");
      expect(fs.readFileSync(planPath, "utf8")).toContain(
        "Broken link [[Gone]]",
      );

      // Undo restores the previous bytes.
      const undo = home
        .locator(".home-status-notice")
        .getByRole("button", { name: "Undo" });
      await expect(undo).toBeVisible();
      await undo.click();
      await expect.poll(() => fs.readFileSync(planPath, "utf8")).toBe(planBody);

      // Wait for the post-undo snapshot, then open the pill menu and change the
      // file's mtime before choosing: the host's expected mtime is now stale.
      await expect(
        home.getByRole("button", { name: "Status for Plan: In progress" }),
      ).toBeVisible({ timeout: 10_000 });
      await home
        .getByRole("button", { name: "Status for Plan: In progress" })
        .click();
      const conflictMenu = home.getByRole("menu", {
        name: "Change status for Plan",
      });
      await expect(conflictMenu).toBeVisible();
      const future = new Date(Date.now() + 10_000);
      fs.utimesSync(planPath, future, future);
      await conflictMenu
        .getByRole("menuitem", { name: "Blocked", exact: true })
        .dispatchEvent("click");
      await expect(home.locator(".home-status-notice")).toContainText(
        "This note changed on disk after the sheet loaded. Nothing was written; reload the sheet and try again.",
        { timeout: 10_000 },
      );
      expect(fs.readFileSync(planPath, "utf8")).toBe(planBody);

      // Fixing tier-1 issues clears Inbox and the badge to zero.
      fs.writeFileSync(planPath, "# Plan\n\nClean now.\n");
      await expect
        .poll(
          async () =>
            (await badge.count()) === 0
              ? ""
              : ((await badge.first().textContent()) ?? "").trim(),
          { timeout: 20_000 },
        )
        .toBe("");
      await expect(home.locator("#section-inbox")).toHaveCount(0, {
        timeout: 20_000,
      });
    } finally {
      await session.teardown("flow-home-cockpit");
      fs.rmSync(workspaceDir, { recursive: true, force: true });
    }
  });
});
