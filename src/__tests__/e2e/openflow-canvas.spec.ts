import { test, expect, type Frame, type Page } from "@playwright/test";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { launchVSCode, waitForEditor } from "./helpers/launch";

/**
 * Spec 174 P2: a .openflow.json file opens in the OpenFlowKit canvas custom
 * editor, in its own tab. With the canvas bundle built, a webview whose
 * document base is dist/ofk-canvas exists; without it the file falls back to
 * the text editor (R9) and the bundle assertion is skipped.
 */

const BUNDLE = path.resolve(__dirname, "../../../dist/ofk-canvas/index.html");
const REQUIRE_CANVAS = process.env.FLOW_REQUIRE_OFK_CANVAS === "1";
const CAPTURE_EVIDENCE = process.env.FLOW_ACCEPTANCE_CAPTURE === "1";
const EVIDENCE_DIR = path.resolve(
  __dirname,
  "../../../specs/258-ofk-apply-to-note-fix/evidence",
);

async function saveEvidence(page: Page, name: string): Promise<void> {
  if (!CAPTURE_EVIDENCE) return;
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  await page.screenshot({ path: path.join(EVIDENCE_DIR, `${name}.png`) });
}

function canvasFrame(window: Page): Frame | undefined {
  return window.frames().find((frame) => frame.url().includes("ofk-canvas"));
}

async function renderedCanvasFrame(window: Page): Promise<Frame | undefined> {
  for (const frame of window.frames()) {
    try {
      const base = await frame.evaluate(() => document.baseURI);
      if (!base.includes("ofk-canvas")) continue;
      const ready = await frame.evaluate(
        () =>
          !!document.querySelector('[data-testid="v2-editor"]') &&
          !!document.querySelector('[data-testid="v2-canvas"] canvas') &&
          !document.querySelector('[role="alert"]') &&
          !document.querySelector('[data-testid="v2-webgl-off"]'),
      );
      if (ready) return frame;
    } catch {
      // Navigating or not ours.
    }
  }
  return undefined;
}

async function hasRenderedCanvas(window: Page): Promise<boolean> {
  return (await renderedCanvasFrame(window)) !== undefined;
}

