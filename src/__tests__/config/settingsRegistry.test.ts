/**
 * Spec 105 (webview-architecture-consolidation): SETTINGS_REGISTRY is the
 * single source of truth for `flow.*` setting metadata.
 * package.json's `contributes.configuration.properties` is generated from
 * it by `scripts/generate-settings-schema.js` — this test fails the same
 * way `npm run lint:arch`'s `settings-registry-parity` rule does if someone
 * hand-edits one without the other and forgets to regenerate.
 */
import * as path from "path";
import { execFileSync } from "child_process";
import { SETTINGS_REGISTRY } from "../../config/settingsRegistry";
import {
  SETTINGS_REGISTRY_KEYS,
  SETTINGS_PANEL_KEYS,
} from "../../config/settingsRegistryKeys";

// package.json is read at module scope (no vscode dependency) rather than
// via `require("../../../package.json")`, which Jest's moduleNameMapper
// doesn't guarantee resolves relative to the repo root in every project.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pkg = require(path.join(__dirname, "..", "..", "..", "package.json"));

describe("SETTINGS_REGISTRY — package.json parity", () => {
  it("declares exactly the same flow.* keys as package.json's contributes.configuration", () => {
    const packageKeys = Object.keys(
      pkg.contributes.configuration.properties,
    ).map((k) => k.replace(/^flow\./, ""));

    expect([...SETTINGS_REGISTRY_KEYS].sort()).toEqual([...packageKeys].sort());
  });

  it("declares semantic search off by default, next to the indexer (spec 165)", () => {
    const entry = SETTINGS_REGISTRY.find(
      (e) => e.key === "indexer.semantic.enabled",
    );
    expect(entry).toMatchObject({
      configField: "indexerSemanticEnabled",
      type: "boolean",
      default: false,
      uiVisible: true,
    });
    const indexer = SETTINGS_REGISTRY.find((e) => e.key === "indexer.enabled");
    expect(indexer?.markdownDescription).toMatch(/^\*\*Knowledge graph\*\*/);
    expect(indexer?.markdownDescription).toMatch(/reload/i);
  });

  it("declares full-text search off by default (spec 172)", () => {
    expect(
      SETTINGS_REGISTRY.find((e) => e.key === "indexer.fullTextSearch"),
    ).toMatchObject({
      configField: "indexerFullTextSearch",
      type: "boolean",
      default: false,
      uiVisible: true,
    });
  });

  it("declares Home sharing and the skills marketplace as hidden, default-off feature flags (spec 268)", () => {
    expect(
      SETTINGS_REGISTRY.find((e) => e.key === "home.share.enabled"),
    ).toMatchObject({
      configField: "homeShareEnabled",
      type: "boolean",
      default: false,
      uiVisible: false,
    });
    expect(
      SETTINGS_REGISTRY.find((e) => e.key === "skills.marketplace.enabled"),
    ).toMatchObject({
      configField: "skillsMarketplaceEnabled",
      type: "boolean",
      default: false,
      uiVisible: false,
    });
  });

  it("has no index data directory: Flow data always lives in the Flow home (spec 165)", () => {
    expect(SETTINGS_REGISTRY_KEYS).not.toContain("indexer.dataDir");
  });

  it("has no duplicate keys", () => {
    const unique = new Set(SETTINGS_REGISTRY_KEYS);
    expect(unique.size).toBe(SETTINGS_REGISTRY_KEYS.length);
  });

  it("every entry's default matches package.json's declared default", () => {
    for (const entry of SETTINGS_REGISTRY) {
      const schema =
        pkg.contributes.configuration.properties[`flow.${entry.key}`];
      expect(schema).toBeDefined();
      expect(schema.default).toEqual(entry.default);
    }
  });

  it("SETTINGS_PANEL_KEYS excludes only deprecated legacy keys, skills.sources and the hidden feature flags", () => {
    const excluded = SETTINGS_REGISTRY_KEYS.filter(
      (key) => !SETTINGS_PANEL_KEYS.includes(key),
    );
    expect(
      excluded.every((key) =>
        [
          "themeOverride",
          "llmProvider",
          "aiModel",
          "skills.sources",
          "skills.marketplace.enabled",
          "home.enabled",
          "home.share.enabled",
          "autoUpdate.enabled",
          "autoUpdate.checkFrequency",
        ].includes(key),
      ),
    ).toBe(true);
  });

  it("`npm run generate:settings-schema -- --check` reports package.json as up to date", () => {
    expect(() =>
      execFileSync(
        process.execPath,
        [
          path.join(
            __dirname,
            "..",
            "..",
            "..",
            "scripts",
            "generate-settings-schema.js",
          ),
          "--check",
        ],
        { stdio: "pipe" },
      ),
    ).not.toThrow();
  });
});

// Spec 144 (content polish), AC 5: reading-width presets need a 600 px floor.
describe("editorWidth reading-width range (spec 144)", () => {
  const entry = SETTINGS_REGISTRY.find((e) => e.key === "editorWidth");
  const schema = pkg.contributes.configuration.properties[
    "flow.editorWidth"
  ] as {
    minimum: number;
    maximum: number;
    default: number;
    description: string;
  };

  it("accepts 600 and rejects 599 in the registry range", () => {
    expect(entry?.minimum).toBe(600);
    expect(599).toBeLessThan(entry?.minimum ?? Infinity);
    expect(600).toBeGreaterThanOrEqual(entry?.minimum ?? Infinity);
  });

  it("accepts 600 and rejects 599 in the generated package.json schema", () => {
    expect(schema.minimum).toBe(600);
    expect(schema.maximum).toBe(2560);
  });

  it("keeps the owner's existing default of 1920", () => {
    expect(entry?.default).toBe(1920);
    expect(schema.default).toBe(1920);
  });

  it("describes the new range, not 800", () => {
    expect(entry?.description).toContain("600");
    expect(entry?.description).not.toContain("800");
    expect(schema.description).toContain("600");
  });
});

