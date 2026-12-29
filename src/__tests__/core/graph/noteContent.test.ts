/** @jest-environment node */
import { afterEach, describe, expect, it } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  appendNoteContent,
  updateNoteContent,
} from "../../../core/graph/noteContent";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function fixture(): { ws: string; file: string } {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "flow-note-content-"));
  roots.push(ws);
  const file = path.join(ws, "note.md");
  fs.writeFileSync(file, "# Note\n\nOld body\n", "utf8");
  return { ws, file };
}

describe("shared note content writes", () => {
  it("updates and appends atomically with mtime reporting", () => {
    const { ws, file } = fixture();
    const updated = updateNoteContent(ws, {
      file: "note.md",
      content: "# Note\n\nNew body\n",
    });
    expect(updated.changed).toBe(true);
    expect(fs.readFileSync(file, "utf8")).toBe("# Note\n\nNew body\n");
    expect(typeof updated.mtimeMs).toBe("number");

    const mtime = fs.statSync(file).mtimeMs;
    const appended = appendNoteContent(ws, {
      file: "note.md",
      content: "\nMore\n",
      expected_mtime: mtime,
    });
    expect(appended.changed).toBe(true);
    expect(fs.readFileSync(file, "utf8")).toBe("# Note\n\nNew body\n\nMore\n");
  });

  it("refuses a stale expectedMtime without touching the file", () => {
    const { ws, file } = fixture();
    const before = fs.readFileSync(file, "utf8");
    expect(() =>
      updateNoteContent(ws, {
        file: "note.md",
        content: "replacement",
        expected_mtime: 123,
      }),
    ).toThrow(/changed on disk/);
    expect(fs.readFileSync(file, "utf8")).toBe(before);
  });

  it("dry-runs without writing and refuses paths outside the workspace", () => {
    const { ws, file } = fixture();
    const before = fs.readFileSync(file, "utf8");
    const dry = updateNoteContent(
      ws,
      { file: "note.md", content: "preview" },
      { dryRun: true },
    );
    expect(dry).toMatchObject({
      dryRun: true,
      preview: "preview",
      changed: true,
    });
    expect(fs.readFileSync(file, "utf8")).toBe(before);
    expect(() =>
      updateNoteContent(ws, { file: "../escape.md", content: "x" }),
    ).toThrow(/outside the workspace/);
  });

  it("rejects empty content", () => {
    const { ws } = fixture();
    expect(() =>
      updateNoteContent(ws, { file: "note.md", content: "" }),
    ).toThrow(/non-empty string/);
  });

  it("preserves existing note permissions on atomic replace", () => {
    if (process.platform === "win32") return;
    const { ws, file } = fixture();
    fs.chmodSync(file, 0o600);
    updateNoteContent(ws, { file: "note.md", content: "changed\n" });
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  });
});
