import { test, expect, type Frame, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode } from "./helpers/launch";

/**
 * Spec 158 / ADR 0014: Flow Outline in a real VS Code. Opens an .html file,
 * which lands in Flow Outline by default (no click), edits one field, saves,
 * and checks the file changed only inside that text. This is the only test
 * that runs the production CSP: the page's own script must run (nonce) and
 * its relative image must load (inlined as a data: URI) in the sandboxed
 * srcdoc preview.
 */

/** Caret to the end of a wrapped run (End reaches only the end of a line). */
async function toEnd(window: Page) {
  await window.keyboard.press("ArrowDown");
  await window.keyboard.press("ArrowDown");
  await window.keyboard.press("End");
}

async function findFrame(
  window: Page,
  probe: (f: Frame) => Promise<boolean>,
  timeoutMs = 20_000,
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

/**
 * Opens a file the way a user does (a click in the Explorer), so VS Code picks
 * the default editor. `--goto` at launch always opens the text editor.
 */
async function openFromExplorer(window: Page, name: string) {
  await window
    .locator(".explorer-folders-view .monaco-list-row", { hasText: name })
    .first()
    .click();
}

test.describe("Flow Outline for HTML", () => {
  test("opens in Flow Outline by default, edit one field, save: only that text changes", async () => {
    const session = await launchVSCode("sample.md");
    const file = path.join(session.workspaceDir, "outline-deck.html");
    const original = fs.readFileSync(file, "utf8");
    try {
      await openFromExplorer(session.window, "outline-deck.html");

      const panel = await findFrame(session.window, (f) =>
        f.evaluate(() => document.querySelectorAll(".ho-group").length > 0),
      );
      await expect(panel.locator(".ho-group[data-kind='slide']")).toHaveCount(
        2,
      );
      await expect(panel.locator(".ho-group-title").nth(1)).toHaveText(
        "1 · Fish & chips, every Friday.",
      );

      // The preview ran the page's script and loaded its relative image.
      const preview = await findFrame(session.window, (f) =>
        f.evaluate(
          () =>
            !!document.querySelector("[data-flow-outline-seg]") &&
            !!document.querySelector(".slide.active"),
        ),
      );
      await expect
        .poll(() =>
          preview.evaluate(
            () =>
              (document.querySelector("img") as HTMLImageElement | null)
                ?.naturalWidth ?? 0,
          ),
        )
        .toBe(40);

      // The outline of fields is closed by default (spec 163).
      await panel.getByRole("button", { name: "Show outline" }).click();
      const lede = panel.getByRole("textbox", { name: "Paragraph · lede" });
      await expect(lede).toHaveValue("The canteen’s menu, as agreed.");
      await lede.click();
      await lede.press("End");
      await lede.pressSequentially(" Mostly.");
      await expect(preview.locator(".lede")).toContainText(
        "as agreed. Mostly.",
      );

      // The document turns dirty once the edit reached it (the outline tab and
      // the text tab it was opened from show the same document), then save.
      await expect
        .poll(() => session.window.locator(".tab.dirty").count(), {
          timeout: 10_000,
        })
        .toBeGreaterThan(0);
      await session.window.keyboard.press("ControlOrMeta+S");
      await expect(session.window.locator(".tab.dirty")).toHaveCount(0, {
        timeout: 10_000,
      });

      const saved = fs.readFileSync(file, "utf8");
      expect(saved).toBe(
        original.replace("    as agreed.\n", "    as agreed. Mostly.\n"),
      );
      expect(saved).toContain("The canteen&rsquo;s menu,");
      expect(saved).toContain("Fish &amp; chips");
    } finally {
      await session.teardown("html-outline");
    }
  });

  test("type on the slide (spec 163): save changes only that text; undo from the slide reverts", async () => {
    const session = await launchVSCode("sample.md");
    const file = path.join(session.workspaceDir, "outline-deck.html");
    const original = fs.readFileSync(file, "utf8");
    try {
      await openFromExplorer(session.window, "outline-deck.html");
      const preview = await findFrame(session.window, (f) =>
        f.evaluate(
          () =>
            !!document.querySelector("[data-flow-outline-seg]") &&
            !!document.querySelector(".slide.active"),
        ),
      );

      const lede = preview.locator(".slide.active .lede");
      await lede.click();
      await toEnd(session.window);
      await session.window.keyboard.type(" Mostly.");
      await expect
        .poll(() => session.window.locator(".tab.dirty").count(), {
          timeout: 10_000,
        })
        .toBeGreaterThan(0);
      await session.window.keyboard.press("ControlOrMeta+S");
      await expect(session.window.locator(".tab.dirty")).toHaveCount(0, {
        timeout: 10_000,
      });
      expect(fs.readFileSync(file, "utf8")).toBe(
        original.replace("    as agreed.\n", "    as agreed. Mostly.\n"),
      );

      // Undo from the slide reverts the document, not just the caret text.
      const again = await findFrame(session.window, (f) =>
        f.evaluate(
          () =>
            !!document.querySelector("[data-flow-outline-seg]") &&
            !!document.querySelector(".slide.active .lede"),
        ),
      );
      const lede2 = again.locator(".slide.active .lede");
      await lede2.click();
      // The box is the run itself, not the paragraph.
      await expect(lede2.locator("[data-flow-outline-hl]")).toHaveAttribute(
        "contenteditable",
        "plaintext-only",
      );
      await toEnd(session.window);
      await session.window.keyboard.type(" Again.");
      await expect
        .poll(() => session.window.locator(".tab.dirty").count(), {
          timeout: 10_000,
        })
        .toBeGreaterThan(0);
      await session.window.keyboard.press("ControlOrMeta+Z");
      await session.window.keyboard.press("ControlOrMeta+S");
      await expect
        .poll(() => fs.readFileSync(file, "utf8"), { timeout: 10_000 })
        .toBe(original.replace("    as agreed.\n", "    as agreed. Mostly.\n"));

      // Select all in a text that sits next to an <em> and type over it:
      // only that text changes, the space before the <em> stays.
      const third = await findFrame(session.window, (f) =>
        f.evaluate(() => !!document.querySelector(".slide.active h1 em")),
      );
      await third
        .locator(".slide.active h1")
        .click({ position: { x: 4, y: 12 } });
      await session.window.keyboard.press("ControlOrMeta+A");
      await session.window.keyboard.type("Pie,");
      await expect(third.locator(".slide.active h1")).toHaveText(
        "Pie, every Friday.",
      );
      await expect
        .poll(() => session.window.locator(".tab.dirty").count(), {
          timeout: 10_000,
        })
        .toBeGreaterThan(0);
      await session.window.keyboard.press("ControlOrMeta+S");
      await expect
        .poll(() => fs.readFileSync(file, "utf8"), { timeout: 10_000 })
        .toContain("<h1>Pie, <em>every Friday.</em></h1>");
    } finally {
      await session.teardown("html-outline-slide");
    }
  });
});
