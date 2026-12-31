/**
 * Tests for config/extensionConfig.ts.
 */

import { workspace } from "vscode";
import { getExtensionConfig } from "../../config/extensionConfig";
import { SETTINGS_REGISTRY } from "../../config/settingsRegistry";

describe("getExtensionConfig — indexer defaults", () => {
  afterEach(() => {
    (workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn((_key: string, def: unknown) => def),
    });
  });

  it("defaults indexerFullTextSearch to false (spec 172)", () => {
    expect(getExtensionConfig().indexerFullTextSearch).toBe(false);
  });

  it("defaults indexerSemanticEnabled to false (spec 165)", () => {
    expect(getExtensionConfig().indexerSemanticEnabled).toBe(false);
  });

  it("defaults Home sharing and the skills marketplace to disabled (spec 268)", () => {
    expect(getExtensionConfig().homeShareEnabled).toBe(false);
    expect(getExtensionConfig().skillsMarketplaceEnabled).toBe(false);
  });
});

// Spec 105 (webview-architecture-consolidation): getExtensionConfig() reads
// generically off SETTINGS_REGISTRY, so ExtensionConfig's fields and the
// registry's defaults must stay 1:1 — this test is what catches drift
// between the two now that there's no per-field hand-written cfg.get(...).
describe("getExtensionConfig — SETTINGS_REGISTRY parity", () => {
  it("returns every registry entry's default when config is unset, keyed by configField", () => {
    (workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn((_key: string, def: unknown) => def),
    });

    const config = getExtensionConfig() as unknown as Record<string, unknown>;

    for (const entry of SETTINGS_REGISTRY) {
      expect(config[entry.configField]).toEqual(entry.default);
    }
  });

  it("has no registry entry whose configField is missing from the returned config", () => {
    (workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn((_key: string, def: unknown) => def),
    });

    const config = getExtensionConfig() as unknown as Record<string, unknown>;
    const missing = SETTINGS_REGISTRY.map((e) => e.configField).filter(
      (field) => !(field in config),
    );
    expect(missing).toEqual([]);
  });
});

describe("getExtensionConfig — linkGuardianIgnore (spec 155)", () => {
  it("returns the 12 default lines when unset", () => {
    (workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn((_key: string, def: unknown) => def),
    });
    const lines = getExtensionConfig().linkGuardianIgnore.split("\n");
    expect(lines).toHaveLength(9);
    expect(lines[0]).toBe("docs/site/");
    expect(lines[8]).toBe("vendor/");
  });
});

describe("getExtensionConfig — resource-scoped settings", () => {
  afterEach(() => {
    (workspace.getConfiguration as jest.Mock).mockReset();
    (workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn((_key: string, def: unknown) => def),
    });
  });

  // VS Code logs a warning on every resource-scoped read without a scope;
  // `null` means "for any resource" and reads the same value silently.
  it("reads resource-scoped keys with a null scope, others without", () => {
    const unscoped = { get: jest.fn((_k: string, def: unknown) => def) };
    const anyResource = {
      get: jest.fn((key: string, def: unknown) =>
        key === "linkGuardian.ignore" ? "only/" : def,
      ),
    };
    (workspace.getConfiguration as jest.Mock).mockImplementation(
      (_section: string, scope?: unknown) =>
        scope === null ? anyResource : unscoped,
    );
    expect(getExtensionConfig().linkGuardianIgnore).toBe("only/");
    const resourceKeys = SETTINGS_REGISTRY.filter(
      (e) => e.scope === "resource",
    ).map((e) => e.key);
    for (const [key] of unscoped.get.mock.calls) {
      expect(resourceKeys).not.toContain(key);
    }
  });
});
