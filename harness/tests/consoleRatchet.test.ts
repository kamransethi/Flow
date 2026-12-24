/** @jest-environment node */
/**
 * host-console rule in harness/checks/lint-architecture.js,
 * run against fixture source trees (LINT_ARCH_ROOT) with only the rule
 * under test enabled (LINT_ARCH_RULES).
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

const LINT_SCRIPT = path.resolve(__dirname, "../checks/lint-architecture.js");

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "lint-console-fixture-"));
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
    JSON.stringify({ "host-console": counts }),
  );
}

function lint(rule: string): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [LINT_SCRIPT], {
    encoding: "utf8",
    env: { ...process.env, LINT_ARCH_ROOT: root, LINT_ARCH_RULES: rule },
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

describe("host-console", () => {
  it("fails on a console call in a host file", () => {
    write("src/features/a.ts", 'console.log("x");\n');
    const r = lint("host-console");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/features/a.ts");
  });

  it("is strict at zero: a baseline entry no longer allows a console call", () => {
    write("src/features/a.ts", 'console.log("x");\n');
    baseline({ "src/features/a.ts": 1 });
    const r = lint("host-console");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/features/a.ts");
  });

  it("ignores commented calls, the webview and tests", () => {
    write("src/features/a.ts", '// console.log("x");\n * console.warn("y")\n');
    write("src/webview/w.ts", 'console.log("x");\n');
    write("src/__tests__/t.test.ts", 'console.log("x");\n');
    expect(lint("host-console").status).toBe(0);
  });
});
