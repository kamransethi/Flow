import { test, expect, type Frame, type Page } from "@playwright/test";
import { launchVSCode, pollFrame, waitForEditor, MOD } from "./helpers/launch";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

const MARKER = "SELECTION_MARKER_PARAGRAPH";

function makeWorkspace(files: Record<string, string | Buffer>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-e2e-p0-"));
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(dir, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  return dir;
}

function longMarkdown(): string {
  const paras: string[] = ["# Retention note", ""];
  for (let i = 0; i < 260; i++) {
    if (i === 120) {
      paras.push(MARKER);
    } else if (i === 2) {
      paras.push("FIRST_EDIT_TARGET paragraph for undo history.");
    } else if (i === 4) {
      paras.push("SECOND_EDIT_TARGET paragraph for undo history.");
    } else if (i === 6) {
      paras.push("THIRD_EDIT_TARGET paragraph for rapid hide flush.");
    } else {
      paras.push(
        `Paragraph ${i}. ` +
          "Long Markdown note text used to measure scroll, selection, undo and redo restoration when the hidden webview is destroyed. ".repeat(
            2,
          ),
      );
    }
    paras.push("");
  }
  return paras.join("\n");
}

async function editorFrames(window: Page): Promise<Frame[]> {
  const out: Frame[] = [];
  for (const frame of window.frames()) {
    if (!frame.url().includes("vscode-webview")) continue;
    try {
      if (
        await frame.evaluate(() => !!document.querySelector(".ProseMirror"))
      ) {
        out.push(frame);
      }
    } catch {
      // Frame closed/navigating.
    }
  }
  return out;
}

async function findFrameContaining(
  window: Page,
  needle: string,
  timeoutMs = 15_000,
): Promise<Frame> {
  return pollFrame(
    window,
    async (frame) => {
      if (!frame.url().includes("vscode-webview")) return false;
      const text = await frame.evaluate(
        () => document.querySelector(".ProseMirror")?.textContent ?? "",
      );
      return text.includes(needle);
    },
    {
      timeout: timeoutMs,
      message: `No editor frame containing "${needle}" within ${timeoutMs}ms`,
    },
  );
}

async function quickOpen(window: Page, name: string): Promise<void> {
  await window.keyboard.press(`${MOD}+P`);
  await expect(window.locator(".quick-input-widget input").first()).toBeVisible(
    { timeout: 5_000 },
  );
  await window.keyboard.type(name, { delay: 15 });
  await expect(
    window
      .locator(".quick-input-list .monaco-list-row", { hasText: name })
      .first(),
  ).toBeVisible({ timeout: 10_000 });
  await window.keyboard.press("Enter");
}

async function loadedScripts(frame: Frame): Promise<string[]> {
  return frame.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .concat(
        Array.from(document.querySelectorAll("script[src]")).map(
          (script) => (script as HTMLScriptElement).src,
        ),
      ),
  );
}

async function findAnyFrameWith(
  window: Page,
  selector: string,
  timeoutMs = 20_000,
): Promise<Frame> {
  return pollFrame(
    window,
    (frame) => frame.evaluate((sel) => !!document.querySelector(sel), selector),
    {
      timeout: timeoutMs,
      message: `No frame with "${selector}" within ${timeoutMs}ms`,
    },
  );
}

