import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { SHEET_CONFLICT_REASON } from "../../../core/graph/sheetWrite";
import { createHomeStatusStore } from "../../../features/home/homeStatusWrite";

function tempVault(content: string, name = "note.md") {
  const dir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "flow-home-status-")),
  );
  const file = path.join(dir, name);
  fs.writeFileSync(file, content, "utf8");
  return {
    dir,
    file,
    mtime: () => fs.statSync(file).mtimeMs,
    read: () => fs.readFileSync(file, "utf8"),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

const ORIGINAL =
  "---\ntitle: Plan\nstatus: In progress\nowner: Alex\n---\n\n# Plan\n\nBody text.\n";

describe("homeStatusWrite (real writeSheetProperty)", () => {
  it("writes status frontmatter on disk and undo restores exact bytes", () => {
    const vault = tempVault(ORIGINAL);
    try {
      const store = createHomeStatusStore(vault.dir);
      const result = store.write("note.md", "Done", vault.mtime());
      expect(result).toMatchObject({
        ok: true,
        kind: "written",
        canUndo: true,
        notePath: "note.md",
      });
      expect(vault.read()).toContain("status: Done");
      expect(vault.read()).toContain("# Plan");
      expect(vault.read()).toContain("Body text.");
      const undo = store.undo();
      expect(undo).toMatchObject({ ok: true, kind: "undone", canUndo: false });
      expect(vault.read()).toBe(ORIGINAL);
    } finally {
      vault.cleanup();
    }
  });

  it("creates frontmatter when a doc has none", () => {
    const vault = tempVault("# Plain note\n\nNo frontmatter.\n");
    try {
      const store = createHomeStatusStore(vault.dir);
      const result = store.write("note.md", "In progress", vault.mtime());
      expect(result.ok).toBe(true);
      expect(vault.read()).toMatch(/^---\nstatus: In progress\n---\n/);
      expect(vault.read()).toContain("# Plain note");
    } finally {
      vault.cleanup();
    }
  });

  it("returns the Sheets conflict message for a stale mtime and writes nothing", () => {
    const vault = tempVault(ORIGINAL);
    try {
      const stale = vault.mtime() - 50;
      const store = createHomeStatusStore(vault.dir);
      const result = store.write("note.md", "Done", stale);
      expect(result).toMatchObject({
        ok: false,
        kind: "conflict",
        message: SHEET_CONFLICT_REASON,
        canUndo: false,
      });
      expect(vault.read()).toBe(ORIGINAL);
    } finally {
      vault.cleanup();
    }
  });

  it("refuses undo after the file changed on disk and keeps the undo batch", () => {
    const vault = tempVault(ORIGINAL);
    try {
      const store = createHomeStatusStore(vault.dir);
      expect(store.write("note.md", "Done", vault.mtime()).ok).toBe(true);
      fs.writeFileSync(vault.file, `${vault.read()}\nExternal edit.\n`);
      const future = new Date(Date.now() + 10_000);
      fs.utimesSync(vault.file, future, future);
      const undo = store.undo();
      expect(undo).toMatchObject({
        ok: false,
        kind: "conflict",
        message: SHEET_CONFLICT_REASON,
        canUndo: true,
      });
      expect(vault.read()).toContain("External edit.");
      expect(vault.read()).toContain("status: Done");
    } finally {
      vault.cleanup();
    }
  });

  it("rejects empty/newline values and no-op status writes", () => {
    const vault = tempVault(ORIGINAL);
    try {
      const store = createHomeStatusStore(vault.dir);
      expect(store.write("note.md", "  ", vault.mtime())).toMatchObject({
        ok: false,
        kind: "error",
      });
      expect(store.write("note.md", "a\nb", vault.mtime())).toMatchObject({
        ok: false,
        kind: "error",
      });
      expect(
        store.write("note.md", "In progress", vault.mtime()),
      ).toMatchObject({
        ok: true,
        kind: "unchanged",
        canUndo: false,
      });
      expect(store.undo()).toMatchObject({
        ok: false,
        message: "Nothing to undo.",
      });
    } finally {
      vault.cleanup();
    }
  });
});

describe("homeStatusWrite safety and multi-step undo", () => {
  it("refuses traversal and non-Markdown paths without writing", () => {
    const vault = tempVault(ORIGINAL);
    try {
      const store = createHomeStatusStore(vault.dir);
      expect(store.write("../escape.md", "Done", vault.mtime())).toMatchObject({
        ok: false,
        kind: "error",
      });
      expect(store.write("note.txt", "Done", vault.mtime())).toMatchObject({
        ok: false,
        kind: "error",
      });
      expect(vault.read()).toBe(ORIGINAL);
      expect(
        fs.existsSync(path.join(path.dirname(vault.dir), "escape.md")),
      ).toBe(false);
    } finally {
      vault.cleanup();
    }
  });

  it("undoes two consecutive status writes on the same file", () => {
    const vault = tempVault(ORIGINAL);
    try {
      const store = createHomeStatusStore(vault.dir);
      expect(store.write("note.md", "Blocked", vault.mtime()).ok).toBe(true);
      const blocked = vault.read();
      expect(store.write("note.md", "Done", vault.mtime()).ok).toBe(true);
      expect(vault.read()).toContain("status: Done");
      const firstUndo = store.undo();
      expect(firstUndo).toMatchObject({
        ok: true,
        kind: "undone",
        canUndo: true,
      });
      expect(vault.read()).toBe(blocked);
      const secondUndo = store.undo();
      expect(secondUndo).toMatchObject({
        ok: true,
        kind: "undone",
        canUndo: false,
      });
      expect(vault.read()).toBe(ORIGINAL);
    } finally {
      vault.cleanup();
    }
  });

  it("normalises an absolute note path inside the workspace and reports it relative", () => {
    const vault = tempVault(ORIGINAL);
    try {
      const store = createHomeStatusStore(vault.dir);
      const result = store.write(vault.file, "Done", vault.mtime());
      expect(result).toMatchObject({
        ok: true,
        kind: "written",
        notePath: "note.md",
      });
      expect(vault.read()).toContain("status: Done");
    } finally {
      vault.cleanup();
    }
  });
});
