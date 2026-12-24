import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  discoverPlugins,
  computeContextMenuExtensions,
} from "../../../features/plugins/registry";

let bundledDir: string;
let externalDir: string;

beforeEach(() => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "plugins-registry-test-"));
  bundledDir = path.join(tmp, "bundled");
  externalDir = path.join(tmp, "external");
  fs.mkdirSync(bundledDir, { recursive: true });
  fs.mkdirSync(externalDir, { recursive: true });
});

function writeManifest(
  dir: string,
  pluginFolder: string,
  manifest: unknown,
): void {
  const pluginDir = path.join(dir, pluginFolder);
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.writeFileSync(
    path.join(pluginDir, "plugin.json"),
    JSON.stringify(manifest),
  );
}

const validNodeManifest = (id: string, ext: string) => ({
  manifestVersion: 1,
  id,
  displayName: id,
  runtime: "node",
  entry: "index.js",
  commands: [{ id: "run", title: "Run", whenExtensions: [ext] }],
});

describe("discoverPlugins", () => {
  it("discovers a valid manifest from both the bundled and external directories", () => {
    writeManifest(bundledDir, "one", validNodeManifest("one", ".pdf"));
    writeManifest(externalDir, "two", validNodeManifest("two", ".txt"));

    const { plugins, diagnostics } = discoverPlugins(bundledDir, externalDir);

    expect(diagnostics).toHaveLength(0);
    expect(plugins.map((p) => p.manifest.id).sort()).toEqual(["one", "two"]);
    expect(plugins.find((p) => p.manifest.id === "one")?.source).toBe(
      "bundled",
    );
    expect(plugins.find((p) => p.manifest.id === "two")?.source).toBe(
      "external",
    );
  });

  it("skips an invalid manifest with a diagnostic, without affecting other valid plugins", () => {
    writeManifest(bundledDir, "good", validNodeManifest("good", ".pdf"));
    writeManifest(bundledDir, "bad", { manifestVersion: 1, id: "bad" }); // missing required fields

    const { plugins, diagnostics } = discoverPlugins(bundledDir, externalDir);

    expect(plugins.map((p) => p.manifest.id)).toEqual(["good"]);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].reason).toBeTruthy();
  });

  it("skips a second plugin with a duplicate id (bundled wins, external is skipped)", () => {
    writeManifest(bundledDir, "dup", validNodeManifest("dup", ".pdf"));
    writeManifest(
      externalDir,
      "dup-external-copy",
      validNodeManifest("dup", ".txt"),
    );

    const { plugins, diagnostics } = discoverPlugins(bundledDir, externalDir);

    expect(plugins).toHaveLength(1);
    expect(plugins[0].source).toBe("bundled");
    expect(
      diagnostics.some((d) => d.reason.includes("duplicate plugin id")),
    ).toBe(true);
  });

  it("returns an empty list (never throws) when neither directory exists", () => {
    const missingBundled = path.join(bundledDir, "does-not-exist");
    const missingExternal = path.join(externalDir, "does-not-exist");

    const { plugins, diagnostics } = discoverPlugins(
      missingBundled,
      missingExternal,
    );

    expect(plugins).toEqual([]);
    expect(diagnostics).toEqual([]);
  });
});

describe("computeContextMenuExtensions", () => {
  it("computes the de-duplicated, lower-cased union across multiple plugins", () => {
    writeManifest(bundledDir, "a", validNodeManifest("a", ".PDF"));
    writeManifest(externalDir, "b", validNodeManifest("b", ".pdf"));
    writeManifest(externalDir, "c", validNodeManifest("c", ".txt"));
    writeManifest(externalDir, "d", validNodeManifest("d", ".doc"));

    const { plugins } = discoverPlugins(bundledDir, externalDir);
    expect(computeContextMenuExtensions(plugins)).toEqual([
      ".doc",
      ".pdf",
      ".txt",
    ]);
  });

  it("excludes paletteOnly commands", () => {
    writeManifest(bundledDir, "a", {
      manifestVersion: 1,
      id: "a",
      displayName: "a",
      runtime: "node",
      entry: "index.js",
      commands: [
        {
          id: "run",
          title: "Run",
          whenExtensions: [".pdf"],
          paletteOnly: true,
        },
      ],
    });

    const { plugins } = discoverPlugins(bundledDir, externalDir);
    expect(computeContextMenuExtensions(plugins)).toEqual([]);
  });
});
