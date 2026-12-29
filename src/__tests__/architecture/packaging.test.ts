/** @jest-environment node */
/**
 * Local .vsix packaging helpers (scripts/lib/packaging.js): what must never
 * ship in the .vsix, and which versions earlier local builds already took.
 */
import * as fs from "fs";
import * as path from "path";
import { createRequire } from "module";

const ROOT = path.resolve(__dirname, "../../..");
const lib = createRequire(__filename)(
  path.join(ROOT, "scripts/lib/packaging.js"),
) as {
  VSCE_PACKAGE_FLAGS: string;
  BASE_CONTENT_URL: string;
  BASE_IMAGES_URL: string;
  findForbiddenPackagedFiles(
    paths: string[],
  ): { path: string; reason: string }[];
  versionsInReleases(entries: string[], packageName: string): Set<string>;
  notNewerThan(known: Iterable<string>): (candidate: string) => boolean;
};

describe("notNewerThan", () => {
  it("takes every candidate at or below the newest known version", () => {
    const taken = lib.notNewerThan(["2026.11.1502", "2026.9.3001", "garbage"]);
    expect(taken("2026.11.1501")).toBe(true);
    expect(taken("2026.11.1502")).toBe(true);
    expect(taken("2026.11.1503")).toBe(false);
    expect(taken("2026.12.101")).toBe(false);
    expect(lib.notNewerThan([])("2026.11.1501")).toBe(false);
  });
});

describe("findForbiddenPackagedFiles", () => {
  it("flags scratch output and credentials", () => {
    const found = lib.findForbiddenPackagedFiles([
      "tmp/perf/profile.cpuprofile",
      ".tmp/x.log",
      "test-output/a.png",
      "CREDENTIALS.env",
      ".env",
      "dist/vendor/plugin/.env.local",
      "tmp\\windows.log",
      ".codegraph/codegraph.db",
      ".vitepress/cache/vue.js",
      ".vscode/launch.json",
      "media/readme/hero.png",
      "media/emoji-data.json",
      "AGENTS.md",
      "SECURITY.md",
      "opencode.json",
      "skills-lock.json",
      ".dependency-cruiser.cjs",
      "dist/node_modules/@excalidraw/excalidraw/node_modules/.bin/katex",
      "dist/node_modules/@excalidraw/excalidraw/README.md",
      "dist/node_modules/@excalidraw/markdown-to-text/.editorconfig",
      "dist/node_modules/pkg/man/tool.1",
      "dist/node_modules/@excalidraw/laser-pointer/package-lock.json",
      "dist/node_modules/@excalidraw/excalidraw/tsconfig.json",
    ]);
    expect(found.map((f) => f.path)).toEqual([
      "tmp/perf/profile.cpuprofile",
      ".tmp/x.log",
      "test-output/a.png",
      "CREDENTIALS.env",
      ".env",
      "dist/vendor/plugin/.env.local",
      "tmp/windows.log",
      ".codegraph/codegraph.db",
      ".vitepress/cache/vue.js",
      ".vscode/launch.json",
      "media/readme/hero.png",
      "media/emoji-data.json",
      "AGENTS.md",
      "SECURITY.md",
      "opencode.json",
      "skills-lock.json",
      ".dependency-cruiser.cjs",
      "dist/node_modules/@excalidraw/excalidraw/node_modules/.bin/katex",
      "dist/node_modules/@excalidraw/excalidraw/README.md",
      "dist/node_modules/@excalidraw/markdown-to-text/.editorconfig",
      "dist/node_modules/pkg/man/tool.1",
      "dist/node_modules/@excalidraw/laser-pointer/package-lock.json",
      "dist/node_modules/@excalidraw/excalidraw/tsconfig.json",
    ]);
  });

  it("allows shipped files, including .env.example and names that only contain tmp", () => {
    expect(
      lib.findForbiddenPackagedFiles([
        "package.json",
        "dist/extension.js",
        "dist/vendor/plugin/.env.example",
        "dist/tmp-helper.js",
        "media/flow-activity.svg",
        "media/walkthrough/ai.md",
        "dist/node_modules/@excalidraw/excalidraw/dist/prod/index.js",
        "dist/node_modules/@excalidraw/excalidraw/package.json",
        "dist/pdfjs/pdf.worker.min.mjs",
        "dist/skills/flow-markdown/SKILL.md",
        "",
      ]),
    ).toEqual([]);
  });
});

describe("versionsInReleases", () => {
  it("reads .vsix file names and v<version> folders for this package only", () => {
    const versions = lib.versionsInReleases(
      [
        "flow-2026.11.1502.vsix",
        "v2026.11.1302",
        "other-ext-2026.11.1503.vsix",
        "notes.md",
        "vnext",
      ],
      "flow",
    );
    expect([...versions].sort()).toEqual(["2026.11.1302", "2026.11.1502"]);
  });
});

