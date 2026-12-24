/** @jest-environment node */
/**
 * webview-lower-layer-imports-feature in harness/checks/lint-architecture.js:
 * src/webview/core/ and src/webview/extensions/ must not import
 * src/webview/features/. Run against fixture trees (LINT_ARCH_ROOT).
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

const LINT_SCRIPT = path.resolve(
  __dirname,
  "../../../harness/checks/lint-architecture.js",
);
const RULE = "webview-lower-layer-imports-feature";

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "lint-lower-fixture-"));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function write(relPath: string, content: string): void {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function lint(): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [LINT_SCRIPT], {
    encoding: "utf8",
    env: { ...process.env, LINT_ARCH_ROOT: root, LINT_ARCH_RULES: RULE },
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

describe(RULE, () => {
  it("fails when an extension imports a feature", () => {
    write("src/webview/features/f.ts", "export const f = 1;\n");
    write(
      "src/webview/extensions/e.ts",
      'import { f } from "../features/f";\n',
    );
    const r = lint();
    expect(r.status).toBe(1);
    expect(r.output).toContain(
      "src/webview/extensions/e.ts -> src/webview/features/f.ts",
    );
  });

  it("fails when core imports a feature", () => {
    write("src/webview/features/f.ts", "export const f = 1;\n");
    write("src/webview/core/c.ts", 'import type { f } from "../features/f";\n');
    expect(lint().status).toBe(1);
  });

  it("allows features importing core and extensions importing core", () => {
    write("src/webview/core/c.ts", "export const c = 1;\n");
    write("src/webview/features/f.ts", 'import { c } from "../core/c";\n');
    write("src/webview/extensions/e.ts", 'import { c } from "../core/c";\n');
    expect(lint().status).toBe(0);
  });

  it("accepts a baselined edge but fails when the entry goes stale", () => {
    write("src/webview/features/f.ts", "export const f = 1;\n");
    write(
      "src/webview/extensions/e.ts",
      'import { f } from "../features/f";\n',
    );
    write(
      "harness/checks/baselines/architecture-baseline.json",
      JSON.stringify({
        [RULE]: ["src/webview/extensions/e.ts -> src/webview/features/f.ts"],
      }),
    );
    expect(lint().status).toBe(0);

    write("src/webview/extensions/e.ts", "export const e = 1;\n");
    const r = lint();
    expect(r.status).toBe(1);
    expect(r.output).toContain("stale baseline entry");
  });
});
