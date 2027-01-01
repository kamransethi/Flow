/** @jest-environment node */
/**
 * ADR 0022 / ADR 0030: validation levels come from
 * harness/config/validation.json — the always-on gate levels plus path rules
 * such as test:visual for UI changes, and the documentation tier for
 * documentation-only changes.
 */
import * as path from "path";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const lib = createRequire(__filename)(
  path.join(REPO, "harness/lib/validation.js"),
) as {
  MANIFEST: string;
  loadManifest(): {
    always: string[];
    rules: unknown[];
    documentation: { levels: string[] };
  };
  isDocumentation(file: string, docs: unknown): boolean;
  tierFor(changedFiles: string[], manifest?: unknown): string;
  requiredLevels(changedFiles: string[], manifest?: unknown): string[];
};

describe("validation levels", () => {
  it("requires the always levels from the manifest in order", () => {
    const manifest = lib.loadManifest();
    expect(lib.requiredLevels([], manifest)).toEqual(manifest.always);
    expect(manifest.always).toEqual(
      expect.arrayContaining([
        "build:debug",
        "lint:all",
        "lint:review",
        "test",
        "test:playwright:smoke",
        "test:e2e:smoke",
      ]),
    );
    expect(lib.tierFor([], manifest)).toBe("full");
  });

  it("adds test:visual for webview and shared changes, once, with either slash", () => {
    expect(lib.requiredLevels(["src/webview/editor.ts"])).toContain(
      "test:visual",
    );
    expect(
      lib
        .requiredLevels(["src/shared/x.ts", "src/webview/a.css"])
        .filter((l) => l === "test:visual"),
    ).toHaveLength(1);
    expect(lib.requiredLevels(["src\\shared\\x.ts"])).toContain("test:visual");
    expect(lib.requiredLevels(["harness/lib/gate.js"])).not.toContain(
      "test:visual",
    );
  });

  it("selects the documentation tier only when every changed file is documentation", () => {
    const manifest = lib.loadManifest();
    const docs = manifest.documentation.levels;
    expect(docs).toEqual([
      "lint:docs",
      "lint:specs",
      "lint:review",
      "lint:acceptance",
      "lint:evals",
      "lint:adr-catalog",
      "test:harness",
    ]);
    for (const files of [
      ["AGENTS.md"],
      ["specs/193-harness-final-alignment/spec.md"],
      ["specs/193-harness-final-alignment/acceptance/demo.md"],
      ["specs/191-bpmn-context-menu/acceptance/bpmn-context-menu.frames.json"],
      ["specs/181-visual-uplift/acceptance/visual-uplift/markdown-editor.png"],
      ["docs/adr/0029-one-home-per-record.md"],
      ["docs/adr/adr-catalog.tsv"],
      ["harness/state/STATE.md"],
      ["harness/state/feedback/README.md", "harness/HARNESS.md"],
      ["harness/state/handoffs/README.md", "harness/HARNESS.md"],
    ]) {
      expect(lib.tierFor(files, manifest)).toBe("documentation");
      expect(lib.requiredLevels(files, manifest)).toEqual(docs);
    }
  });

  it("keeps the full levels when any changed file is not documentation", () => {
    const manifest = lib.loadManifest();
    for (const files of [
      ["AGENTS.md", "harness/lib/gate.js"],
      ["harness/bin/start-feature.js"],
      ["docs/site/.vitepress/config.mts"],
      ["src/shared/x.ts", "specs/193-harness-final-alignment/spec.md"],
      ["package.json"],
    ]) {
      expect(lib.tierFor(files, manifest)).toBe("full");
      expect(lib.requiredLevels(files, manifest)).toEqual(
        expect.arrayContaining(manifest.always),
      );
      expect(lib.requiredLevels(files, manifest)).not.toEqual(
        manifest.documentation.levels,
      );
    }
  });
});