describe(".vscodeignore", () => {
  const lines = fs
    .readFileSync(path.join(ROOT, ".vscodeignore"), "utf8")
    .split(/\r?\n/);
  const text = lines.join("\n");

  it("excludes tmp/ so job scratch files never ship", () => {
    expect(lines).toContain("tmp/");
    expect(lines).toContain("tmp/**");
    expect(lines).toContain(".tmp/**");
    expect(lines.indexOf("tmp/**")).toBeGreaterThan(lines.indexOf("**/*.env"));
    expect(lines).not.toContain("!**/.env.example");
  });

  it("excludes env/credential files so release tokens never ship", () => {
    for (const pattern of [
      ".env",
      "*.env",
      "**/*.env",
      "CREDENTIALS.env",
      "**/.env",
    ]) {
      expect(lines).toContain(pattern);
    }
  });

  it("excludes local caches, dev configs and README-only media", () => {
    for (const pattern of [
      ".codegraph/**",
      ".vitepress/**",
      ".vscode/**",
      "media/readme/**",
      "media/emoji-data.json",
      "AGENTS.md",
      "SECURITY.md",
      "opencode.json",
      "skills-lock.json",
      ".dependency-cruiser.cjs",
      "dist/node_modules/**/.bin/**",
      "dist/node_modules/**/README.md",
      "dist/node_modules/**/package-lock.json",
      "dist/node_modules/**/tsconfig*.json",
    ]) {
      expect(lines).toContain(pattern);
    }
  });

  it("has no stale dist whitelist rules and keeps the walkthrough allow rule without a bundled tour", () => {
    expect(lines).not.toContain(".harness/**");
    expect(text).not.toContain("semantic-index-worker");
    expect(lines.some((line) => line.startsWith("!dist/"))).toBe(false);
    expect(lines).toContain("!media/walkthrough/*.md");
    expect(lines.some((line) => line.startsWith("!samples/"))).toBe(false);
    expect(lines.some((line) => /^!media\/\*\*/.test(line))).toBe(false);
  });
});

describe("packaging scripts", () => {
  const packageJson = JSON.parse(
    fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
  ) as {
    scripts: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  it("uses shared vsce flags that rewrite relative README links to the repository", () => {
    expect(lib.BASE_CONTENT_URL).toBe(
      "https://github.com/kamransethi/Flow/blob/develop",
    );
    expect(lib.BASE_IMAGES_URL).toBe(
      "https://raw.githubusercontent.com/kamransethi/Flow/develop",
    );
    expect(lib.VSCE_PACKAGE_FLAGS).toContain(
      `--baseContentUrl ${lib.BASE_CONTENT_URL}`,
    );
    expect(lib.VSCE_PACKAGE_FLAGS).toContain(
      `--baseImagesUrl ${lib.BASE_IMAGES_URL}`,
    );
    expect(lib.VSCE_PACKAGE_FLAGS).not.toContain("--no-rewrite-relative-links");
  });

  it("keeps package scripts free of stale commands and duplicate prepublish builds", () => {
    expect(packageJson.scripts.dev).toBeUndefined();
    expect(packageJson.scripts.repackage).toBeUndefined();
    expect(packageJson.scripts["vscode:prepublish"]).toBe(
      "npm run build:release:no-test",
    );
    expect(packageJson.scripts["package:release"]).toBe(
      "node scripts/package-release.js",
    );
    expect(packageJson.scripts.vsix).toBe(
      "npm run build:release && npm run package:release -- --prebuilt",
    );
  });

  it("runs the complete release build once in package.js and suppresses prepublish while packaging", () => {
    const packageSrc = fs.readFileSync(
      path.join(ROOT, "scripts/package.js"),
      "utf8",
    );
    expect(packageSrc).toContain("npm run build:release:no-test");
    expect(packageSrc).not.toContain("build:extension:release &&");
    expect(packageSrc).toContain(
      "delete pkgBefore.scripts?.['vscode:prepublish']",
    );
    expect(packageSrc).toContain("VSCE_PACKAGE_FLAGS");
    const wrapper = fs.readFileSync(
      path.join(ROOT, "scripts/package-release.js"),
      "utf8",
    );
    expect(wrapper).toContain("VSCE_PACKAGE_FLAGS");
    expect(wrapper).not.toContain("--no-rewrite-relative-links");
    expect(wrapper).toContain("npm run build:release:no-test");
    expect(wrapper).toContain("--prebuilt");
    expect(wrapper).toContain('process.on("exit", restore)');
    expect(wrapper).toMatch(/finally\s*\{\s*restore\(\);/);
  });

  it("emits UTF-8 bundles so release builds stay inside the eager-JS budget", () => {
    for (const rel of [
      "scripts/build-extension.js",
      "scripts/build-webview.js",
    ]) {
      expect(fs.readFileSync(path.join(ROOT, rel), "utf8")).toContain(
        "charset: 'utf8'",
      );
    }
  });
});
