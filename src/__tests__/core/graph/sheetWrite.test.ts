/** @jest-environment node */
/** Spec 231 slice 3: surgical typed mapped-property writer. */
import { afterEach, describe, expect, it } from "@jest/globals";
import { execFileSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  restoreSheetBytes,
  writeSheetProperty,
} from "../../../core/graph/sheetWrite";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function tempNote(
  body = '---\r\n# keep this comment\r\nstatus: In progress\r\npriority: 3\r\nowner: "[[Alice]]"\r\n---\r\n\r\n# Task\r\n\r\nBody text\r\n',
): { ws: string; file: string; rel: string; content: string } {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "flow-sheet-write-"));
  roots.push(ws);
  const rel = "notes/task.md";
  const file = path.join(ws, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const content = `\uFEFF${body}`;
  fs.writeFileSync(file, content, "utf8");
  git(ws, "init", "-q");
  git(ws, "config", "user.email", "test@example.com");
  git(ws, "config", "user.name", "Test");
  git(ws, "add", ".");
  git(ws, "commit", "-q", "-m", "init");
  return { ws, file, rel, content };
}

describe("spec 231 surgical sheet writer", () => {
  it("AC-012 writes one typed cell with a one-line git diff and preserves BOM/EOL/comment/body", () => {
    const { ws, file, rel, content } = tempNote();
    const before = fs.readFileSync(file, "utf8");
    const mtime = fs.statSync(file).mtimeMs;
    const result = writeSheetProperty(ws, {
      notePath: rel,
      key: "priority",
      value: 5,
      kind: "number",
      expectedMtime: mtime,
    });
    expect(result).toMatchObject({
      ok: true,
      changed: true,
      previousContent: before,
    });
    const after = fs.readFileSync(file, "utf8");
    expect(after.startsWith("\uFEFF")).toBe(true);
    expect(after).toContain("# keep this comment\r\n");
    expect(after).toContain("\r\n# Task\r\n\r\nBody text\r\n");
    expect(after).toContain("priority: 5\r\n");
    expect(after).not.toContain("priority: 3");
    expect(after.split("\r\n").length).toBe(content.split("\r\n").length);
    const diff = git(ws, "diff", "-U0", "--", rel);
    expect(diff).toMatch(/-priority: 3\r?\n\+priority: 5/);
    const changedLines = diff
      .split(/\r?\n/)
      .filter(
        (line) =>
          /^[+-]/.test(line) &&
          !line.startsWith("+++") &&
          !line.startsWith("---"),
      );
    expect(changedLines).toEqual(["-priority: 3", "+priority: 5"]);
    expect(diff).not.toContain("keep this comment");
    expect(diff).not.toContain("Body text");

    git(ws, "add", ".");
    git(ws, "commit", "-q", "-m", "priority");
    const nextMtime = fs.statSync(file).mtimeMs;
    const second = writeSheetProperty(ws, {
      notePath: rel,
      key: "owner",
      value: "[[Bob]]",
      kind: "string",
      expectedMtime: nextMtime,
    });
    expect(second.ok).toBe(true);
    const diff2 = git(ws, "diff", "-U0", "--", rel);
    const changed2 = diff2
      .split(/\r?\n/)
      .filter(
        (line) =>
          /^[+-]/.test(line) &&
          !line.startsWith("+++") &&
          !line.startsWith("---"),
      );
    expect(changed2).toHaveLength(2);
    expect(changed2[0]).toMatch(/^-owner: .*\[\[Alice\]\]/);
    expect(changed2[1]).toMatch(/^\+owner: '?\[\[Bob\]\]'?/);
  });

  it("writes through a symlinked workspace path", () => {
    const { ws, file, rel } = tempNote();
    const alias = `${ws}-alias`;
    fs.symlinkSync(
      ws,
      alias,
      process.platform === "win32" ? "junction" : "dir",
    );
    roots.unshift(alias);

    const result = writeSheetProperty(alias, {
      notePath: rel,
      key: "priority",
      value: 5,
      kind: "number",
      expectedMtime: fs.statSync(file).mtimeMs,
    });

    expect(result).toMatchObject({ ok: true, changed: true });
    expect(fs.readFileSync(file, "utf8")).toContain("priority: 5");
  });

  it("edits capitalized frontmatter keys in place without adding a duplicate", () => {
    const { ws, file, rel } = tempNote(
      '---\nStatus: In progress\r\nPriority: 3\r\nOwner: "[[Alice]]"\r\n---\r\n\r\n# Task\r\n',
    );
    const mtime = fs.statSync(file).mtimeMs;
    const status = writeSheetProperty(ws, {
      notePath: rel,
      key: "status",
      value: "Done",
      kind: "string",
      options: ["Not started", "In progress", "Blocked", "Done"],
      expectedMtime: mtime,
    });
    expect(status.ok).toBe(true);
    const afterStatus = fs.readFileSync(file, "utf8");
    expect(afterStatus).toContain("Status: Done");
    expect((afterStatus.match(/^status:/gim) ?? []).length).toBe(1);

    git(ws, "add", ".");
    git(ws, "commit", "-q", "-m", "status");
    const priority = writeSheetProperty(ws, {
      notePath: rel,
      key: "priority",
      value: 9,
      kind: "number",
      expectedMtime: fs.statSync(file).mtimeMs,
    });
    expect(priority.ok).toBe(true);
    const afterPriority = fs.readFileSync(file, "utf8");
    expect(afterPriority).toContain("Priority: 9");
    expect((afterPriority.match(/^priority:/gim) ?? []).length).toBe(1);
    expect(afterPriority).toContain('Owner: "[[Alice]]"');
  });

  it("requires an mtime guard and never writes with a missing/zero mtime", () => {
    const { ws, file, rel, content } = tempNote();
    for (const expectedMtime of [0, Number.NaN, -1]) {
      const result = writeSheetProperty(ws, {
        notePath: rel,
        key: "priority",
        value: 7,
        kind: "number",
        expectedMtime,
      });
      expect(result).toMatchObject({ ok: false, conflict: true });
      expect(fs.readFileSync(file, "utf8")).toBe(content);
    }
  });

  it("AC-013 rejects wrong kind and disallowed option without changing bytes", () => {
    const { ws, file, rel } = tempNote();
    const before = fs.readFileSync(file, "utf8");
    const mtime = fs.statSync(file).mtimeMs;
    const badKind = writeSheetProperty(ws, {
      notePath: rel,
      key: "priority",
      value: "abc",
      kind: "number",
      expectedMtime: mtime,
    });
    expect(badKind).toMatchObject({ ok: false, invalid: true });
    expect(badKind.reason).toMatch(/number/i);
    expect(fs.readFileSync(file, "utf8")).toBe(before);
    const badOption = writeSheetProperty(ws, {
      notePath: rel,
      key: "status",
      value: "Waiting",
      kind: "string",
      options: ["Not started", "In progress", "Blocked", "Done"],
      expectedMtime: mtime,
    });
    expect(badOption).toMatchObject({ ok: false, invalid: true });
    expect(badOption.reason).toMatch(/Choose one of/);
    expect(fs.readFileSync(file, "utf8")).toBe(before);
    const badDate = writeSheetProperty(ws, {
      notePath: rel,
      key: "due",
      value: "31-12-2026",
      kind: "date",
      expectedMtime: mtime,
    });
    expect(badDate.invalid).toBe(true);
    expect(fs.readFileSync(file, "utf8")).toBe(before);
  });

  it("AC-014 stops on stale mtime and preserves the external edit", () => {
    const { ws, file, rel, content } = tempNote();
    const external = `${content}\r\nExternal edit\r\n`;
    fs.writeFileSync(file, external, "utf8");
    const stale = fs.statSync(file).mtimeMs - 1000;
    const result = writeSheetProperty(ws, {
      notePath: rel,
      key: "priority",
      value: 9,
      kind: "number",
      expectedMtime: stale,
    });
    expect(result).toMatchObject({ ok: false, conflict: true });
    expect(result.reason).toMatch(/changed on disk/i);
    expect(fs.readFileSync(file, "utf8")).toBe(external);
  });

  it("AC-015 restore exact previous bytes and leaves git diff clean", () => {
    const { ws, file, rel, content } = tempNote();
    const result = writeSheetProperty(ws, {
      notePath: rel,
      key: "priority",
      value: 8,
      kind: "number",
      expectedMtime: fs.statSync(file).mtimeMs,
    });
    expect(result.ok).toBe(true);
    expect(git(ws, "diff", "--", rel)).not.toBe("");
    expect(result.mtimeMs).toBeGreaterThan(0);
    const restored = restoreSheetBytes(
      ws,
      rel,
      result.previousContent ?? "",
      result.mtimeMs ?? 0,
    );
    expect(restored.ok).toBe(true);
    expect(fs.readFileSync(file, "utf8")).toBe(content);
    expect(git(ws, "diff", "--", rel)).toBe("");
  });

  it("refuses malformed frontmatter and paths outside the workspace", () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), "flow-sheet-bad-"));
    roots.push(ws);
    fs.writeFileSync(
      path.join(ws, "bad.md"),
      "---\nstatus: [unclosed\n---\n# Bad\n",
      "utf8",
    );
    const before = fs.readFileSync(path.join(ws, "bad.md"), "utf8");
    const malformed = writeSheetProperty(ws, {
      notePath: "bad.md",
      key: "status",
      value: "Done",
      kind: "string",
      options: ["Not started", "In progress", "Blocked", "Done"],
      expectedMtime: fs.statSync(path.join(ws, "bad.md")).mtimeMs,
    });
    expect(malformed.ok).toBe(false);
    expect(fs.readFileSync(path.join(ws, "bad.md"), "utf8")).toBe(before);
    const escaped = writeSheetProperty(ws, {
      notePath: "../escape.md",
      key: "status",
      value: "Done",
      kind: "string",
      expectedMtime: 1,
    });
    expect(escaped.ok).toBe(false);
  });
});
