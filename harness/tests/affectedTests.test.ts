/** @jest-environment node */
/**
 * Affected-tests selector: import-driven Jest mapping, path mapping for
 * Playwright/E2E specs and snapshots, and safe full-suite fallback.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const validation = createRequire(__filename)(
  path.join(REPO, "harness/lib/validation.js"),
) as {
  loadManifest(): Record<string, unknown>;
};
const bin = createRequire(__filename)(
  path.join(REPO, "harness/bin/affected-tests.js"),
) as {
  parseArgs(argv: string[]): { json: boolean; base: string };
};
const lib = createRequire(__filename)(
  path.join(REPO, "harness/lib/affectedTests.js"),
) as {
  selectAffected(opts: {
    root: string;
    files: string[];
    manifest?: Record<string, unknown>;
  }): {
    changedFiles: string[];
    fallback: boolean;
    jest: {
      suites: string[];
      full: boolean;
      fallback: boolean;
      reasons: string[];
    };
    playwright: {
      specs: string[];
      full: boolean;
      fallback: boolean;
      reasons: string[];
    };
    e2e: {
      specs: string[];
      full: boolean;
      fallback: boolean;
      reasons: string[];
    };
  };
  discoverSuites(
    root: string,
    config?: unknown,
  ): { jest: string[]; playwright: string[]; e2e: string[] };
  snapshotOwner(file: string): string | null;
};

let root: string;

function write(rel: string, content = ""): void {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "affected-tests-"));
  write("src/core/a.ts", "export const a = 1;\n");
  write("src/core/a.test.ts", 'import { a } from "./a";\n');
  write("src/core/other.ts", "export const other = 2;\n");
  write("src/core/other.test.ts", 'import { other } from "./other";\n');
  write("src/core/orphan.ts", "export const orphan = 3;\n");
  write("src/shared/alias.ts", "export const alias = 1;\n");
  write("src/core/alias.test.ts", 'import { alias } from "@shared/alias";\n');
  write("src/__tests__/helpers/helper.ts", "export const h = 1;\n");
  write(
    "src/core/helper.test.ts",
    'import { h } from "../__tests__/helpers/helper";\n',
  );
  write("src/__tests__/helpers/unused.ts", "export const u = 1;\n");
  write("src/__tests__/playwright/helper.ts", "export const p = 1;\n");
  write(
    "src/__tests__/playwright/one.spec.ts",
    'import { p } from "./helper";\n',
  );
  write("src/__tests__/playwright/two.spec.ts", 'import "@playwright/test";\n');
  write(
    "src/__tests__/playwright/three.spec.ts",
    'import { p } from "./helper";\n',
  );
  write("src/__tests__/playwright/one.spec.ts-snapshots/one.png", "png");
  write("src/__tests__/playwright/harness/unused.html", "<html></html>");
  write("src/__tests__/e2e/helpers/launch.ts", "export const launch = 1;\n");
  write(
    "src/__tests__/e2e/flow.spec.ts",
    'import { launch } from "./helpers/launch";\n',
  );
  write("src/__tests__/e2e/fixtures/sample.md", "# sample\n");
  write("src/__tests__/e2e/second.spec.ts", 'import "@playwright/test";\n');
  write("src/__tests__/architecture/guard.test.ts", "// repository guard\n");
  write("harness/lib/tool.js", "module.exports = {};\n");
  write(
    "harness/tests/tool.test.ts",
    'const toolPath = "harness/lib/tool.js";\n',
  );
  write("docs/guide.md", "# guide\n");
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const manifest = validation.loadManifest();

function select(files: string[]) {
  return lib.selectAffected({ root, files, manifest });
}

describe("affected-tests selector", () => {
  it("maps a changed source file to the Jest suites that import it", () => {
    const result = select(["src/core/a.ts"]);
    expect(result.jest).toMatchObject({
      suites: [
        "src/__tests__/architecture/guard.test.ts",
        "src/core/a.test.ts",
      ],
      full: false,
      fallback: false,
    });
    // Bundled source paths map to the full browser/E2E specs, not a fallback.
    expect(result.playwright.full).toBe(true);
    expect(result.playwright.fallback).toBe(false);
    expect(result.e2e.full).toBe(true);
    expect(result.e2e.fallback).toBe(false);
    expect(result.fallback).toBe(false);
  });

  it("maps through path aliases and transitive helper imports", () => {
    expect(select(["src/shared/alias.ts"]).jest.suites).toEqual([
      "src/__tests__/architecture/guard.test.ts",
      "src/core/alias.test.ts",
    ]);
    expect(select(["src/__tests__/helpers/helper.ts"]).jest.suites).toEqual([
      "src/core/helper.test.ts",
    ]);
  });

  it("adds guardrail suites and path-referenced tests for source changes", () => {
    const harness = select(["harness/lib/tool.js"]);
    expect(harness.jest).toMatchObject({
      suites: [
        "harness/tests/tool.test.ts",
        "src/__tests__/architecture/guard.test.ts",
      ],
      full: false,
      fallback: false,
    });
  });

  it("falls back to the full Jest suite when no suite imports a source file", () => {
    const result = select(["src/core/orphan.ts"]);
    expect(result.jest.full).toBe(true);
    expect(result.jest.fallback).toBe(true);
    expect(result.jest.reasons.join(" ")).toContain("no Jest suite imports");
    expect(result.jest.suites).toEqual(
      expect.arrayContaining([
        "src/core/a.test.ts",
        "src/core/other.test.ts",
        "src/core/alias.test.ts",
        "src/core/helper.test.ts",
      ]),
    );
    expect(result.fallback).toBe(true);
  });

  it("maps a changed Playwright helper or snapshot to its importing/owner specs", () => {
    const helper = select(["src/__tests__/playwright/helper.ts"]);
    expect(helper.playwright).toMatchObject({
      specs: [
        "src/__tests__/playwright/one.spec.ts",
        "src/__tests__/playwright/three.spec.ts",
      ],
      full: false,
      fallback: false,
    });
    const snapshot = select([
      "src/__tests__/playwright/one.spec.ts-snapshots/one.png",
    ]);
    expect(snapshot.playwright).toMatchObject({
      specs: ["src/__tests__/playwright/one.spec.ts"],
      full: false,
    });
    expect(snapshot.jest.full).toBe(false);
    expect(snapshot.e2e.full).toBe(false);
  });

  it("maps a changed spec file to itself and unmapped test assets to a full suite", () => {
    const spec = select(["src/__tests__/playwright/two.spec.ts"]);
    expect(spec.playwright).toMatchObject({
      specs: ["src/__tests__/playwright/two.spec.ts"],
      full: false,
    });
    const asset = select(["src/__tests__/playwright/harness/unused.html"]);
    expect(asset.playwright.full).toBe(true);
    expect(asset.playwright.fallback).toBe(true);
    expect(asset.playwright.reasons.join(" ")).toContain(
      "not imported by a spec",
    );
  });

  it("maps E2E helpers and falls back to all E2E specs for an unmapped fixture", () => {
    const helper = select(["src/__tests__/e2e/helpers/launch.ts"]);
    expect(helper.e2e).toMatchObject({
      specs: ["src/__tests__/e2e/flow.spec.ts"],
      full: false,
    });
    const fixture = select(["src/__tests__/e2e/fixtures/sample.md"]);
    expect(fixture.e2e.full).toBe(true);
    expect(fixture.e2e.fallback).toBe(true);
    expect(fixture.e2e.specs).toEqual([
      "src/__tests__/e2e/flow.spec.ts",
      "src/__tests__/e2e/second.spec.ts",
    ]);
  });

  it("falls back conservatively for docs, unknown paths and empty diffs", () => {
    const docs = select(["docs/guide.md"]);
    expect(docs.jest.full).toBe(true);
    expect(docs.jest.fallback).toBe(true);
    expect(docs.playwright.full).toBe(false);
    expect(docs.e2e.full).toBe(false);

    const unknown = select(["mystery.xyz"]);
    expect(unknown.jest.full).toBe(true);
    expect(unknown.playwright.full).toBe(true);
    expect(unknown.e2e.full).toBe(true);
    expect(unknown.fallback).toBe(true);

    const empty = select([]);
    expect(empty.jest.full).toBe(true);
    expect(empty.playwright.full).toBe(true);
    expect(empty.e2e.full).toBe(true);
    expect(empty.fallback).toBe(true);
  });

  it("discovers suites deterministically and derives snapshot owners", () => {
    const discovered = lib.discoverSuites(
      root,
      manifest.affectedTests as never,
    );
    expect(discovered.jest).toEqual([
      "harness/tests/tool.test.ts",
      "src/__tests__/architecture/guard.test.ts",
      "src/core/a.test.ts",
      "src/core/alias.test.ts",
      "src/core/helper.test.ts",
      "src/core/other.test.ts",
    ]);
    expect(discovered.playwright).toEqual([
      "src/__tests__/playwright/one.spec.ts",
      "src/__tests__/playwright/three.spec.ts",
      "src/__tests__/playwright/two.spec.ts",
    ]);
    expect(discovered.e2e).toEqual([
      "src/__tests__/e2e/flow.spec.ts",
      "src/__tests__/e2e/second.spec.ts",
    ]);
    expect(
      lib.snapshotOwner("src/__tests__/playwright/one.spec.ts-snapshots/a.png"),
    ).toBe("src/__tests__/playwright/one.spec.ts");
    expect(
      lib.snapshotOwner("src/__tests__/foo/__snapshots__/bar.test.ts.snap"),
    ).toBe("src/__tests__/foo/bar.test.ts");
  });

  it("rejects a missing --base value and a consumed flag", () => {
    expect(bin.parseArgs(["--json"])).toEqual({
      json: true,
      base: "origin/develop",
    });
    expect(() => bin.parseArgs(["--base", "--json"])).toThrow("--base");
    expect(() => bin.parseArgs(["--base"])).toThrow("--base");
  });

  it("falls back to every runner on an unresolved internal import", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "affected-unresolved-"));
    const put = (rel: string, content: string) => {
      const full = path.join(dir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content);
    };
    put("src/a.test.ts", 'import "./missing";\n');
    put("src/__tests__/playwright/p.spec.ts", 'import "@playwright/test";\n');
    put("src/__tests__/e2e/e.spec.ts", 'import "@playwright/test";\n');
    const result = lib.selectAffected({
      root: dir,
      files: ["src/a.test.ts"],
      manifest,
    });
    fs.rmSync(dir, { recursive: true, force: true });
    expect(result.jest.full).toBe(true);
    expect(result.playwright.full).toBe(true);
    expect(result.e2e.full).toBe(true);
    expect(result.fallback).toBe(true);
    expect(result.jest.reasons.join(" ")).toContain(
      "unresolved internal import ./missing",
    );
  });
});
