/**
 * Regression coverage for the settings-bridge reachability check added to
 * harness/checks/lint-message-contracts.js.
 *
 * Background: SettingsPanel.ts's handleSettingsMessage() is reachable two
 * different ways — the standalone Settings tab (always live) and the
 * in-editor Settings overlay via settingsBridgeHandler.ts's BRIDGE_TYPES
 * (the default way Settings opens today). A message can have a real `case`
 * in SettingsPanel.ts and still be completely unreachable from the overlay
 * if it's missing from BRIDGE_TYPES.
 * This test guards against that check being silently deleted or weakened,
 * and against the check itself regressing on the real codebase.
 */

import * as fs from "fs";
import * as path from "path";
import { spawnSync } from "child_process";

const REPO_ROOT = path.resolve(__dirname, "../../../");
const LINT_SCRIPT = path.join(
  REPO_ROOT,
  "harness",
  "checks",
  "lint-message-contracts.js",
);

describe("settings-bridge reachability check", () => {
  it("the overlay-reachability check (SettingsPanel case vs. BRIDGE_TYPES) is defined in the script", () => {
    const source = fs.readFileSync(LINT_SCRIPT, "utf8");
    expect(source).toMatch(/function isHandledViaSettingsPanel\s*\(/);
    expect(source).toMatch(/function isBridgedToOverlay\s*\(/);
    // The failure category this exists to catch — deleting this string is
    // the same class of regression as deleting the check itself.
    expect(source).toContain("UNREACHABLE FROM THE IN-EDITOR OVERLAY");
  });

  it("checks messages the webview actually posts, not just the typed WebviewToHostPayloadMap", () => {
    // Regression: the original version only checked WebviewToHostPayloadMap
    // keys, so every untyped message (most of Integrations/MCP) was outside
    // the checked universe entirely — invisible, not "passing".
    const source = fs.readFileSync(LINT_SCRIPT, "utf8");
    expect(source).toMatch(/function extractWebviewPostedTypes\s*\(/);
  });

  it("npm run lint:message-contracts exits 0 on the real codebase", () => {
    const result = spawnSync("node", [LINT_SCRIPT], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: 60_000,
    });

    const output = (result.stdout ?? "") + (result.stderr ?? "");
    expect(result.status).toBe(0);
    expect(output).not.toContain("UNREACHABLE FROM THE IN-EDITOR OVERLAY");
    expect(output).not.toContain("UNHANDLED");
  });
});
