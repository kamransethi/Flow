/**
 * mark-parity architecture test (T031)
 *
 * Regression coverage for the mark-parity lint rule added in spec 092
 * (export-fidelity-mark-parity). Verifies two things:
 *
 * 1. The `checkMarkParity` function is defined in `harness/checks/lint-architecture.js`
 *    and wired into the `main()` block — guards against accidental deletion.
 *
 * 2. Running `npm run lint:arch` on the real codebase exits 0 with zero
 *    blocking [mark-parity] errors — guards against silent renderer divergence.
 *
 * Whether every pipeline handles every schema mark is checked behaviourally in
 * documentModelParity.test.ts (it replaced this rule's old text-based
 * tableMarkdownSerializer.ts warnings).
 */

import * as fs from "fs";
import * as path from "path";
import { spawnSync } from "child_process";

const REPO_ROOT = path.resolve(__dirname, "../../../");
const LINT_SCRIPT = path.join(
  REPO_ROOT,
  "harness",
  "checks",
  "lint-architecture.js",
);

describe("mark-parity lint rule", () => {
  it("checkMarkParity is defined in lint-architecture.js", () => {
    const source = fs.readFileSync(LINT_SCRIPT, "utf8");
    expect(source).toMatch(/function checkMarkParity\s*\(/);
  });

  it("checkMarkParity is wired into the main() block", () => {
    const source = fs.readFileSync(LINT_SCRIPT, "utf8");
    // A second occurrence of `checkMarkParity(` means it is called somewhere
    // outside the function definition itself (definition + at least one call site).
    const callCount = (source.match(/checkMarkParity\s*\(/g) ?? []).length;
    expect(callCount).toBeGreaterThanOrEqual(2);
  });

  it("npm run lint:arch exits 0 with no blocking mark-parity errors on the real codebase", () => {
    // Regression: if a renderer re-introduces its own mark cases instead of
    // using markUtils.ts, this exits 1 with [mark-parity] ERROR in stdout.
    const npm = process.platform === "win32" ? "npm.cmd" : "npm";
    const result = spawnSync(npm, ["run", "lint:arch"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      shell: process.platform === "win32",
      // lint:arch is fast (<2s) alone, but a loaded full-suite run can take
      // longer than 15 s
      timeout: 60_000,
    });

    const output = (result.stdout ?? "") + (result.stderr ?? "");

    // Must exit cleanly
    expect(result.status).toBe(0);

    // Must contain no blocking mark-parity errors
    const markParityErrors = output
      .split("\n")
      .filter(
        (line) =>
          line.includes("[mark-parity]") &&
          !line.toLowerCase().includes("warning") &&
          line.toLowerCase().includes("error"),
      );
    expect(markParityErrors).toHaveLength(0);
  });
});