test.describe("OpenFlowKit canvas editor", () => {
  test("@smoke opens a .openflow.json file in its own tab", async () => {
    if (REQUIRE_CANVAS) {
      expect(
        fs.existsSync(BUNDLE),
        "FLOW_REQUIRE_OFK_CANVAS=1 requires dist/ofk-canvas/index.html",
      ).toBe(true);
    }
    const session = await launchVSCode("sample.md");
    try {
      await session.window
        .locator(".explorer-folders-view .monaco-list-row", {
          hasText: "canvas.openflow.json",
        })
        .first()
        .click();
      // A single explorer click can leave both a preview tab and the
      // custom-editor tab for the same file; assert the first matching
      // tab instead of tripping Playwright strict mode on the pair.
      await expect(
        session.window
          .locator(".tab", { hasText: "canvas.openflow.json" })
          .first(),
      ).toBeVisible({ timeout: 30_000 });

      if (fs.existsSync(BUNDLE)) {
        await expect
          .poll(() => hasRenderedCanvas(session.window), {
            timeout: 30_000,
          })
          .toBe(true);
      }
    } finally {
      await session.teardown("openflow-canvas");
    }
  });

  test("@smoke /canvas slash then Apply to note saves the shape into its diagram file", async () => {
    const workspaceDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "flow-ofk-apply-"),
    );
    const notePath = path.join(workspaceDir, "note.md");
    const diagramPath = path.join(workspaceDir, "diagram.openflow.json");
    fs.writeFileSync(notePath, "");
    const session = await launchVSCode(
      "note.md",
      { "flow.theme": "light", "workbench.colorTheme": "Default Light Modern" },
      { workspaceDir },
    );
    try {
      const { window } = session;
      const editorFrame = await waitForEditor(window);
      const editor = editorFrame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30_000 });
      await editor.click();
      await editor.pressSequentially("/canvas");
      const item = editorFrame
        .locator(".slash-command-item", {
          hasText: "Insert OpenFlowKit canvas",
        })
        .first();
      await expect(item).toBeVisible({ timeout: 10_000 });
      await item.click();
      const input = window.locator(".quick-input-widget input");
      await expect(input).toBeVisible({ timeout: 10_000 });
      await input.fill("diagram");
      await input.press("Enter");

      await expect
        .poll(() => fs.existsSync(diagramPath), { timeout: 15_000 })
        .toBe(true);
      const frame = await expect
        .poll(() => renderedCanvasFrame(window), { timeout: 30_000 })
        .not.toBeUndefined()
        .then(() => renderedCanvasFrame(window));
      if (!frame) throw new Error("canvas frame missing");

      // Save the note, then reopen the canvas from its embed/tab.
      await window.locator(".tab", { hasText: "note.md" }).first().click();
      await window.keyboard.press("ControlOrMeta+S");
      const noteFrame = await waitForEditor(window);
      const closeProps = noteFrame.getByRole("button", {
        name: "Close Properties",
      });
      if (await closeProps.isVisible().catch(() => false)) {
        await closeProps.click();
      }
      await expect
        .poll(() => fs.readFileSync(notePath, "utf8"), { timeout: 10_000 })
        .toContain("![diagram](./diagram.openflow.json)");
      const canvasTab = window
        .locator(".tab", { hasText: "diagram.openflow.json" })
        .first();
      if (await canvasTab.isVisible().catch(() => false)) {
        await canvasTab.click();
      } else {
        await noteFrame
          .getByRole("button", { name: /OpenFlowKit canvas/i })
          .first()
          .click();
      }
      const canvas = await expect
        .poll(() => canvasFrame(window), { timeout: 15_000 })
        .not.toBeUndefined()
        .then(() => canvasFrame(window));
      if (!canvas) throw new Error("canvas frame missing after reopen");
      await canvas
        .locator('[data-testid="v2-canvas"] canvas')
        .first()
        .waitFor();

      // Add a shape with the Shapes tool.
      await canvas.getByRole("button", { name: "Shapes", exact: true }).click();
      const surface = canvas
        .locator('[data-testid="v2-canvas"] canvas')
        .first();
      const box = await surface.boundingBox();
      if (!box) throw new Error("canvas bounds missing");
      await surface.click({ position: { x: 180, y: 160 } });
      await canvas.getByRole("button", { name: "Select", exact: true }).click();

      const apply = canvas.locator("#flow-ofk-apply");
      await expect(apply).toBeVisible();
      await expect(apply).toHaveText("Apply to note");
      await saveEvidence(window, "journey-note-canvas-shape-light");
      const before = fs.readFileSync(diagramPath, "utf8");
      await apply.click();
      await expect
        .poll(() => fs.readFileSync(diagramPath, "utf8"), { timeout: 10_000 })
        .not.toBe(before);
      const parsed = JSON.parse(fs.readFileSync(diagramPath, "utf8")) as {
        pages: { nodes: unknown[] }[];
      };
      expect(parsed.pages[0]?.nodes.length ?? 0).toBeGreaterThan(0);
      await expect(window.locator(".notifications-toasts")).not.toContainText(
        "This canvas was not opened from a diagram in a note",
      );
      await expect(
        window.locator(".tab", { hasText: "diagram.openflow.json" }).first(),
      ).not.toHaveClass(/dirty/);
      await saveEvidence(window, "journey-applied-light");
    } finally {
      await session.teardown("openflow-canvas-apply");
      fs.rmSync(workspaceDir, { recursive: true, force: true });
    }
  });

  test("@smoke Apply to note matches the shared primary-action button in light/dark and narrow/wide", async () => {
    for (const theme of ["light", "dark"] as const) {
      const session = await launchVSCode("sample.md", {
        "flow.theme": theme,
        "workbench.colorTheme":
          theme === "dark" ? "Default Dark Modern" : "Default Light Modern",
      });
      try {
        const { window } = session;
        await window
          .locator(".explorer-folders-view .monaco-list-row", {
            hasText: "canvas.openflow.json",
          })
          .first()
          .click();
        const frame = await expect
          .poll(() => renderedCanvasFrame(window), { timeout: 30_000 })
          .not.toBeUndefined()
          .then(() => renderedCanvasFrame(window));
        if (!frame) throw new Error("canvas frame missing");

        const bar = frame.locator("#flow-ofk-topbar");
        const apply = frame.locator("#flow-ofk-apply");
        await expect(bar).toBeVisible({ timeout: 15_000 });
        await expect(bar).toHaveAttribute("data-theme", theme);
        await expect(apply).toHaveText("Apply to note");
        await expect(apply.locator("svg.phosphor-icon")).toHaveCount(1);

        const style = await apply.evaluate((el) => {
          const s = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return {
            bg: s.backgroundColor,
            color: s.color,
            font: s.fontFamily,
            height: r.height,
            weight: s.fontWeight,
          };
        });
        expect(style.bg).toBe("rgb(21, 93, 255)");
        expect(style.color).toBe("rgb(255, 255, 255)");
        expect(style.font).toContain("Inter");
        expect(style.height).toBeCloseTo(24, 0);
        expect(style.weight).toBe("600");

        await apply.hover();
        await expect
          .poll(() =>
            apply.evaluate((el) => getComputedStyle(el).backgroundColor),
          )
          .toBe(theme === "dark" ? "rgb(31, 100, 253)" : "rgb(0, 66, 224)");

        for (const [label, width] of [
          ["wide", 1440],
          ["narrow", 900],
        ] as const) {
          await session.app.evaluate(({ BrowserWindow }, w) => {
            BrowserWindow.getAllWindows()[0]?.setSize(w, 820);
          }, width);
          await expect
            .poll(() =>
              bar.evaluate((el) => {
                const btn = el.querySelector("#flow-ofk-apply");
                const right = btn?.getBoundingClientRect().right ?? 0;
                const viewport =
                  el.ownerDocument.defaultView?.innerWidth ?? Infinity;
                return (
                  el.scrollWidth <= el.clientWidth + 1 &&
                  !!btn &&
                  btn.getBoundingClientRect().width > 0 &&
                  right <= viewport + 1
                );
              }),
            )
            .toBe(true);
          const fits = await bar.evaluate((el) => {
            const btn = el.querySelector("#flow-ofk-apply");
            const right = btn?.getBoundingClientRect().right ?? 0;
            const viewport =
              el.ownerDocument.defaultView?.innerWidth ?? Infinity;
            return {
              barFits: el.scrollWidth <= el.clientWidth + 1,
              btnVisible:
                !!btn &&
                btn.getBoundingClientRect().width > 0 &&
                right <= viewport + 1,
            };
          });
          expect(fits.barFits).toBe(true);
          expect(fits.btnVisible).toBe(true);
          await saveEvidence(window, `apply-button-${theme}-${label}`);
        }
      } finally {
        await session.teardown(`ofk-apply-style-${theme}`);
      }
    }
  });
});
