/** @jest-environment node */
/**
 * Spec 145 AC 11: the pre-commit check that fails when a tracked file imports
 * a relative path git does not track (the develop-red cause in reassessment
 * 4.3). Contract: `node harness/checks/check-untracked-imports.js` run with its cwd
 * inside a git repo exits 1 and names both files, or exits 0. "Tracked" means
 * in the index (staged counts). The pre-commit hook must call the script.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

const REPO = path.resolve(__dirname, "../..");
const SCRIPT = path.join(REPO, "harness/checks/check-untracked-imports.js");

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "untracked-imports-"));
  git(["init", "-q"]);
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function git(args: string[]): void {
  spawnSync("git", args, { cwd: root, encoding: "utf8" });
}

function write(rel: string, content: string): void {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function track(...rels: string[]): void {
  git(["add", "--", ...rels]);
}

function run(): { status: number | null; output: string } {
  const r = spawnSync(process.execPath, [SCRIPT], {
    cwd: root,
    encoding: "utf8",
  });
  return { status: r.status, output: r.stdout + r.stderr };
}

describe("check-untracked-imports", () => {
  it("fails and names both files when a tracked file imports an untracked one", () => {
    write("src/a.ts", 'import { b } from "./b";\nexport const a = b;\n');
    write("src/b.ts", "export const b = 1;\n");
    track("src/a.ts");
    const r = run();
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/a.ts");
    expect(r.output).toContain("src/b.ts");
    // Spec 199: mid-development intent-to-add hint.
    expect(r.output).toContain("git add -N");
  });

  it("passes when every import resolves to a tracked file", () => {
    write("src/a.ts", 'import { b } from "./b";\nexport const a = b;\n');
    write("src/b.ts", "export const b = 1;\n");
    track("src/a.ts", "src/b.ts");
    expect(run().status).toBe(0);
  });

  it("resolves directory imports to index files", () => {
    write("src/a.ts", 'import { c } from "./lib";\nexport const a = c;\n');
    write("src/lib/index.ts", "export const c = 1;\n");
    track("src/a.ts");
    const r = run();
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/lib/index.ts");
  });

  it.each([
    ['export * from "./b";'],
    ['import type { B } from "./b";\nexport type A = B;'],
    ['export const lazy = () => import("./b");'],
    ['const b = require("./b");\nexport default b;'],
  ])("also catches %s", (line) => {
    write("src/a.ts", line + "\n");
    write("src/b.ts", "export type B = 1;\nexport const b = 1;\n");
    track("src/a.ts");
    expect(run().status).toBe(1);
  });

  it("ignores package imports and imports of files that do not exist", () => {
    write(
      "src/a.ts",
      'import * as fs from "fs";\nimport x from "@tiptap/core";\nimport { z } from "./missing";\nexport { fs, x, z };\n',
    );
    track("src/a.ts");
    expect(run().status).toBe(0);
  });

  it("follows a ../ import to an untracked file", () => {
    write("src/deep/a.ts", 'import { b } from "../b";\nexport const a = b;\n');
    write("src/b.ts", "export const b = 1;\n");
    track("src/deep/a.ts");
    const r = run();
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/b.ts");
  });
});

describe("pre-commit hook", () => {
  it("runs the untracked-import check", () => {
    const hook = fs.readFileSync(
      path.join(REPO, "harness/githooks/pre-commit"),
      "utf8",
    );
    expect(hook).toContain("harness/checks/check-untracked-imports.js");
  });
});
