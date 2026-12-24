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
 * Typing shortcuts and disk sync in the real extension: undo on open (T-03),
 * Cmd+D duplicate, Alt+Shift+Arrow move, markdown input rules, Tab in a
 * paragraph, and external file changes while idle / with unsynced edits (T-10).
 */

const FIXTURE = "typing-sync.md";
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

/** Put the caret at the end of the paragraph containing `text`. */
async function caretAtEnd(
  session: VSCodeSession,
  frame: Frame,
  text: string,
): Promise<void> {
  await frame.locator(".tiptap.ProseMirror p", { hasText: text }).click();
  await session.window.keyboard.press("End");
}

/** Save through VS Code and wait until the file on disk satisfies `check`. */
async function saveAndRead(
  session: VSCodeSession,
  filePath: string,
  check: (s: string) => boolean,
): Promise<string> {
  await session.window.keyboard.press(`${MOD}+s`);
  await expect
    .poll(() => check(fs.readFileSync(filePath, "utf8")), { timeout: 15000 })
    .toBe(true);
  return fs.readFileSync(filePath, "utf8");
}

const count = (s: string, sub: string) => s.split(sub).length - 1;

test.describe("Typing and sync", () => {
  test("Undo right after opening leaves the document unchanged (T-03)", async () => {
    const { session, frame, filePath } = await open();
    try {
      const original = fs.readFileSync(filePath, "utf8");
      const editor = frame.locator(".tiptap.ProseMirror");
      await editor.click();
      await session.window.keyboard.press(`${MOD}+z`);
      await session.window.keyboard.press(`${MOD}+z`);
      await session.window.waitForTimeout(1500);

      await expect(editor).toContainText("Alpha paragraph.");
      await expect(editor).toContainText("Gamma paragraph.");
      expect(fs.readFileSync(filePath, "utf8")).toBe(original);
      await expect(session.window.locator(".tab.active.dirty")).toHaveCount(0);
    } finally {
      await session.teardown("undo-on-open");
    }
  });

  test("Cmd/Ctrl+D duplicates the current block", async () => {
    const { session, frame, filePath } = await open();
    try {
      await caretAtEnd(session, frame, "Beta");
      await session.window.keyboard.press(`${MOD}+d`);
      await expect(
        frame.locator(".tiptap.ProseMirror p", { hasText: "Beta paragraph." }),
      ).toHaveCount(2);
      const saved = await saveAndRead(
        session,
        filePath,
        (s) => count(s, "Beta paragraph.") === 2,
      );
      expect(count(saved, "Alpha paragraph.")).toBe(1);
    } finally {
      await session.teardown("cmd-d-duplicate");
    }
  });

  test("Alt+Shift+ArrowDown/Up moves the current block", async () => {
    const { session, frame, filePath } = await open();
    try {
      await caretAtEnd(session, frame, "Alpha");
      await session.window.keyboard.press("Alt+Shift+ArrowDown");
      const order = (s: string) =>
        ["Alpha", "Beta", "Gamma"].sort((a, b) => s.indexOf(a) - s.indexOf(b));
      await saveAndRead(
        session,
        filePath,
        (s) => order(s).join() === "Beta,Alpha,Gamma",
      );

      await session.window.keyboard.press("Alt+Shift+ArrowUp");
      await session.window.keyboard.press("Alt+Shift+ArrowUp");
      await saveAndRead(
        session,
        filePath,
        (s) => order(s).join() === "Alpha,Beta,Gamma",
      );
    } finally {
      await session.teardown("alt-shift-move");
    }
  });

  test("'- ' makes a bullet list and '- [ ] ' a task item", async () => {
    const { session, frame, filePath } = await open();
    try {
      const kb = session.window.keyboard;
      await caretAtEnd(session, frame, "Gamma");
      await kb.press("Enter");
      await kb.type("- item");
      await expect(
        frame.locator(".tiptap.ProseMirror ul li", { hasText: "item" }),
      ).toHaveCount(1);
      // Leave the list: Enter on the empty list item lifts it out.
      await kb.press("Enter");
      await kb.press("Enter");
      await kb.type("- [ ] task");
      await expect(
        frame.locator(
          '.tiptap.ProseMirror [data-type="taskItem"], .tiptap.ProseMirror li[data-checked]',
          {
            hasText: "task",
          },
        ),
      ).toHaveCount(1);

      const saved = await saveAndRead(session, filePath, (s) =>
        s.includes("task"),
      );
      expect(saved).toMatch(/^- item$/m);
      expect(saved).toMatch(/^- \[ \] task$/m);
      expect(saved).not.toContain("\\-");
      expect(saved).not.toContain("\\[");
    } finally {
      await session.teardown("input-rules-lists");
    }
  });

  // Spec 139 AC 10: in a plain paragraph Tab leaves the editor instead of
  // inserting (or swallowing) anything.
  test("Tab in a plain paragraph does not insert a tab character and leaves the editor", async () => {
    const { session, frame, filePath } = await open();
    try {
      const original = fs.readFileSync(filePath, "utf8");
      await caretAtEnd(session, frame, "Alpha");
      await session.window.keyboard.press("Tab");
      await expect
        .poll(() =>
          frame.evaluate(
            () => !document.activeElement?.closest(".ProseMirror"),
          ),
        )
        .toBe(true);
      // toContainText normalises whitespace, so read the raw text instead.
      const text = await frame
        .locator(".ProseMirror")
        .first()
        .evaluate((el) => el.textContent ?? "");
      expect(text).not.toContain("\t");
      await expect(session.window.locator(".tab.active.dirty")).toHaveCount(0);
      expect(fs.readFileSync(filePath, "utf8")).toBe(original);
    } finally {
      await session.teardown("tab-in-paragraph");
    }
  });

  test("External change while idle is applied to the editor", async () => {
    const { session, frame, filePath } = await open();
    try {
      await session.window.waitForTimeout(2500);
      fs.writeFileSync(
        filePath,
        "# Typing Sync\n\nDisk idle paragraph.\n",
        "utf8",
      );
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toContainText("Disk idle paragraph.", {
        timeout: 15000,
      });
      await expect(editor).not.toContainText("Alpha paragraph.");
    } finally {
      await session.teardown("external-change-idle");
    }
  });

  test("External change after unsynced typing shows the conflict bar; Reload applies disk", async () => {
    const { session, frame, filePath } = await open();
    try {
      const editor = frame.locator(".tiptap.ProseMirror");
      await caretAtEnd(session, frame, "Gamma");
      await session.window.keyboard.type(" local");
      fs.writeFileSync(
        filePath,
        "# Typing Sync\n\nDisk conflict paragraph.\n",
        "utf8",
      );

      const bar = frame.getByTestId("external-change-bar");
      await expect(bar).toBeVisible({ timeout: 15000 });
      // Spec 142: with a host agent the bar names it and says "Take theirs";
      // without one it keeps "File changed on disk" and "Reload".
      await expect(bar).toContainText(
        /File changed on disk|The agent changed this file while you were editing/,
      );
      await expect(
        bar.getByRole("button", { name: "Keep mine" }),
      ).toBeVisible();
      await expect(
        bar.getByRole("button", { name: "Review changes" }),
      ).toBeVisible();
      await bar.getByTestId("external-change-reload").click();

      await expect(editor).toContainText("Disk conflict paragraph.", {
        timeout: 10000,
      });
      await expect(editor).not.toContainText("Gamma paragraph. local");
      await expect(bar).toHaveCount(0);
    } finally {
      await session.teardown("external-change-conflict");
    }
  });
});
