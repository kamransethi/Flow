/** @jest-environment jsdom */
/**
 * Slash/block diagram insert commands (spec 251): D2/DOT/Draw.io starter
 * fences and the ofk.canvas host round-trip trigger.
 */
import type { Editor } from "@tiptap/core";
import "../../webview/core/editorCommands";
import "../../webview/core/builtinCommands";
import { runEditorCommand } from "../../webview/core/editorCommands";

function fakeEditor() {
  const calls: Array<{ op: string; value?: unknown; options?: unknown }> = [];
  const chain = {
    focus() {
      calls.push({ op: "focus" });
      return chain;
    },
    deleteRange(range: unknown) {
      calls.push({ op: "deleteRange", value: range });
      return chain;
    },
    insertContent(content: unknown, options?: unknown) {
      calls.push({ op: "insertContent", value: content, options });
      return chain;
    },
    // Spec 252: the fence helper lands selection/focus in a chain command;
    // that behaviour is covered on a real editor in slashInsertFocus.test.ts.
    command() {
      calls.push({ op: "command" });
      return chain;
    },
    run() {
      calls.push({ op: "run" });
      return true;
    },
  };
  const editor = {
    chain: () => chain,
    view: { focus: () => calls.push({ op: "viewFocus" }) },
  } as unknown as Editor;
  return { editor, calls };
}

describe("diagram insert commands", () => {
  it.each([
    ["d2.insert", "```d2", "client -> api: request"],
    ["dot.insert", "```dot", "digraph G {"],
  ])(
    "%s inserts its starter fence after replacing the slash range",
    (id, fence, body) => {
      const { editor, calls } = fakeEditor();
      runEditorCommand(id as never, editor, { range: { from: 1, to: 5 } });
      const deleteAt = calls.findIndex((c) => c.op === "deleteRange");
      const insertAt = calls.findIndex((c) => c.op === "insertContent");
      expect(deleteAt).toBeGreaterThanOrEqual(0);
      expect(insertAt).toBeGreaterThan(deleteAt);
      expect(calls[deleteAt].value).toEqual({ from: 1, to: 5 });
      expect(String(calls[insertAt].value)).toContain(fence);
      expect(String(calls[insertAt].value)).toContain(body);
      expect(calls.some((c) => c.op === "run")).toBe(true);
    },
  );

  it.each([
    ["drawing.insert", "drawing"],
    ["drawio.insert", "drawio"],
  ])(
    "%s inserts an external linked-content block, never an inline canvas fence",
    (id, format) => {
      const { editor, calls } = fakeEditor();
      runEditorCommand(id as never, editor, { range: { from: 1, to: 5 } });
      const insertAt = calls.findIndex((c) => c.op === "insertContent");
      expect(insertAt).toBeGreaterThanOrEqual(0);
      expect(calls[insertAt].value).toEqual({
        type: "linkedContent",
        attrs: { format, mode: "external", filePath: null, name: null },
      });
      expect(calls.some((c) => c.op === "run")).toBe(true);
    },
  );

  it("ofk.canvas deletes the slash range and asks the host to create a canvas beside this note", () => {
    const { editor, calls } = fakeEditor();
    const previous = window.__editorDocumentFsPath;
    window.__editorDocumentFsPath = "/notes/Team Handbook.md";
    const events: unknown[] = [];
    const listener = (event: Event) =>
      events.push((event as CustomEvent).detail);
    window.addEventListener("ofk:create-canvas", listener);
    try {
      runEditorCommand("ofk.canvas", editor, { range: { from: 1, to: 4 } });
    } finally {
      window.removeEventListener("ofk:create-canvas", listener);
      window.__editorDocumentFsPath = previous;
    }
    expect(calls.find((c) => c.op === "deleteRange")?.value).toEqual({
      from: 1,
      to: 4,
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      documentPath: "/notes/Team Handbook.md",
      requestId: expect.stringContaining("ofk-canvas-"),
    });
  });
});