test.describe("Spec 235 P0: Mermaid lazy + retain-off state", () => {
  test("@smoke plain Markdown tab loads no Mermaid; mermaid/linked notes load and render it", async () => {
    test.setTimeout(150_000);
    const workspaceDir = makeWorkspace({
      "plain-note.md": "# Plain note\n\nNo diagram in this note.\n",
      "mermaid-note.md":
        "# Mermaid note\n\n```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n",
      "linked-note.md": "# Linked note\n\n![Flow](media/flow.mmd)\n",
      "media/flow.mmd": "flowchart TD\n  X[Linked] --> Y[Works]\n",
    });
    const session = await launchVSCode(
      "plain-note.md",
      { "workbench.editor.enablePreview": false },
      { workspaceDir },
    );
    try {
      const plain = await waitForEditor(session.window);
      await expect(plain.locator(".ProseMirror")).toBeVisible({
        timeout: 30_000,
      });
      await session.window.waitForTimeout(500);
      const plainScripts = await loadedScripts(plain);
      expect(plainScripts.some((src) => src.includes("mermaid.min.js"))).toBe(
        false,
      );
      expect(
        await plain.evaluate(
          () =>
            (window as Window & { FLOW_MERMAID_URI?: string }).FLOW_MERMAID_URI,
        ),
      ).toContain("mermaid.min.js");
      expect(
        await plain.evaluate(
          () => typeof (window as Window & { mermaid?: unknown }).mermaid,
        ),
      ).toBe("undefined");

      // Insert a Mermaid fence into the already-open plain note: the webview
      // must request Mermaid on demand (host did not preload it).
      fs.writeFileSync(
        path.join(workspaceDir, "plain-note.md"),
        "# Plain note\n\n```mermaid\nflowchart LR\n  P[Plain] --> L[Lazy]\n```\n",
      );
      await session.window.keyboard.press("Control+Shift+P");
      await expect(
        session.window.locator(".quick-input-widget input").first(),
      ).toBeVisible({ timeout: 5_000 });
      await session.window.keyboard.type("File: Revert File", { delay: 20 });
      await expect(
        session.window
          .locator(".quick-input-list .monaco-list-row", {
            hasText: "File: Revert File",
          })
          .first(),
      ).toBeVisible({ timeout: 5_000 });
      await session.window.keyboard.press("Enter");
      await expect(
        plain.locator(".mermaid-render-block svg").first(),
      ).toBeVisible({ timeout: 30_000 });
      expect(
        (await loadedScripts(plain)).some((src) =>
          src.includes("mermaid.min.js"),
        ),
      ).toBe(true);

      // The external write above can surface the review-changes dialog in
      // the plain note; dismiss it so quick-open navigation is not blocked.
      const done = plain.locator('button:has-text("Done")').first();
      if (await done.isVisible().catch(() => false)) {
        await done.click();
        await expect(done)
          .toBeHidden({ timeout: 5_000 })
          .catch(() => {});
      }
      await quickOpen(session.window, "mermaid-note.md");
      const mermaidFrame = await findFrameContaining(
        session.window,
        "Mermaid note",
      );
      await expect(
        mermaidFrame.locator(".mermaid-render-block svg").first(),
      ).toBeVisible({ timeout: 30_000 });
      expect(
        (await loadedScripts(mermaidFrame)).some((src) =>
          src.includes("mermaid.min.js"),
        ),
      ).toBe(true);

      await quickOpen(session.window, "linked-note.md");
      const linkedFrame = await findFrameContaining(
        session.window,
        "Linked note",
      );
      await expect(
        linkedFrame.locator(".mermaid-render-block svg").first(),
      ).toBeVisible({ timeout: 30_000 });
      expect(
        (await loadedScripts(linkedFrame)).some((src) =>
          src.includes("mermaid.min.js"),
        ),
      ).toBe(true);
    } finally {
      await session.teardown("p0-mermaid-lazy");
      fs.rmSync(workspaceDir, { recursive: true, force: true });
    }
  });

  test("@smoke HTML Outline retain-off re-sends its preview to a recreated webview", async () => {
    test.setTimeout(150_000);
    const workspaceDir = makeWorkspace({
      "deck.html":
        '<!doctype html><html><head><title>Deck</title></head><body><section class="slide"><h1>Outline heading</h1><p>Preview body text.</p></section></body></html>',
      "other.md": "# Other\n\nHide the outline tab.\n",
    });
    const session = await launchVSCode("other.md", {}, { workspaceDir });
    try {
      const openDeck = async () => {
        await session.window
          .locator(".explorer-folders-view .monaco-list-row", {
            hasText: "deck.html",
          })
          .first()
          .click();
        const panel = await findAnyFrameWith(session.window, ".ho-group");
        const preview = await findAnyFrameWith(
          session.window,
          "[data-flow-outline-seg]",
        );
        await expect(panel.locator(".ho-group").first()).toBeAttached();
        await expect(preview.locator("body")).toContainText(
          "Preview body text.",
        );
      };
      await openDeck();

      // Hide with retain off: the outline + preview frames are destroyed.
      await quickOpen(session.window, "other.md");
      await waitForEditor(session.window);
      await expect
        .poll(async () => {
          for (const frame of session.window.frames()) {
            try {
              if (
                await frame.evaluate(
                  () => !!document.querySelector(".ho-group"),
                )
              ) {
                return true;
              }
            } catch {
              // closed
            }
          }
          return false;
        })
        .toBe(false);

      // Reopen the existing outline tab: READY must deliver a fresh preview.
      await openDeck();
    } finally {
      await session.teardown("p0-html-outline-retain");
      fs.rmSync(workspaceDir, { recursive: true, force: true });
    }
  });

  test("@smoke Markdown retain-off restores scroll, selection, dirty and undo/redo", async () => {
    test.setTimeout(180_000);
    const workspaceDir = makeWorkspace({
      "long.md": longMarkdown(),
      "other.md":
        "# Other note\n\nAnother note to hide the Markdown webview.\n",
    });
    const longPath = path.join(workspaceDir, "long.md");
    const original = fs.readFileSync(longPath, "utf8");
    const session = await launchVSCode(
      "long.md",
      { "workbench.editor.enablePreview": false },
      { workspaceDir },
    );
    try {
      const frame = await waitForEditor(session.window);
      await expect(frame.locator(".ProseMirror")).toBeVisible({
        timeout: 30_000,
      });

      // Two separate undo events in two paragraphs.
      const firstPara = frame.locator(".ProseMirror p", {
        hasText: "FIRST_EDIT_TARGET",
      });
      await firstPara.click();
      await session.window.keyboard.press("End");
      await session.window.keyboard.type(" ALPHA");
      const secondPara = frame.locator(".ProseMirror p", {
        hasText: "SECOND_EDIT_TARGET",
      });
      await secondPara.click();
      await session.window.keyboard.press("End");
      await session.window.keyboard.type(" BETA");

      // Select the whole marker paragraph with a real keyboard selection.
      const markerPara = frame.locator(".ProseMirror p", { hasText: MARKER });
      await markerPara.click();
      await session.window.keyboard.press(
        MOD === "Meta" ? "Meta+ArrowLeft" : "Home",
      );
      await session.window.keyboard.press(
        MOD === "Meta" ? "Shift+Meta+ArrowRight" : "Shift+End",
      );
      await expect
        .poll(() =>
          frame.evaluate(() => window.getSelection()?.toString() ?? ""),
        )
        .toBe(MARKER);
      // Let the browser finish the selection scrolling pass before scrolling.
      await frame.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      const before = await frame.evaluate(() => ({
        selection: window.getSelection()?.toString() ?? "",
        text: document.querySelector(".ProseMirror")?.textContent ?? "",
      }));
      expect(before.selection).toBe(MARKER);
      expect(before.text).toContain("ALPHA");
      expect(before.text).toContain("BETA");
      expect(fs.readFileSync(longPath, "utf8")).toBe(original);

      await frame.evaluate(() => window.scrollTo(0, 1400));
      await expect
        .poll(() => frame.evaluate(() => Math.abs(window.scrollY - 1400)))
        .toBeLessThanOrEqual(5);
      // Hide: retain is off, so the Markdown webview is destroyed.
      await quickOpen(session.window, "other.md");
      await findFrameContaining(session.window, "Another note to hide");
      await expect
        .poll(async () => (await editorFrames(session.window)).length, {
          timeout: 10_000,
        })
        .toBe(1);
      expect((await editorFrames(session.window)).length).toBe(1);

      // Show again: state, selection, scroll and history restore.
      await quickOpen(session.window, "long.md");
      const reopened = await findFrameContaining(session.window, MARKER);
      await expect(reopened.locator(".ProseMirror")).toBeVisible({
        timeout: 20_000,
      });
      const restoredText = () =>
        reopened.evaluate(
          () => document.querySelector(".ProseMirror")?.textContent ?? "",
        );
      const restoredScrollDelta = () =>
        reopened.evaluate(() => Math.abs(window.scrollY - 1400));
      await expect
        .poll(
          () =>
            reopened.evaluate(() => window.getSelection()?.toString() ?? ""),
          { timeout: 10_000 },
        )
        .toBe(MARKER);
      await expect.poll(restoredText, { timeout: 10_000 }).toContain("ALPHA");
      await expect.poll(restoredText, { timeout: 10_000 }).toContain("BETA");
      await expect
        .poll(restoredScrollDelta, { timeout: 10_000 })
        .toBeLessThanOrEqual(5);
      const restored = await reopened.evaluate(() => ({
        scrollY: window.scrollY,
        selection: window.getSelection()?.toString() ?? "",
        text: document.querySelector(".ProseMirror")?.textContent ?? "",
      }));
      expect(Math.abs(restored.scrollY - 1400)).toBeLessThanOrEqual(5);
      expect(restored.selection).toBe(MARKER);
      expect(restored.text).toContain("ALPHA");
      expect(restored.text).toContain("BETA");
      expect(fs.readFileSync(longPath, "utf8")).toBe(original);
      expect(
        await session.window.evaluate(
          () =>
            !!document
              .querySelector(".tab.active")
              ?.classList.contains("dirty"),
        ),
      ).toBe(true);

      // Undo twice, then redo twice, across the restored history.
      await reopened.locator(".ProseMirror").click();
      const editorText = () =>
        reopened.evaluate(
          () => document.querySelector(".ProseMirror")?.textContent ?? "",
        );
      await session.window.keyboard.press(`${MOD}+Z`);
      await expect.poll(editorText).not.toContain("BETA");
      let text = await editorText();
      expect(text).not.toContain("BETA");
      expect(text).toContain("ALPHA");
      await session.window.keyboard.press(`${MOD}+Z`);
      await expect.poll(editorText).not.toContain("ALPHA");
      text = await editorText();
      expect(text).not.toContain("ALPHA");
      await session.window.keyboard.press(`${MOD}+Shift+Z`);
      await expect.poll(editorText).toContain("ALPHA");
      await session.window.keyboard.press(`${MOD}+Shift+Z`);
      await expect.poll(editorText).toContain("BETA");
      text = await editorText();
      expect(text).toContain("ALPHA");
      expect(text).toContain("BETA");

      // A pending debounced edit must flush when the tab is hidden at once.
      const thirdPara = reopened.locator(".ProseMirror p", {
        hasText: "THIRD_EDIT_TARGET",
      });
      await thirdPara.click();
      await session.window.keyboard.press("End");
      await session.window.keyboard.type(" RAPID");
      await quickOpen(session.window, "other.md");
      await findFrameContaining(session.window, "Another note to hide");
      await quickOpen(session.window, "long.md");
      const finalFrame = await findFrameContaining(session.window, MARKER);
      await expect(finalFrame.locator(".ProseMirror")).toBeVisible({
        timeout: 20_000,
      });
      await expect
        .poll(
          async () =>
            finalFrame.evaluate(
              () => document.querySelector(".ProseMirror")?.textContent ?? "",
            ),
          { timeout: 10_000 },
        )
        .toContain("RAPID");
      expect(fs.readFileSync(longPath, "utf8")).toBe(original);
    } finally {
      await session.teardown("p0-retain-state");
      fs.rmSync(workspaceDir, { recursive: true, force: true });
    }
  });
});
