import { test, expect, type Frame, type Page } from "@playwright/test";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { launchVSCode, pollFrame, waitForEditor } from "./helpers/launch";

/**
 * Spec 276: one registry-driven diagram experience in the real extension
 * host — card cues, the shared split text-diagram workbench (inline apply and
 * linked-file save), Open source beside with live sync, and the canvas top
 * bar Save. Screenshots land in the spec acceptance folder when
 * FLOW_ACCEPTANCE_CAPTURE=1.
 */

const CAPTURE = process.env.FLOW_ACCEPTANCE_CAPTURE === "1";
const ACCEPTANCE_DIR = path.resolve(
  __dirname,
  "../../../specs/276-unified-diagram-experience/acceptance",
);
const REFINEMENTS_ACCEPTANCE_DIR = path.resolve(
  __dirname,
  "../../../specs/277-diagram-workbench-refinements/acceptance",
);

async function capture(page: Page, name: string): Promise<void> {
  if (!CAPTURE) return;
  fs.mkdirSync(ACCEPTANCE_DIR, { recursive: true });
  await page.screenshot({ path: path.join(ACCEPTANCE_DIR, `${name}.png`) });
}

async function capture277(page: Page, name: string): Promise<void> {
  if (!CAPTURE) return;
  fs.mkdirSync(REFINEMENTS_ACCEPTANCE_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(REFINEMENTS_ACCEPTANCE_DIR, `${name}.png`),
  });
}

async function findFrameWith(
  window: Page,
  selector: string,
  timeoutMs = 30_000,
): Promise<Frame> {
  return pollFrame(
    window,
    (frame) => frame.evaluate((sel) => !!document.querySelector(sel), selector),
    { timeout: timeoutMs, message: `No webview frame with "${selector}"` },
  );
}

