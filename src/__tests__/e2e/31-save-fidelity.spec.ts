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
 * Spec 135 through the real extension host: what a save writes to disk.
 *
 * - AC8: open a fixture (the reassessment 4.1 rows, frontmatter, a table, a
 *   list, a code block), edit one word, save, byte-diff the file.
 * - AC6: when a block cannot be converted to Markdown the file is not
 *   written, the user sees the error and the tab stays dirty.
 *
 * Spec 146 (preserve untouched source), AC 10, 15, 16: a CRLF file written
 * on disk while open is reloaded (the source map is rebuilt from it); a
 * one-character edit then saves as exactly that character, CRLF kept on
 * every line, and a second save without edits writes nothing new.
 */

async function open(fixture: string): Promise<{
  session: VSCodeSession;
  frame: Frame;
  filePath: string;
}> {
  const session = await launchVSCode(fixture);
  const frame = await waitForEditor(session.window);
  await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
    timeout: 30000,
  });
  return { session, frame, filePath: path.join(session.workspaceDir, fixture) };
}

/** Table rows: the documented padding normalisation ("Normalised on save"). */
const documented = (line: string | undefined) =>
  line?.startsWith("|") ? line.replace(/ +/g, " ").replace(/-+/g, "-") : line;

test.describe("Save fidelity (spec 135)", () => {
  test("@smoke AC8: edit one word, save, the file differs only on that line", async () => {
    const { session, frame, filePath } = await open("save-fidelity.md");
    try {
      const original = fs.readFileSync(filePath, "utf8");
      await frame
        .locator(".tiptap.ProseMirror p", { hasText: "snake_case and" })
        .click();
      await session.window.keyboard.press("Home");
      await session.window.keyboard.type("X");
      await session.window.keyboard.press(`${MOD}+s`);
      await expect
        .poll(() => fs.readFileSync(filePath, "utf8").includes("Xsnake_case"), {
          timeout: 15000,
        })
        .toBe(true);
      await expect(session.window.locator(".tab.active.dirty")).toHaveCount(0);

      const expected = original
        .replace("snake_case", "Xsnake_case")
        .split("\n");
      const actual = fs.readFileSync(filePath, "utf8").split("\n");
      const diff = expected
        .map((line, i) =>
          line === actual[i] || documented(line) === documented(actual[i])
            ? null
            : [line, actual[i]],
        )
        .filter(Boolean);
      expect(diff).toEqual([]);
      expect(actual.length).toBe(expected.length);
    } finally {
      await session.teardown("save-fidelity-one-word");
    }
  });

  test("AC6: a block that cannot be saved leaves the file untouched and the tab dirty", async () => {
    const { session, frame, filePath } = await open("typing-sync.md");
    try {
      const original = fs.readFileSync(filePath, "utf8");
      // Make the heading's serializer throw, as a broken extension would.
      // TipTap exposes the editor on its root element.
      const injected = await frame.evaluate(() => {
        type Ed = {
          markdown: { serialize(json: unknown): string };
        };
        const root = document.querySelector(".ProseMirror") as
          (Element & { editor?: Ed }) | null;
        const md = root?.editor?.markdown;
        if (!md) return false;
        const serialize = md.serialize.bind(md);
        md.serialize = (json: unknown) => {
          const first = (json as { content?: Array<{ type?: string }> })
            .content?.[0];
          if (first?.type === "heading") throw new Error("boom");
          return serialize(json);
        };
        return true;
      });
      expect(injected).toBe(true);

      await frame.locator(".tiptap.ProseMirror h1").click();
      await session.window.keyboard.press("End");
      await session.window.keyboard.type("Z");

      await expect(session.window.locator(".tab.active.dirty")).toHaveCount(1, {
        timeout: 10000,
      });
      // The error toast is hidden by the launch helper; VS Code still
      // exposes the message in a live-region alert node, so match the text
      // directly (works whether the node is visible or hidden).
      await expect(
        session.window.getByText(/Save blocked: a heading block/),
      ).toBeAttached({ timeout: 20_000 });
      await session.window.waitForTimeout(1500);
      expect(fs.readFileSync(filePath, "utf8")).toBe(original);
      await expect(frame.locator(".tiptap.ProseMirror h1")).toContainText("Z");
    } finally {
      await session.teardown("save-fidelity-abort");
    }
  });

  test("spec 146: a CRLF file reloaded from disk saves only the typed character", async () => {
    const { session, frame, filePath } = await open(
      "preserve-untouched-source.md",
    );
    try {
      const crlf = fs
        .readFileSync(filePath, "utf8")
        .replace(/\r\n/g, "\n")
        .replace(/\n/g, "\r\n");
      // External write: VS Code reloads the document, the webview reloads it.
      fs.writeFileSync(filePath, crlf);
      await expect
        .poll(
          () =>
            frame
              .locator(".tiptap.ProseMirror p", {
                hasText: "The quick brown fox",
              })
              .count(),
          { timeout: 15000 },
        )
        .toBe(1);
      await session.window.waitForTimeout(1000);

      await frame
        .locator(".tiptap.ProseMirror p", { hasText: "The quick brown fox" })
        .click();
      await session.window.keyboard.press("Home");
      await session.window.keyboard.type("X");
      await session.window.keyboard.press(`${MOD}+s`);
      const expected = crlf.replace(
        "The quick brown fox",
        "XThe quick brown fox",
      );
      await expect
        .poll(() => fs.readFileSync(filePath, "utf8"), { timeout: 15000 })
        .toBe(expected);
      await expect(session.window.locator(".tab.active.dirty")).toHaveCount(0);

      // Save again with no edits: the bytes on disk do not change.
      await session.window.keyboard.press(`${MOD}+s`);
      await session.window.waitForTimeout(1500);
      expect(fs.readFileSync(filePath, "utf8")).toBe(expected);
    } finally {
      await session.teardown("save-fidelity-crlf-untouched");
    }
  });
});