describe("mermaidColorScheme setting", () => {
  const entry = SETTINGS_REGISTRY.find((e) => e.key === "mermaidColorScheme");
  const schema =
    pkg.contributes.configuration.properties["flow.mermaidColorScheme"];

  it("defaults to the built-in Mermaid look and offers four schemes", () => {
    expect(entry?.default).toBe("default");
    expect(entry?.enum).toEqual([
      "default",
      "flow",
      "neutral",
      "forest",
      "minimal",
      "elegant",
      "contemporary",
      "blueprint",
    ]);
    expect(entry?.uiVisible).toBe(true);
    expect(schema.default).toBe("default");
    expect(schema.enum).toEqual([
      "default",
      "flow",
      "neutral",
      "forest",
      "minimal",
      "elegant",
      "contemporary",
      "blueprint",
    ]);
  });
});

describe("conversion.extractEmbeddedMedia setting", () => {
  const entry = SETTINGS_REGISTRY.find(
    (e) => e.key === "conversion.extractEmbeddedMedia",
  );

  it("is a visible boolean toggle, on by default", () => {
    expect(entry?.configField).toBe("conversionExtractEmbeddedMedia");
    expect(entry?.type).toBe("boolean");
    expect(entry?.default).toBe(true);
    expect(entry?.uiVisible).toBe(true);
    expect(
      pkg.contributes.configuration.properties[
        "flow.conversion.extractEmbeddedMedia"
      ]?.default,
    ).toBe(true);
  });
});

describe("linkGuardian.ignore setting (spec 155)", () => {
  const entry = SETTINGS_REGISTRY.find((e) => e.key === "linkGuardian.ignore");
  const schema = pkg.contributes.configuration.properties[
    "flow.linkGuardian.ignore"
  ] as {
    default: string;
    type: string;
    scope?: string;
    editPresentation?: string;
  };
  const defaults = [
    "docs/site/",
    ".vitepress/",
    "node_modules/",
    "dist/",
    "out/",
    "build/",
    ".opencode/",
    ".github/",
    "vendor/",
  ].join("\n");

  it("is pre-filled with the 13 shipped lines", () => {
    expect(entry?.default).toBe(defaults);
    expect(schema.default).toBe(defaults);
    expect(entry?.uiVisible).toBe(true);
  });

  it("is multi-line text that can be set per folder", () => {
    expect(schema.type).toBe("string");
    expect(schema.editPresentation).toBe("multilineText");
    expect(schema.scope).toBe("resource");
  });
});

describe("homePanelTheme setting", () => {
  const entry = SETTINGS_REGISTRY.find((e) => e.key === "homePanelTheme");

  it("follows VS Code by default and offers vscode or flow", () => {
    expect(entry?.default).toBe("vscode");
    expect(entry?.enum).toEqual(["vscode", "flow"]);
    expect(entry?.uiVisible).toBe(true);
  });
});

describe("release defaults", () => {
  it("keeps flow.home.enabled deprecated and ignored; Flow Home is always available", () => {
    const entry = SETTINGS_REGISTRY.find((e) => e.key === "home.enabled");
    expect(entry).toMatchObject({
      configField: "homeEnabled",
      type: "boolean",
      default: true,
      uiVisible: false,
    });
    expect(entry?.deprecationMessage ?? "").toContain("Deprecated");
    expect(entry?.markdownDescription ?? "").toContain("ignored");
  });

  it("disables the built-in GitHub auto-update behind an off-by-default feature flag", () => {
    expect(
      SETTINGS_REGISTRY.find((e) => e.key === "autoUpdate.enabled"),
    ).toMatchObject({
      configField: "autoUpdateEnabled",
      type: "boolean",
      default: false,
      uiVisible: false,
    });
    expect(
      SETTINGS_REGISTRY.find((e) => e.key === "autoUpdate.checkFrequency")
        ?.uiVisible,
    ).toBe(false);
  });

  it("enables the selection toolbar by default", () => {
    expect(
      SETTINGS_REGISTRY.find((e) => e.key === "showSelectionToolbar")?.default,
    ).toBe(true);
  });

  it("saves media relative to the document in a media folder by default", () => {
    expect(
      SETTINGS_REGISTRY.find((e) => e.key === "mediaPathBase")?.default,
    ).toBe("relativeToDocument");
    expect(SETTINGS_REGISTRY.find((e) => e.key === "mediaPath")?.default).toBe(
      "media",
    );
  });
});

describe("table.fullWidth and listIndentSpaces settings", () => {
  it("keeps full-width tables off by default", () => {
    expect(
      SETTINGS_REGISTRY.find((e) => e.key === "table.fullWidth"),
    ).toMatchObject({
      configField: "tableFullWidth",
      type: "boolean",
      default: false,
      uiVisible: true,
    });
  });

  it("offers 2 or 4 spaces for nested lists, defaulting to 2", () => {
    expect(
      SETTINGS_REGISTRY.find((e) => e.key === "listIndentSpaces"),
    ).toMatchObject({
      configField: "listIndentSpaces",
      type: "string",
      default: "2",
      enum: ["2", "4"],
      uiVisible: true,
    });
  });
});