test.describe("Unified diagram experience", () => {
  test("@smoke inline Mermaid card cues open the workbench, Apply to note updates the fence @acceptance", async () => {
    const session = await launchVSCode();
    try {
      const window = session.window;
      const editor = await waitForEditor(window);
      const card = editor.locator(".mermaid-split-wrapper").first();
      await expect(card).toBeVisible({ timeout: 20_000 });
      await expect(card).toHaveAttribute("aria-label", /Mermaid\s*·\s*Inline/i);
      await expect(card.locator(".linked-content-mode-chip")).toHaveText(
        "Inline",
      );
      await expect(card.locator(".linked-content-format-label")).toHaveText(
        "Mermaid",
      );

      await card.scrollIntoViewIfNeeded();
      await card.dblclick();
      const workbench = await findFrameWith(window, ".cli-diagram-editor");
      await expect(workbench.locator(".diagram-viewer-canvas svg")).toBeVisible(
        { timeout: 20_000 },
      );
      const source = workbench.locator(".cli-diagram-source");
      await expect(source).toBeVisible();
      await expect(source).toHaveValue(/flowchart LR/);
      await capture(window, "ac-001-inline-workbench-split");
      await capture277(window, "ac-001-workbench-toolbar");
      await workbench.getByRole("button", { name: "Hide source" }).click();
      await expect(workbench.locator(".cli-diagram-source-pane")).toBeHidden();
      await capture277(window, "ac-003-source-folded");
      await workbench.getByRole("button", { name: "Show source" }).click();
      await expect(workbench.locator(".cli-diagram-source-pane")).toBeVisible();

      await source.fill("flowchart LR\n  A[Host] --> B[Apply]");
      await expect(
        workbench.locator(".diagram-viewer-canvas svg"),
      ).toContainText("Apply", { timeout: 20_000 });
      await workbench.getByRole("button", { name: "Edit in IDE" }).click();
      await expect(
        workbench.locator(".text-workbench-close-guard"),
      ).toBeVisible();
      await capture277(window, "ac-004-edit-in-ide-guard");
      await workbench
        .locator(".text-workbench-close-guard")
        .getByRole("button", { name: "Cancel" })
        .click();
      await workbench.evaluate(() =>
        globalThis.window.dispatchEvent(new Event("flow:request-close")),
      );
      await expect(
        workbench.locator(".text-workbench-close-guard"),
      ).toBeVisible();
      await capture(window, "ac-015-close-guard");
      await workbench
        .locator(".text-workbench-close-guard")
        .getByRole("button", { name: "Save", exact: true })
        .press("Escape");
      await expect(
        workbench.locator(".text-workbench-close-guard"),
      ).toBeHidden();
      await workbench.getByRole("button", { name: "Apply to note" }).click();
      await expect(workbench.locator(".text-workbench-status")).toHaveText(
        "Saved",
        { timeout: 10_000 },
      );
      await expect
        .poll(
          () => window.locator(".tab.dirty", { hasText: "sample.md" }).count(),
          { timeout: 10_000 },
        )
        .toBeGreaterThan(0);

      await window.locator(".tab", { hasText: "sample.md" }).first().click();
      await window.keyboard.press("ControlOrMeta+S");
      await expect
        .poll(
          () =>
            fs.readFileSync(
              path.join(session.workspaceDir, "sample.md"),
              "utf8",
            ),
          { timeout: 10_000 },
        )
        .toContain("A[Host] --> B[Apply]");
      await capture(window, "ac-001-inline-applied");
    } finally {
      await session.teardown("unified-diagram-inline");
    }
  });

  test("@smoke linked .mmd opens one workbench tab, saves, and syncs with Open source beside @acceptance", async () => {
    const workspaceDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "flow-unified-diagram-"),
    );
    const notePath = path.join(workspaceDir, "note.md");
    const diagramPath = path.join(workspaceDir, "chart.mmd");
    fs.writeFileSync(diagramPath, "flowchart LR\n  A-->B\n");
    fs.writeFileSync(
      notePath,
      [
        "# Diagram note",
        "",
        "![Chart](./chart.mmd)",
        "",
        "```mermaid",
        "flowchart LR",
        "  X-->Y",
        "```",
        "",
        "```drawing",
        '{"elements":[]}',
        "```",
        "",
      ].join("\n"),
    );
    const session = await launchVSCode(
      "note.md",
      { "flow.theme": "light", "workbench.colorTheme": "Default Light Modern" },
      { workspaceDir },
    );
    try {
      const window = session.window;
      const editor = await waitForEditor(window);
      const linked = editor.locator(".drawing-block-wrapper", {
        hasText: "chart.mmd",
      });
      await expect(linked).toHaveCount(1, { timeout: 20_000 });
      await expect(linked.locator(".linked-content-file-chip")).toHaveText(
        "chart.mmd",
      );
      await expect(linked.locator(".linked-content-format-label")).toHaveText(
        "Mermaid",
      );
      const inline = editor.locator(".mermaid-split-wrapper").first();
      await expect(inline).toHaveAttribute(
        "aria-label",
        /Mermaid\s*·\s*Inline/i,
      );
      await expect(inline.locator(".linked-content-mode-chip")).toHaveText(
        "Inline",
      );
      const legacy = editor.locator(".drawing-block-wrapper", {
        hasText: "Inline (legacy)",
      });
      await expect(legacy).toHaveCount(1);
      await expect(
        legacy.getByRole("button", { name: "Move to file" }),
      ).toBeVisible();
      await capture(window, "ac-005-card-cues");

      await linked.dblclick();
      const workbench = await findFrameWith(window, ".cli-diagram-editor");
      await expect(workbench.locator(".diagram-viewer-canvas svg")).toBeVisible(
        { timeout: 20_000 },
      );
      await expect(workbench.locator(".cli-diagram-source")).toHaveValue(
        "flowchart LR\n  A-->B\n",
      );
      // One tab for the file workbench, no second viewer tab.
      await expect(
        window.locator(".tab", { hasText: "chart.mmd" }),
      ).toHaveCount(1);
      await capture(window, "ac-009-linked-workbench-split");

      const source = workbench.locator(".cli-diagram-source");
      await source.fill("flowchart LR\n  A-->B\n  B-->C");
      await expect(
        workbench.locator(".diagram-viewer-canvas svg"),
      ).toContainText("C", { timeout: 20_000 });
      await workbench
        .getByRole("button", { name: "Save", exact: true })
        .click();
      await expect(workbench.locator(".text-workbench-status")).toHaveText(
        "Saved",
        { timeout: 10_000 },
      );
      expect(fs.readFileSync(diagramPath, "utf8")).toBe(
        "flowchart LR\n  A-->B\n  B-->C",
      );

      await workbench.getByRole("button", { name: "Edit in IDE" }).click();
      await expect(workbench.locator(".cli-diagram-source-pane")).toBeHidden();
      await expect(
        window.locator(".tabs-container .tab", { hasText: "chart.mmd" }),
      ).toHaveCount(2, { timeout: 10_000 });
      const nativeEditor = window.locator(".monaco-editor").first();
      await expect(nativeEditor).toBeVisible({ timeout: 10_000 });
      await capture277(window, "ac-004-linked-edit-in-ide");
      await nativeEditor.click();
      await window.keyboard.press("ControlOrMeta+End");
      await window.keyboard.type("\n  C-->D");
      await expect
        .poll(() => workbench.locator(".cli-diagram-source").inputValue(), {
          timeout: 10_000,
        })
        .toContain("C-->D");
      await capture(window, "ac-009-open-source-beside");
    } finally {
      await session.teardown("unified-diagram-linked");
    }
  });

  test("Modeler file editor shows Save and writes the edited form to disk", async () => {
    const workspaceDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "flow-unified-modeler-"),
    );
    const formPath = path.join(workspaceDir, "intake.form");
    fs.writeFileSync(formPath, '{"type":"default","components":[]}');
    fs.writeFileSync(path.join(workspaceDir, "note.md"), "# Intake\n");
    const session = await launchVSCode(
      "note.md",
      { "flow.theme": "light", "workbench.colorTheme": "Default Light Modern" },
      { workspaceDir },
    );
    try {
      const window = session.window;
      await window
        .locator(".explorer-folders-view .monaco-list-row", {
          hasText: "intake.form",
        })
        .first()
        .click();
      const panel = await findFrameWith(window, ".form-panel-root");
      await expect(panel.locator(".fjs-editor-container")).toBeVisible({
        timeout: 30_000,
      });
      const tag = panel.locator(".ui-panel-shell-tag");
      const save = panel.getByRole("button", { name: "Save", exact: true });
      await expect(tag).toHaveText("Saved");
      await expect(save).toBeDisabled();

      const field = panel
        .locator('.fjs-palette-field[data-field-type="textfield"]')
        .first();
      await field.focus();
      await field.press("Enter");
      await expect(tag).toHaveText("Unsaved", { timeout: 10_000 });
      await expect(save).toBeEnabled();
      await save.click();
      await expect(tag).toHaveText("Saved", { timeout: 10_000 });
      await expect
        .poll(() => fs.readFileSync(formPath, "utf8"), { timeout: 10_000 })
        .toContain("textfield");
    } finally {
      await session.teardown("unified-diagram-modeler");
    }
  });

  test("@smoke Excalidraw file editor shows the shared top bar Save @acceptance", async () => {
    const workspaceDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "flow-unified-canvas-"),
    );
    fs.writeFileSync(
      path.join(workspaceDir, "board.excalidraw"),
      JSON.stringify({ elements: [], appState: {} }),
    );
    fs.writeFileSync(
      path.join(workspaceDir, "note.md"),
      "# Canvas\n\n[Board](./board.excalidraw)\n",
    );
    const session = await launchVSCode(
      "note.md",
      { "flow.theme": "light", "workbench.colorTheme": "Default Light Modern" },
      { workspaceDir },
    );
    try {
      const window = session.window;
      await window
        .locator(".explorer-folders-view .monaco-list-row", {
          hasText: "board.excalidraw",
        })
        .first()
        .click();
      const panel = await findFrameWith(window, ".drawing-panel-root");
      await expect(panel.locator(".excalidraw").first()).toBeVisible({
        timeout: 30_000,
      });
      await expect(
        panel.getByRole("button", { name: "Save", exact: true }),
      ).toBeVisible();
      await expect(panel.locator(".ui-panel-shell-tag")).toHaveText("Saved");
      await capture(window, "ac-006-canvas-topbar-save");
    } finally {
      await session.teardown("unified-diagram-canvas");
    }
  });
});
