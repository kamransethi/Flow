/** @jest-environment node */
/**
 * CHANGELOG.md cut-over used by scripts/release.mjs. The pure helpers live in
 * scripts/lib/changelogCut.js:
 *
 *   readUnreleased(changelog) -> body | null
 *   cutRelease(changelog, { version, previousVersion, date, repoUrl }) -> changelog
 */
import * as fs from "fs";
import * as path from "path";
import { createRequire } from "module";

const LIB = path.resolve(__dirname, "../../../scripts/lib/changelogCut.js");
const lib = createRequire(__filename)(LIB) as {
  readUnreleased(changelog: string): string | null;
  cutRelease(
    changelog: string,
    opts: {
      version: string;
      previousVersion: string;
      date: string;
      repoUrl: string;
    },
  ): string;
};

const REPO = "https://example.test/repo";
const OPTS = {
  version: "2026.11.401",
  previousVersion: "2026.10.2201",
  date: "2026-11-04",
  repoUrl: REPO,
};
const older = `## [2026.10.2201](${REPO}/compare/v2026.10.1801...v2026.10.2201) — 2026-10-22\n\n### Fixed\n\n- Old fix.\n\n---\n`;
const body =
  "### Highlights\n\n- **New** — a thing.\n\n### Editor\n\n**Added**\n- A bullet.";

describe("changelogCut", () => {
  it.each([
    ["a plain heading", "## [Unreleased]"],
    [
      "a linked heading",
      `## [Unreleased](${REPO}/compare/v2026.10.2201...HEAD)`,
    ],
  ])("reads the Unreleased body under %s", (_name, heading) => {
    expect(
      lib.readUnreleased(
        `# Changelog\n\n---\n\n${heading}\n\n${body}\n\n---\n\n${older}`,
      ),
    ).toBe(body);
  });

  it("returns null when there is no Unreleased section", () => {
    expect(lib.readUnreleased(`# Changelog\n\n${older}`)).toBeNull();
  });

  it("cuts the body into a linked, dated version heading and resets Unreleased", () => {
    const before = `# Changelog\n\n---\n\n## [Unreleased](${REPO}/compare/v2026.10.2201...HEAD)\n\n${body}\n\n---\n\n${older}`;
    const after = lib.cutRelease(before, OPTS);
    expect(after).toBe(
      `# Changelog\n\n---\n\n` +
        `## [Unreleased](${REPO}/compare/v2026.11.401...HEAD)\n\n_Nothing yet._\n\n---\n\n` +
        `## [2026.11.401](${REPO}/compare/v2026.10.2201...v2026.11.401) — 2026-11-04\n\n${body}\n\n---\n\n${older}`,
    );
    expect(lib.readUnreleased(after)).toBe("_Nothing yet._");
  });

  it("throws when there is no Unreleased section to cut", () => {
    expect(() => lib.cutRelease(older, OPTS)).toThrow(/Unreleased/);
  });

  it("reads the real CHANGELOG.md", () => {
    const real = fs.readFileSync(
      path.resolve(__dirname, "../../../CHANGELOG.md"),
      "utf8",
    );
    expect(lib.readUnreleased(real)).not.toBeNull();
  });
});
