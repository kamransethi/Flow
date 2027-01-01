/** @jest-environment node */
/**
 * Risk tiers and per-tier gate plans from harness/config/validation.json.
 */
import * as path from "path";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const validation = createRequire(__filename)(
  path.join(REPO, "harness/lib/validation.js"),
) as {
  loadManifest(): {
    documentation: { levels: string[] };
    riskTiers: {
      order: string[];
      fallback: string;
      plans: Record<string, string[]>;
    };
  };
};
const bin = createRequire(__filename)(
  path.join(REPO, "harness/bin/risk-tier.js"),
) as {
  parseArgs(argv: string[]): { json: boolean; base: string };
};
const lib = createRequire(__filename)(
  path.join(REPO, "harness/lib/riskTier.js"),
) as {
  loadRiskMap(manifest?: unknown): {
    order: string[];
    fallback: string;
    plans: Record<string, string[]>;
  };
  classifyFile(file: string, manifest?: unknown): string;
  tierFor(files: string[], manifest?: unknown): string;
  planForTier(tier: string, manifest?: unknown): string[];
  assessRisk(
    files: string[],
    manifest?: unknown,
  ): {
    tier: string;
    files: Array<{ path: string; tier: string }>;
    plan: string[];
  };
};

const manifest = validation.loadManifest();

describe("risk tier mapping", () => {
  it("classifies docs, test, source and user-visible paths", () => {
    for (const file of [
      "docs/guide.md",
      "specs/263-merge-queue/results.md",
      "AGENTS.md",
      "harness/state/STATE.md",
    ]) {
      expect(lib.classifyFile(file, manifest)).toBe("docs");
    }
    for (const file of [
      "src/__tests__/core/a.test.ts",
      "harness/tests/validation.test.ts",
      "src/__tests__/playwright/a.spec.ts",
      "src/__tests__/fixtures/sample.md",
    ]) {
      expect(lib.classifyFile(file, manifest)).toBe("test");
    }
    for (const file of [
      "src/core/foo.ts",
      "harness/lib/gate.js",
      "scripts/build-webview.js",
    ]) {
      expect(lib.classifyFile(file, manifest)).toBe("source");
    }
    for (const file of [
      "src/webview/editor.ts",
      "src/shared/messageTypes.ts",
      "src/features/activation.ts",
      "src/extension.ts",
      "package.json",
      "package.nls.json",
    ]) {
      expect(lib.classifyFile(file, manifest)).toBe("user-visible");
    }
    // Test rules win over docs/source for test fixtures and test files.
    expect(lib.classifyFile("src/webview/foo.test.ts", manifest)).toBe("test");
    expect(lib.classifyFile("src\\shared\\a.ts", manifest)).toBe(
      "user-visible",
    );
  });

  it("takes the highest tier across mixed changes and falls back for unknown paths", () => {
    expect(
      lib.tierFor(["docs/a.md", "src/__tests__/a.test.ts"], manifest),
    ).toBe("test");
    expect(
      lib.tierFor(["src/__tests__/a.test.ts", "src/core/a.ts"], manifest),
    ).toBe("source");
    expect(lib.tierFor(["src/core/a.ts", "src/webview/a.ts"], manifest)).toBe(
      "user-visible",
    );
    expect(lib.tierFor(["docs/a.md"], manifest)).toBe("docs");
    expect(lib.tierFor(["mystery.xyz"], manifest)).toBe("user-visible");
    expect(lib.tierFor([], manifest)).toBe("user-visible");
  });

  it("returns the gate plan from the shared manifest for each tier", () => {
    const map = lib.loadRiskMap(manifest);
    expect(map.order).toEqual(["docs", "test", "source", "user-visible"]);
    expect(map.fallback).toBe("user-visible");
    for (const tier of map.order) {
      expect(lib.planForTier(tier, manifest)).toEqual(map.plans[tier]);
    }
    expect(lib.planForTier("docs", manifest)).toEqual(
      manifest.documentation.levels,
    );
    expect(lib.planForTier("test", manifest)).toEqual([
      "build:debug",
      "lint:all",
      "lint:review",
      "test",
      "test:playwright:smoke",
      "test:e2e:smoke",
    ]);
    expect(lib.planForTier("source", manifest)).toEqual(
      lib.planForTier("test", manifest),
    );
    expect(lib.planForTier("user-visible", manifest)).toEqual(
      expect.arrayContaining([
        "build:debug",
        "lint:all",
        "lint:review",
        "test",
        "test:visual",
        "test:playwright:smoke",
        "test:e2e:smoke",
      ]),
    );
  });

  it("assesses risk with per-file tiers and the selected plan", () => {
    const result = lib.assessRisk(
      ["docs/a.md", "harness/lib/gate.js", "src/webview/a.ts"],
      manifest,
    );
    expect(result.tier).toBe("user-visible");
    expect(result.files).toEqual([
      { path: "docs/a.md", tier: "docs" },
      { path: "harness/lib/gate.js", tier: "source" },
      { path: "src/webview/a.ts", tier: "user-visible" },
    ]);
    expect(result.plan).toEqual(lib.planForTier("user-visible", manifest));
  });

  it("rejects a missing --base value and a consumed flag", () => {
    expect(bin.parseArgs(["--json"])).toEqual({
      json: true,
      base: "origin/develop",
    });
    expect(() => bin.parseArgs(["--base", "--json"])).toThrow("--base");
    expect(() => bin.parseArgs(["--base"])).toThrow("--base");
  });
});
