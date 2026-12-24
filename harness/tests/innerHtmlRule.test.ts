/** @jest-environment node */
/**
 * innerhtml-unescaped in harness/checks/lint-architecture.js: an `innerHTML =`
 * assignment that interpolates `${…}` must wrap every interpolation in
 * escapeHtml(). Existing sites are baselined per file as a shrink-only count.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

const LINT_SCRIPT = path.resolve(__dirname, "../checks/lint-architecture.js");
const RULE = "innerhtml-unescaped";

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "lint-innerhtml-fixture-"));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function write(relPath: string, content: string): void {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function baseline(counts: Record<string, number>): void {
  write(
    "harness/checks/baselines/architecture-baseline.json",
    JSON.stringify({ [RULE]: counts }),
  );
}

function lint(): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [LINT_SCRIPT], {
    encoding: "utf8",
    env: { ...process.env, LINT_ARCH_ROOT: root, LINT_ARCH_RULES: RULE },
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

const FILE = "src/webview/features/a.ts";

describe(RULE, () => {
  it("fails on an unescaped interpolation", () => {
    write(FILE, "el.innerHTML = `<b>${name}</b>`;\n");
    const r = lint();
    expect(r.status).toBe(1);
    expect(r.output).toContain(FILE);
  });

  it("fails on += with an unescaped interpolation", () => {
    write(FILE, "el.innerHTML += `<i>${x}</i>`;\n");
    expect(lint().status).toBe(1);
  });

  it("fails when only one of several interpolations is escaped", () => {
    write(FILE, "el.innerHTML = `${escapeHtml(a)} ${b}`;\n");
    expect(lint().status).toBe(1);
  });

  it("fails on an unescaped interpolation nested in a conditional", () => {
    write(FILE, 'el.innerHTML = `${ok ? `<b>${n}</b>` : ""}`;\n');
    expect(lint().status).toBe(1);
  });

  it("passes when every interpolation is wrapped in escapeHtml", () => {
    write(
      FILE,
      "el.innerHTML = `<b>${escapeHtml(a)}</b><i>${escapeHtml(b.c(1))}</i>`;\n",
    );
    expect(lint().status).toBe(0);
  });

  it("passes on static strings, plain variables and numeric literals", () => {
    write(
      FILE,
      [
        'el.innerHTML = "<b>x</b>";',
        "el.innerHTML = `<b>x</b>`;",
        "el.innerHTML = html;",
        "el.innerHTML = `<i>${1}</i>`;",
        'if (a == b) { el.innerHTML = ""; }',
      ].join("\n"),
    );
    expect(lint().status).toBe(0);
  });

  it("ignores comments and test files", () => {
    write(FILE, "// el.innerHTML = `${x}`;\n");
    write("src/webview/__tests__/t.test.ts", "el.innerHTML = `${x}`;\n");
    expect(lint().status).toBe(0);
  });

  it("is strict at zero: a baseline entry no longer allows an unescaped site", () => {
    write(FILE, "el.innerHTML = `${a}`;\n");
    baseline({ [FILE]: 1 });
    const r = lint();
    expect(r.status).toBe(1);
    expect(r.output).toContain(FILE);
  });
});
