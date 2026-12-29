/** @jest-environment node */
/**
 * ADR 0023: the headless engine's pure defaults mirror SETTINGS_REGISTRY so
 * the CLI and editor agree when no workspace setting overrides them.
 */
import { describe, expect, it } from "@jest/globals";
import { SETTINGS_REGISTRY } from "../../../config/settingsRegistry";
import {
  DEFAULT_INDEXED_FILE_TYPES,
  DEFAULT_LINK_GUARDIAN_IGNORE,
  DEFAULT_SKIP_HIDDEN_FOLDERS,
  isVaultPathExcluded,
  resolveIndexedFileTypes,
} from "../../../core/graph/vaultConfig";

function settingDefault(key: string): unknown {
  const entry = SETTINGS_REGISTRY.find((s) => s.key === key);
  if (!entry) throw new Error(`missing setting ${key}`);
  return entry.default;
}

describe("vaultConfig defaults", () => {
  it("match the settings registry", () => {
    expect(DEFAULT_INDEXED_FILE_TYPES).toBe(
      settingDefault("indexer.indexedFileTypes"),
    );
    expect(DEFAULT_LINK_GUARDIAN_IGNORE).toBe(
      settingDefault("linkGuardian.ignore"),
    );
    expect(DEFAULT_SKIP_HIDDEN_FOLDERS).toBe(
      settingDefault("indexer.skipHiddenFolders"),
    );
  });

  it("parses file type lists and falls back to markdown", () => {
    expect(resolveIndexedFileTypes(" .MD, csv,*.txt ")).toEqual([
      ".md",
      ".csv",
      ".txt",
    ]);
    expect(resolveIndexedFileTypes("")).toEqual([".md"]);
  });

  it("indexes .markdown and .htm notes by default", () => {
    expect(resolveIndexedFileTypes(undefined)).toEqual(
      expect.arrayContaining([".md", ".markdown", ".htm"]),
    );
  });

  it("excludes hidden folders only while the setting is on", () => {
    expect(isVaultPathExcluded(".git/config", true)).toBe(true);
    expect(isVaultPathExcluded(".git/config", false)).toBe(false);
    expect(isVaultPathExcluded("node_modules/x.md", false)).toBe(true);
    expect(isVaultPathExcluded(".flow/notes.md", false)).toBe(true);
    expect(isVaultPathExcluded("notes/a.md", true)).toBe(false);
  });

  it("excludes build-output folders from indexing on every surface", () => {
    for (const path of [
      "dist/notes.md",
      "packages/app/dist/guide.md",
      "out/index.md",
      "build/docs.md",
    ]) {
      expect(isVaultPathExcluded(path, false)).toBe(true);
    }
    expect(isVaultPathExcluded("distribution/notes.md", false)).toBe(false);
  });
});
