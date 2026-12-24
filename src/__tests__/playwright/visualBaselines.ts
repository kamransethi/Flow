import fs from "fs";

/**
 * Visual baselines are committed for macOS only (`*-chromium-darwin.png`).
 * Font rasterisation differs per OS, so comparing on another platform fails
 * on every pixel, and `--update-snapshots` there would add a second, unreviewed
 * baseline set. Screenshot tests skip with this reason instead.
 * Regenerate: harness/docs/TESTING.md § Visual baselines.
 */
export const NO_BASELINES_REASON =
  "Visual baselines are macOS-only (*-chromium-darwin.png); run on macOS to compare (harness/docs/TESTING.md § Visual baselines)";

/**
 * True when the spec's `<spec>-snapshots/` folder holds at least one baseline
 * for `platform` (Playwright's default `{arg}-{project}-{platform}.png`).
 */
export function hasBaselines(
  specFile: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  const dir = `${specFile}-snapshots`;
  if (!fs.existsSync(dir)) return false;
  return fs.readdirSync(dir).some((name) => name.endsWith(`-${platform}.png`));
}
