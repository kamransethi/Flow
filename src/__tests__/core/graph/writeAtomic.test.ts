/** @jest-environment node */
import { afterEach, describe, expect, it } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  addTag,
  createNote,
  fixBrokenLink,
  setProperty,
} from "../../../core/graph/writeTools";
import {
  writeAtomicCreate,
  writeAtomicReplace,
  writeNoteFile,
} from "../../../core/graph/writeToolFs";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0))
    fs.rmSync(d, { recursive: true, force: true });
});

function workspace(): string {
  const ws = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "flow-write-atomic-")),
  );
  dirs.push(ws);
  return ws;
}

function tempFiles(dir: string): string[] {
  return fs.readdirSync(dir).filter((name) => name.includes(".flow-"));
}

describe("atomic write tools", () => {
  it("replace note files atomically, preserve mode, and leave no temp residue", () => {
    const ws = workspace();
    const file = path.join(ws, "note.md");
    fs.writeFileSync(file, "# Note\n\n[[old]]\n");
    fs.writeFileSync(path.join(ws, "new.md"), "# New\n");
    if (process.platform !== "win32") fs.chmodSync(file, 0o600);

    fixBrokenLink(ws, {
      file: "note.md",
      target: "old",
      replacement: "new",
    });
    addTag(ws, { file: "note.md", tag: "atomic" });
    setProperty(ws, { file: "note.md", key: "status", value: "done" });

    const text = fs.readFileSync(file, "utf8");
    expect(text).toContain("[[new]]");
    expect(text).toContain("atomic");
    expect(text).toContain("status: done");
    if (process.platform !== "win32") {
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    }
    expect(tempFiles(ws)).toEqual([]);
  });

  it("create_note returns its documented fields and never overwrites", () => {
    const ws = workspace();
    const created = createNote(ws, {
      path: "guide.md",
      content: "# Guide\n",
    });
    expect(created).toMatchObject({
      file: "guide.md",
      absolutePath: path.join(ws, "guide.md"),
      summary: "Created guide.md.",
      changed: true,
    });
    expect(typeof created.mtimeMs).toBe("number");
    expect(fs.readFileSync(created.absolutePath, "utf8")).toBe("# Guide\n");

    const dry = createNote(ws, { path: "draft.md", content: "# Draft\n" }, "", {
      dryRun: true,
    });
    expect(dry).toMatchObject({
      file: "draft.md",
      absolutePath: path.join(ws, "draft.md"),
      dryRun: true,
      preview: "# Draft\n",
      changed: true,
    });
    expect(dry.mtimeMs).toBeUndefined();
    expect(fs.existsSync(path.join(ws, "draft.md"))).toBe(false);

    expect(() =>
      createNote(ws, { path: "guide.md", content: "# Replaced\n" }),
    ).toThrow(/already exists/);
    expect(fs.readFileSync(created.absolutePath, "utf8")).toBe("# Guide\n");
    expect(tempFiles(ws)).toEqual([]);
  });

  it("refuses a pre-existing target on the exclusive publish path", () => {
    const ws = workspace();
    const file = path.join(ws, "race.md");
    fs.writeFileSync(file, "keep me\n");
    // create_note's exists check already ran (and saw no file); the exclusive
    // publish itself must still refuse the target that appeared meanwhile.
    expect(() => writeNoteFile(file, "replacement\n", "race.md", "wx")).toThrow(
      /already exists/,
    );
    expect(fs.readFileSync(file, "utf8")).toBe("keep me\n");
    expect(tempFiles(ws)).toEqual([]);
  });

  it("falls back to exclusive create when hard links are unsupported", () => {
    const ws = workspace();
    const file = path.join(ws, "fallback.md");
    const noLinks = () => {
      const err = new Error("hard links unsupported") as NodeJS.ErrnoException;
      err.code = "EOPNOTSUPP";
      throw err;
    };
    const mtimeMs = writeAtomicCreate(
      file,
      "fallback\n",
      "fallback.md",
      noLinks,
    );
    expect(typeof mtimeMs).toBe("number");
    expect(fs.readFileSync(file, "utf8")).toBe("fallback\n");
    expect(tempFiles(ws)).toEqual([]);
    expect(() =>
      writeAtomicCreate(file, "other\n", "fallback.md", noLinks),
    ).toThrow(/already exists/);
    expect(fs.readFileSync(file, "utf8")).toBe("fallback\n");
    expect(tempFiles(ws)).toEqual([]);
  });

  it("leaves the original intact and cleans the temp file when rename setup fails", () => {
    const ws = workspace();
    const file = path.join(ws, "note.md");
    fs.writeFileSync(file, "original\n");
    if (process.platform !== "win32") fs.chmodSync(file, 0o640);

    expect(() =>
      writeAtomicReplace(file, "replacement\n", "note.md", () => {
        throw new Error("verify failed");
      }),
    ).toThrow(/Could not write note.md: verify failed/);
    expect(fs.readFileSync(file, "utf8")).toBe("original\n");
    if (process.platform !== "win32") {
      expect(fs.statSync(file).mode & 0o777).toBe(0o640);
    }
    expect(tempFiles(ws)).toEqual([]);

    if (process.platform !== "win32") {
      fs.chmodSync(file, 0o444);
      try {
        expect(() =>
          writeAtomicReplace(file, "replacement\n", "note.md"),
        ).toThrow(/read-only, locked or permission denied/);
        expect(fs.readFileSync(file, "utf8")).toBe("original\n");
        expect(tempFiles(ws)).toEqual([]);
      } finally {
        fs.chmodSync(file, 0o640);
      }
    }
  });

  it("updates a symlinked note's in-workspace target and refuses external targets", () => {
    if (process.platform === "win32") return;
    const root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "flow-write-symlink-")),
    );
    dirs.push(root);
    const ws = path.join(root, "ws");
    const outside = path.join(root, "outside");
    fs.mkdirSync(ws);
    fs.mkdirSync(outside);
    const real = path.join(ws, "real.md");
    const link = path.join(ws, "link.md");
    fs.writeFileSync(real, "# Real\n");
    fs.symlinkSync("real.md", link);

    addTag(ws, { file: "link.md", tag: "linked" });
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(real, "utf8")).toContain("linked");

    const secret = path.join(outside, "secret.md");
    fs.writeFileSync(secret, "# Secret\n");
    const escape = path.join(ws, "escape.md");
    fs.symlinkSync(secret, escape);
    expect(() => addTag(ws, { file: "escape.md", tag: "nope" })).toThrow(
      /outside the workspace/,
    );
    expect(fs.readFileSync(secret, "utf8")).toBe("# Secret\n");
    expect(fs.lstatSync(escape).isSymbolicLink()).toBe(true);
    expect(tempFiles(ws)).toEqual([]);
  });
});
