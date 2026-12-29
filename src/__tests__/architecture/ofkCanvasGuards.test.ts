/** @jest-environment node */
/**
 * OpenFlowKit canvas release guards (spec 251): require vs dev build decisions,
 * build stamp verification, index.html asset checks, packaged-file checks and
 * the fetch script decision logic. Temp dirs only; no network or real checkout.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const ROOT = path.resolve(__dirname, "../../..");
const guards = createRequire(__filename)(
  path.join(ROOT, "scripts/lib/ofkCanvasGuards.js"),
) as {
  STAMP_FILE: string;
  MIN_CANVAS_FILES: number;
  isRequireMode(env: Record<string, string>, argv: string[]): boolean;
  isSkipMode(env: Record<string, string>): boolean;
  resolveCanvasSource(opts: {
    root: string;
    mainRoot?: string;
    env: Record<string, string>;
    homedir: string;
    existsSync: (p: string) => boolean;
  }): string;
  evaluateCanvasBuild(opts: {
    requireMode: boolean;
    skipMode?: boolean;
    hasExistingBundle?: boolean;
    hasCheckout: boolean;
    hasVite: boolean;
    head: string | null;
    lockCommit: string;
    src: string;
  }): {
    status: "build" | "skip" | "error";
    message?: string;
    warnings?: string[];
  };
  collectCanvasTree(dir: string): { fileCount: number; totalBytes: number };
  createCanvasStamp(opts: {
    dir: string;
    lock: { version: string; commit: string };
    sourceHead: string | null;
    builtAt?: string;
  }): Record<string, unknown>;
  writeCanvasStamp(dir: string, stamp: Record<string, unknown>): void;
  loadCanvasStamp(dir: string): {
    stamp: Record<string, unknown> | null;
    error: string | null;
  };
  extractLocalAssetRefs(html: string): string[];
  verifyCanvasDist(opts: {
    root: string;
    lock: { version: string; commit: string };
    requireMode: boolean;
    minFiles?: number;
    minBytes?: number;
  }): { problems: string[]; warnings: string[]; refs: string[] };
  missingCanvasPackagedFiles(opts: {
    listingLines: string[];
    refs?: string[];
  }): string[];
  verifyCanvasPackagedFiles(opts: {
    listingLines: string[];
    canvasDir: string;
    requireMode: boolean;
  }): { problems: string[]; warnings: string[] };
  decideCanvasFetch(opts: {
    targetExists: boolean;
    isEmptyDir?: boolean;
    isGitRepo?: boolean;
    head?: string | null;
    dirty?: boolean;
    hasVite?: boolean;
    lockCommit: string;
  }): { action: "clone" | "noop" | "install" | "refuse"; reason?: string };
};

const LOCK = {
  version: "2.2.0",
  commit: "1e87d40c7e55797a09c3c407308b95a5912c8571",
};
const STAMP = guards.STAMP_FILE;
const tmpRoots: string[] = [];

function tmpDir(prefix = "flow-ofk-guard-"): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpRoots.push(dir);
  return dir;
}

afterAll(() => {
  for (const dir of tmpRoots) fs.rmSync(dir, { recursive: true, force: true });
});

function write(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, "utf8");
}

function makeCanvasFixture(
  html = '<script src="./assets/index-x.js"></script>',
): {
  root: string;
  dir: string;
} {
  const root = tmpDir();
  const dir = path.join(root, "dist", "ofk-canvas");
  write(path.join(dir, "index.html"), html);
  write(path.join(dir, "assets/index-x.js"), "console.log('x');");
  const stamp = guards.createCanvasStamp({
    dir,
    lock: LOCK,
    sourceHead: LOCK.commit,
    builtAt: "2026-12-29T00:00:00.000Z",
  });
  guards.writeCanvasStamp(dir, stamp);
  return { root, dir };
}

describe("require-mode build decision", () => {
  it("reads the env flag or --require", () => {
    expect(guards.isRequireMode({}, [])).toBe(false);
    expect(guards.isRequireMode({ FLOW_REQUIRE_OFK_CANVAS: "1" }, [])).toBe(
      true,
    );
    expect(guards.isRequireMode({}, ["--require"])).toBe(true);
    expect(guards.isRequireMode({ FLOW_REQUIRE_OFK_CANVAS: "0" }, [])).toBe(
      false,
    );
  });

  it("resolves OPENFLOWKIT_SRC, then tmp fetch, then the home default", () => {
    expect(
      guards.resolveCanvasSource({
        root: "/repo",
        env: { OPENFLOWKIT_SRC: "/custom/src" },
        homedir: "/home/me",
        existsSync: () => false,
      }),
    ).toBe(path.resolve("/custom/src"));
    expect(
      guards.resolveCanvasSource({
        root: "/repo",
        env: {},
        homedir: "/home/me",
        existsSync: (p) => p === path.join("/repo", "tmp", "ofk-canvas-src"),
      }),
    ).toBe(path.join("/repo", "tmp", "ofk-canvas-src"));
    expect(
      guards.resolveCanvasSource({
        root: "/repo",
        env: {},
        homedir: "/home/me",
        existsSync: () => false,
      }),
    ).toBe(
      path.join("/home/me", "Documents", "GitHub", "GitHub.com", "openflowkit"),
    );
  });

  it("resolves the main checkout fetch and sibling checkouts for worktrees (spec 252)", () => {
    const mainFetch = path.join("/repo", "tmp", "ofk-canvas-src");
    expect(
      guards.resolveCanvasSource({
        root: "/repo/.opencode/worktrees/lane",
        mainRoot: "/repo",
        env: {},
        homedir: "/home/me",
        existsSync: (p) => p === mainFetch,
      }),
    ).toBe(mainFetch);
    const sibling = path.join("/srv", "openflowkit");
    expect(
      guards.resolveCanvasSource({
        root: "/srv/Flow",
        mainRoot: "/srv/Flow",
        env: {},
        homedir: "/home/me",
        existsSync: (p) => p === sibling,
      }),
    ).toBe(sibling);
    // The checkout's own fetch wins over a sibling checkout.
    expect(
      guards.resolveCanvasSource({
        root: "/srv/Flow",
        env: {},
        homedir: "/home/me",
        existsSync: () => true,
      }),
    ).toBe(path.join("/srv/Flow", "tmp", "ofk-canvas-src"));
  });

  it("fails in dev and require mode when the checkout is missing and no bundle exists (spec 252)", () => {
    const args = {
      hasCheckout: false,
      hasVite: false,
      head: null,
      lockCommit: LOCK.commit,
      src: "/src/ofk",
    };
    const dev = guards.evaluateCanvasBuild({ ...args, requireMode: false });
    expect(dev.status).toBe("error");
    expect(dev.message).toContain("source not found");
    expect(dev.message).toContain("fetch:ofk-canvas");
    expect(dev.message).toContain("FLOW_SKIP_OFK_CANVAS=1");
    const required = guards.evaluateCanvasBuild({ ...args, requireMode: true });
    expect(required.status).toBe("error");
    expect(required.message).toContain("fetch:ofk-canvas");
    expect(required.message).toContain("OPENFLOWKIT_SRC");
  });

  it("skips in dev only with an existing bundle or the explicit skip opt-out (spec 252)", () => {
    const args = {
      hasCheckout: false,
      hasVite: false,
      head: null,
      lockCommit: LOCK.commit,
      src: "/src/ofk",
      requireMode: false,
    };
    const stale = guards.evaluateCanvasBuild({
      ...args,
      hasExistingBundle: true,
    });
    expect(stale.status).toBe("skip");
    expect(stale.message).toContain("may be stale");
    const skipped = guards.evaluateCanvasBuild({ ...args, skipMode: true });
    expect(skipped.status).toBe("skip");
    expect(skipped.message).toContain("FLOW_SKIP_OFK_CANVAS=1");
    // The opt-out never weakens require mode.
    expect(
      guards.evaluateCanvasBuild({
        ...args,
        requireMode: true,
        skipMode: true,
        hasExistingBundle: true,
      }).status,
    ).toBe("error");
    expect(guards.isSkipMode({ FLOW_SKIP_OFK_CANVAS: "1" })).toBe(true);
    expect(guards.isSkipMode({})).toBe(false);
  });

  it("fails in dev and require mode when node_modules/vite is missing and no bundle exists", () => {
    const args = {
      hasCheckout: true,
      hasVite: false,
      head: LOCK.commit,
      lockCommit: LOCK.commit,
      src: "/src/ofk",
    };
    expect(
      guards.evaluateCanvasBuild({ ...args, requireMode: false }).status,
    ).toBe("error");
    expect(
      guards.evaluateCanvasBuild({
        ...args,
        requireMode: false,
        hasExistingBundle: true,
      }).status,
    ).toBe("skip");
    const required = guards.evaluateCanvasBuild({ ...args, requireMode: true });
    expect(required.status).toBe("error");
    expect(required.message).toContain("npm ci");
  });

  it("warns on a commit mismatch in dev but fails in require mode", () => {
    const args = {
      hasCheckout: true,
      hasVite: true,
      head: "f".repeat(40),
      lockCommit: LOCK.commit,
      src: "/src/ofk",
    };
    const dev = guards.evaluateCanvasBuild({ ...args, requireMode: false });
    expect(dev.status).toBe("build");
    expect(dev.warnings?.[0]).toContain("differs from the pinned");
    const required = guards.evaluateCanvasBuild({ ...args, requireMode: true });
    expect(required.status).toBe("error");
    expect(required.message).toContain(LOCK.commit);
  });

  it("fails in require mode when HEAD cannot be determined", () => {
    const args = {
      hasCheckout: true,
      hasVite: true,
      head: null,
      lockCommit: LOCK.commit,
      src: "/src/ofk",
    };
    expect(
      guards.evaluateCanvasBuild({ ...args, requireMode: false }).status,
    ).toBe("build");
    const required = guards.evaluateCanvasBuild({ ...args, requireMode: true });
    expect(required.status).toBe("error");
    expect(required.message).toContain("HEAD");
  });

  it("builds on the pinned commit", () => {
    const result = guards.evaluateCanvasBuild({
      requireMode: true,
      hasCheckout: true,
      hasVite: true,
      head: LOCK.commit,
      lockCommit: LOCK.commit,
      src: "/src/ofk",
    });
    expect(result).toEqual({ status: "build", warnings: [] });
  });
});

describe("build stamp and dist verification", () => {
  it("records the lock, source HEAD, counts and timestamp and excludes itself", () => {
    const { dir } = makeCanvasFixture();
    const first = guards.collectCanvasTree(dir);
    const { stamp, error } = guards.loadCanvasStamp(dir);
    expect(error).toBeNull();
    expect(stamp).toMatchObject({
      lockVersion: LOCK.version,
      lockCommit: LOCK.commit,
      sourceHead: LOCK.commit,
      fileCount: first.fileCount,
      totalBytes: first.totalBytes,
      builtAt: expect.any(String),
    });
    expect(stamp?.fileCount).toBe(2);
  });

  it("passes require and dev checks on a complete stamped bundle", () => {
    const { root } = makeCanvasFixture();
    const opts = { root, lock: LOCK, minFiles: 1, minBytes: 10 };
    expect(
      guards.verifyCanvasDist({ ...opts, requireMode: true }),
    ).toMatchObject({
      problems: [],
      refs: ["assets/index-x.js"],
    });
    expect(
      guards.verifyCanvasDist({ ...opts, requireMode: false }).warnings,
    ).toEqual([]);
  });

  it("fails in require mode and warns in dev when the stamp is missing", () => {
    const { root, dir } = makeCanvasFixture();
    fs.rmSync(path.join(dir, STAMP));
    const opts = { root, lock: LOCK, minFiles: 1, minBytes: 10 };
    const required = guards.verifyCanvasDist({ ...opts, requireMode: true });
    expect(required.problems.join("\n")).toContain(STAMP);
    const dev = guards.verifyCanvasDist({ ...opts, requireMode: false });
    expect(dev.problems).toEqual([]);
    expect(dev.warnings.join("\n")).toContain(STAMP);
  });

  it("fails when the stamp commit or source HEAD does not match the lock", () => {
    const { root, dir } = makeCanvasFixture();
    const { stamp } = guards.loadCanvasStamp(dir);
    guards.writeCanvasStamp(dir, { ...stamp, lockCommit: "bad" });
    const opts = {
      root,
      lock: LOCK,
      minFiles: 1,
      minBytes: 10,
      requireMode: true,
    };
    expect(guards.verifyCanvasDist(opts).problems.join("\n")).toContain(
      "does not match the pinned",
    );

    guards.writeCanvasStamp(dir, { ...stamp, sourceHead: "bad" });
    expect(guards.verifyCanvasDist(opts).problems.join("\n")).toContain(
      "source HEAD",
    );
  });

  it("fails when index.html or a referenced local asset is missing", () => {
    const missingIndex = makeCanvasFixture();
    fs.rmSync(path.join(missingIndex.dir, "index.html"));
    expect(
      guards
        .verifyCanvasDist({
          root: missingIndex.root,
          lock: LOCK,
          requireMode: true,
          minFiles: 1,
          minBytes: 10,
        })
        .problems.join("\n"),
    ).toContain("index.html");

    const missingAsset = makeCanvasFixture(
      '<script src="./assets/index-x.js"></script><link href="./assets/missing.css">',
    );
    expect(
      guards
        .verifyCanvasDist({
          root: missingAsset.root,
          lock: LOCK,
          requireMode: true,
          minFiles: 1,
          minBytes: 10,
        })
        .problems.join("\n"),
    ).toContain("assets/missing.css");
  });

  it("extracts only local, deduplicated asset references", () => {
    expect(
      guards.extractLocalAssetRefs(
        '<link href="./a.css"><script src="./assets/b.js?v=1"></script>' +
          '<script src="https://example.com/x.js"></script>' +
          '<img src="data:image/png;base64,AA"><a href="#top">x</a>' +
          '<script src="./assets/b.js"></script>',
      ),
    ).toEqual(["a.css", "assets/b.js"]);
  });

  it("fails when the recorded counts are stale or trivial", () => {
    const { root, dir } = makeCanvasFixture();
    const { stamp } = guards.loadCanvasStamp(dir);
    guards.writeCanvasStamp(dir, { ...stamp, fileCount: 999 });
    const stale = guards.verifyCanvasDist({
      root,
      lock: LOCK,
      requireMode: true,
      minFiles: 1,
      minBytes: 10,
    });
    expect(stale.problems.join("\n")).toContain(
      "does not match its build stamp",
    );

    const tiny = makeCanvasFixture();
    const trivial = guards.verifyCanvasDist({
      root: tiny.root,
      lock: LOCK,
      requireMode: true,
    });
    expect(trivial.problems.join("\n")).toContain("incomplete");
    expect(guards.MIN_CANVAS_FILES).toBeGreaterThanOrEqual(100);
  });
});

describe("packaged files check", () => {
  it("requires index.html, the stamp and every referenced asset in vsce ls", () => {
    const refs = ["assets/index-x.js", "assets/index-y.css"];
    const complete = guards.missingCanvasPackagedFiles({
      refs,
      listingLines: [
        "package.json",
        "dist/ofk-canvas/index.html",
        "dist/ofk-canvas/flow-ofk-build.json",
        "dist\\ofk-canvas\\assets\\index-x.js",
        "./dist/ofk-canvas/assets/index-y.css",
      ],
    });
    expect(complete).toEqual([]);
    expect(
      guards.missingCanvasPackagedFiles({
        refs,
        listingLines: ["dist/ofk-canvas/index.html"],
      }),
    ).toEqual([
      "dist/ofk-canvas/flow-ofk-build.json",
      "dist/ofk-canvas/assets/index-x.js",
      "dist/ofk-canvas/assets/index-y.css",
    ]);
  });

  it("fails in require mode and warns in dev when listing entries are absent", () => {
    const { dir } = makeCanvasFixture();
    const listingLines = ["dist/ofk-canvas/index.html"];
    const required = guards.verifyCanvasPackagedFiles({
      listingLines,
      canvasDir: dir,
      requireMode: true,
    });
    expect(required.problems.length).toBeGreaterThan(0);
    const dev = guards.verifyCanvasPackagedFiles({
      listingLines,
      canvasDir: dir,
      requireMode: false,
    });
    expect(dev.problems).toEqual([]);
    expect(dev.warnings.length).toBeGreaterThan(0);
  });
});

describe("fetch decision logic", () => {
  const base = { lockCommit: LOCK.commit };
  it("clones a missing or empty target", () => {
    expect(
      guards.decideCanvasFetch({ ...base, targetExists: false }).action,
    ).toBe("clone");
    expect(
      guards.decideCanvasFetch({
        ...base,
        targetExists: true,
        isEmptyDir: true,
      }).action,
    ).toBe("clone");
  });
  it("refuses a non-git or dirty or differently pinned checkout", () => {
    expect(
      guards.decideCanvasFetch({
        ...base,
        targetExists: true,
        isGitRepo: false,
      }).action,
    ).toBe("refuse");
    expect(
      guards.decideCanvasFetch({
        ...base,
        targetExists: true,
        isGitRepo: true,
        head: LOCK.commit,
        dirty: true,
      }).action,
    ).toBe("refuse");
    expect(
      guards.decideCanvasFetch({
        ...base,
        targetExists: true,
        isGitRepo: true,
        head: "a".repeat(40),
      }).action,
    ).toBe("refuse");
  });
  it("no-ops on the correct checkout and installs when node_modules/vite is missing", () => {
    expect(
      guards.decideCanvasFetch({
        ...base,
        targetExists: true,
        isGitRepo: true,
        head: LOCK.commit,
        hasVite: true,
      }).action,
    ).toBe("noop");
    expect(
      guards.decideCanvasFetch({
        ...base,
        targetExists: true,
        isGitRepo: true,
        head: LOCK.commit,
        hasVite: false,
      }).action,
    ).toBe("install");
  });

  it("fetch CLI refuses a non-git target without clobbering it", () => {
    const dir = tmpDir("flow-ofk-fetch-");
    write(path.join(dir, "keep.txt"), "do not delete");
    const script = path.join(ROOT, "scripts/fetch-ofk-canvas-src.js");
    const result = spawnSync(process.execPath, [script, "--no-install"], {
      encoding: "utf8",
      env: { ...process.env, OPENFLOWKIT_SRC: dir },
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("not a git checkout");
    expect(fs.readFileSync(path.join(dir, "keep.txt"), "utf8")).toBe(
      "do not delete",
    );
  });
});

describe("build script CLI require mode", () => {
  const script = path.join(ROOT, "scripts/build-ofk-canvas.js");
  const envBase = { ...process.env };
  delete envBase.FLOW_REQUIRE_OFK_CANVAS;
  delete envBase.FLOW_SKIP_OFK_CANVAS;

  it("skips with exit 0 only on the explicit opt-out and fails in require mode when source is missing", () => {
    const missing = path.join(tmpDir(), "no-such-checkout");
    const dev = spawnSync(process.execPath, [script], {
      encoding: "utf8",
      env: {
        ...envBase,
        OPENFLOWKIT_SRC: missing,
        FLOW_SKIP_OFK_CANVAS: "1",
      },
    });
    expect(dev.status).toBe(0);
    expect(dev.stdout).toContain("skipping");

    const required = spawnSync(process.execPath, [script], {
      encoding: "utf8",
      env: {
        ...envBase,
        OPENFLOWKIT_SRC: missing,
        FLOW_REQUIRE_OFK_CANVAS: "1",
      },
    });
    expect(required.status).toBe(1);
    expect(required.stderr).toContain("fetch:ofk-canvas");
  });
});

describe("release wiring", () => {
  const ops = path.join(ROOT, "scripts");
  it("release builds use the require-mode canvas build and verify", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
    );
    for (const name of ["build:release", "build:release:no-test"]) {
      expect(pkg.scripts[name]).toContain("build:ofk-canvas:release");
      expect(pkg.scripts[name]).toContain("verify-build:release");
    }
    expect(pkg.scripts["build:ofk-canvas:release"]).toContain("--require");
    expect(pkg.scripts["verify-build:release"]).toContain("--require");
    expect(pkg.scripts["fetch:ofk-canvas"]).toContain(
      "fetch-ofk-canvas-src.js",
    );
  });

  it("every packaging/release entry point sets the require env for its build", () => {
    const read = (file: string) =>
      fs.readFileSync(path.join(ops, file), "utf8");
    const envLiteral = /FLOW_REQUIRE_OFK_CANVAS:\s*['"]1['"]/;
    const pkgSource = read("package.js");
    expect(pkgSource).toMatch(envLiteral);
    expect(pkgSource).toMatch(
      /execSync\('npm run build:release:no-test',\s*\{[^}]*env:\s*releaseEnv/,
    );
    const prebuiltSource = read("package-release.js");
    expect(prebuiltSource).toMatch(envLiteral);
    expect(prebuiltSource).toMatch(
      /execSync\("npm run build:release:no-test",\s*\{[^}]*env:\s*releaseEnv/,
    );
    expect(prebuiltSource).toMatch(
      /execSync\("npm run verify-build:release",\s*\{[^}]*env:\s*releaseEnv/,
    );
    const releaseSource = read("release.mjs");
    expect(releaseSource).toMatch(/FLOW_REQUIRE_OFK_CANVAS:\s*'1'/);
    expect(releaseSource).toMatch(
      /run\('npm run gate:release',\s*\{[^}]*env:\s*releaseEnv/,
    );
    expect(releaseSource).toMatch(
      /run\('npm run build:release',\s*\{[^}]*env:\s*releaseEnv/,
    );
    const gateSource = read("run-release-gate.js");
    expect(gateSource).toMatch(
      /spawnSync\([\s\S]*?env:\s*\{\s*\.\.\.process\.env,\s*FLOW_REQUIRE_OFK_CANVAS:\s*"1"\s*\}/,
    );
  });

  it("canvas tests fail in require mode instead of skipping", () => {
    const specs = [
      "src/__tests__/playwright/ofk-canvas.spec.ts",
      "src/__tests__/e2e/openflow-canvas.spec.ts",
      "src/__tests__/e2e/40-feature-tour.spec.ts",
    ];
    for (const rel of specs) {
      expect({
        rel,
        requires: fs
          .readFileSync(path.join(ROOT, rel), "utf8")
          .includes("FLOW_REQUIRE_OFK_CANVAS"),
      }).toEqual({ rel, requires: true });
    }
  });
});
