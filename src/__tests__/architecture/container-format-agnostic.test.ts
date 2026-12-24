/**
 * container-format-agnostic architecture test
 *
 * Regression coverage for the container-format-agnostic lint rule added in
 * spec 108 (external-container-persistence-lazy-loading) hardening.
 * Verifies two things:
 *
 * 1. `checkContainerFormatAgnostic` is defined in `harness/checks/lint-architecture.js`
 *    and wired into the main() block — guards against accidental deletion.
 *
 * 2. Running `npm run lint:arch` on the real codebase exits 0 with zero
 *    `[container-format-agnostic]` errors — guards against LinkedContentNode.ts
 *    (the shared container hosting every ContentRenderer) regressing back to
 *    hardcoding against a specific format's name, importing its private
 *    helper module, or referencing its private DOM markers.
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

describe("container-format-agnostic lint rule", () => {
  it("checkContainerFormatAgnostic is defined in lint-architecture.js", () => {
    const source = fs.readFileSync(LINT_SCRIPT, "utf8");
    expect(source).toMatch(/function checkContainerFormatAgnostic\s*\(/);
  });

  it("checkContainerFormatAgnostic is wired into the main() block", () => {
    const source = fs.readFileSync(LINT_SCRIPT, "utf8");
    // A second occurrence of `checkContainerFormatAgnostic(` means it is
    // called somewhere outside the function definition itself (definition +
    // at least one call site).
    const callCount = (source.match(/checkContainerFormatAgnostic\s*\(/g) ?? [])
      .length;
    expect(callCount).toBeGreaterThanOrEqual(2);
  });

  it("npm run lint:arch exits 0 with no container-format-agnostic errors on the real codebase", () => {
    // Regression: if LinkedContentNode.ts re-introduces a `format === "..."`
    // check for a registered renderer, imports a per-format helper module
    // directly, or references a renderer-private DOM marker, this exits 1
    // with [container-format-agnostic] in stdout.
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

    const containerAgnosticErrors = output
      .split("\n")
      .filter((line) => line.includes("[container-format-agnostic]"));
    expect(containerAgnosticErrors).toHaveLength(0);
  });
});
