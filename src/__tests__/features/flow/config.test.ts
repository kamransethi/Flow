/**
 * Tests for flow/config.ts utility functions.
 */

import {
  normalizeGraphFileTypes,
  buildGraphGlobPatterns,
  createGraphWatcherPatterns,
  isGraphPathExcluded,
  getGraphIndexExcludeGlob,
  DEFAULT_GRAPH_INDEX_EXCLUDE_GLOB,
  getConfiguredGraphFileTypes,
} from "../../../features/flow/config";
import { workspace } from "vscode";

describe("normalizeGraphFileTypes", () => {
  it("splits on commas and trims whitespace", () => {
    expect(normalizeGraphFileTypes(".md, .txt")).toEqual([".md", ".txt"]);
  });

  it("normalizes *.ext to .ext", () => {
    expect(normalizeGraphFileTypes("*.md")).toEqual([".md"]);
  });

  it("adds leading dot when missing", () => {
    expect(normalizeGraphFileTypes("md")).toEqual([".md"]);
  });

  it("lowercases extensions", () => {
    expect(normalizeGraphFileTypes(".MD, .TXT")).toEqual([".md", ".txt"]);
  });

  it("deduplicates extensions", () => {
    expect(normalizeGraphFileTypes(".md, .md, *.md")).toEqual([".md"]);
  });

  it("filters empty parts", () => {
    expect(normalizeGraphFileTypes(".md,,,.txt")).toEqual([".md", ".txt"]);
  });

  it("returns empty array for empty string", () => {
    expect(normalizeGraphFileTypes("")).toEqual([]);
  });

  it("handles mixed formats", () => {
    expect(normalizeGraphFileTypes("*.md, csv, .txt")).toEqual([
      ".md",
      ".csv",
      ".txt",
    ]);
  });
});

describe("buildGraphGlobPatterns", () => {
  it("converts extensions to glob patterns", () => {
    expect(buildGraphGlobPatterns([".md", ".txt"])).toEqual([
      "**/*.md",
      "**/*.txt",
    ]);
  });

  it("returns empty array for empty input", () => {
    expect(buildGraphGlobPatterns([])).toEqual([]);
  });
});

describe("createGraphWatcherPatterns", () => {
  it("delegates to buildGraphGlobPatterns when file types are provided", () => {
    expect(createGraphWatcherPatterns([".md"])).toEqual(["**/*.md"]);
  });

  it("returns default **/*.md when file types are empty", () => {
    expect(createGraphWatcherPatterns([])).toEqual(["**/*.md"]);
  });
});

describe("DEFAULT_GRAPH_INDEX_EXCLUDE_GLOB", () => {
  it("is a non-empty string", () => {
    expect(typeof DEFAULT_GRAPH_INDEX_EXCLUDE_GLOB).toBe("string");
    expect(DEFAULT_GRAPH_INDEX_EXCLUDE_GLOB.length).toBeGreaterThan(0);
  });
});

describe("isGraphPathExcluded", () => {
  it("excludes node_modules paths", () => {
    expect(isGraphPathExcluded("node_modules/foo/bar.md")).toBe(true);
  });

  it("excludes hidden folder paths when skipHiddenFolders is true (default)", () => {
    (workspace.getConfiguration as jest.Mock).mockReturnValueOnce({
      get: jest.fn((_key: string, def: unknown) =>
        _key === "indexer.skipHiddenFolders" ? true : def,
      ),
    });
    expect(isGraphPathExcluded(".git/config")).toBe(true);
  });

  it("does not exclude hidden paths when skipHiddenFolders is false", () => {
    (workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn((_key: string, def: unknown) =>
        _key === "indexer.skipHiddenFolders" ? false : def,
      ),
    });
    expect(isGraphPathExcluded(".hidden/note.md")).toBe(false);
    // Restore default mock
    (workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn((_key: string, def: unknown) => def),
    });
  });

  it("does not exclude regular paths", () => {
    expect(isGraphPathExcluded("docs/readme.md")).toBe(false);
  });

  it("excludes .flow even when hidden folders are indexed", () => {
    (workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn((_key: string, def: unknown) =>
        _key === "indexer.skipHiddenFolders" ? false : def,
      ),
    });
    expect(isGraphPathExcluded(".flow/storage/flow/graph.json")).toBe(true);
    expect(isGraphPathExcluded("sub/.flow/x.md")).toBe(true);
    expect(isGraphPathExcluded(".hidden/note.md")).toBe(false);
    (workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn((_key: string, def: unknown) => def),
    });
  });
});

describe("getGraphIndexExcludeGlob", () => {
  it("returns a glob string", () => {
    const glob = getGraphIndexExcludeGlob();
    expect(typeof glob).toBe("string");
    expect(glob.length).toBeGreaterThan(0);
  });

  it("lists the workspace folder in the default glob", () => {
    expect(DEFAULT_GRAPH_INDEX_EXCLUDE_GLOB).toContain(".flow");
  });

  it("includes node_modules in the glob", () => {
    const glob = getGraphIndexExcludeGlob();
    expect(glob).toContain("node_modules");
  });
});

describe("getConfiguredGraphFileTypes", () => {
  it("returns an array of file extensions", () => {
    const types = getConfiguredGraphFileTypes();
    expect(Array.isArray(types)).toBe(true);
    expect(types.length).toBeGreaterThan(0);
  });

  it("always returns at least ['.md']", () => {
    (workspace.getConfiguration as jest.Mock).mockReturnValueOnce({
      get: jest.fn(() => ""),
    });
    const types = getConfiguredGraphFileTypes();
    expect(types).toEqual([".md"]);
  });
});
