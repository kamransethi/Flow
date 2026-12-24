/**
 * Spec 172 B2: every surface that needs full-text search says so when it is
 * off (documents in the graph, no stored bodies).
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { findDocs, semanticSearch } from "../../../core/graph";
import { diskBodyReader } from "../../../core/graph/load";
import type { GraphSnapshot } from "../../../core/graph/types";
import type {
  SemanticChunkRow,
  SemanticIndex,
} from "../../../core/graph/semanticStore";
import {
  FULL_TEXT_SEARCH_OFF_MESSAGE,
  FULL_TEXT_SEARCH_TOOL_NOTE,
  isFullTextOff,
} from "../../../shared/fullTextSearch";
import { TOOL_CATALOG } from "../../../shared/toolCatalog";

const root = path.resolve(__dirname, "../../../..");
const read = (rel: string): string =>
  fs.readFileSync(path.join(root, rel), "utf-8");

const GRAPH = {
  meta: {},
  documents: {
    "a.md": {
      title: "Alpha",
      hash: "ha",
      indexed: "",
      tags: [],
      properties: {},
      outgoing: [],
      incoming: [],
    },
  },
  tagIndex: {},
  orphans: [],
  brokenLinks: [],
} as unknown as GraphSnapshot;

const ROW: SemanticChunkRow = {
  path: "a.md",
  headerPath: "Alpha",
  start: 9,
  end: 21,
  hash: "ha",
  kind: "markdown",
};
const INDEX: SemanticIndex = {
  manifest: {
    schema: 1,
    model: "t",
    revision: "r",
    dimensions: 1,
    chunkerVersion: 1,
    generation: 1,
    files: 1,
    chunks: 1,
    indexedAt: "",
  },
  rows: [ROW],
  vectors: new Float32Array([1]),
};

describe("shared wording", () => {
  it("is the spec wording", () => {
    expect(FULL_TEXT_SEARCH_OFF_MESSAGE).toBe(
      "Full-text search is off. Turn on Settings → Index → Full-text search to search inside files.",
    );
  });

  it("is off only with documents and no bodies", () => {
    expect(isFullTextOff(3, 0)).toBe(true);
    expect(isFullTextOff(3, 1)).toBe(false);
    expect(isFullTextOff(0, 0)).toBe(false);
  });
});

describe("findDocs (flow_search_docs) with full-text search off", () => {
  it("returns the note and no results", () => {
    expect(findDocs(GRAPH, {}, { query: "alpha" })).toEqual({
      query: "alpha",
      total: 0,
      results: [],
      note: FULL_TEXT_SEARCH_OFF_MESSAGE,
    });
  });

  it("has no note when bodies are present", () => {
    const r = findDocs(
      GRAPH,
      { "a.md": "# Alpha\n\nhello" },
      { query: "hello" },
    );
    expect(r).not.toHaveProperty("note");
  });
});

describe("semanticSearch with full-text search off", () => {
  it("returns vector hits only, snippets from disk, and the note", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ft-off-"));
    try {
      fs.writeFileSync(path.join(dir, "a.md"), "# Alpha\n\nhello world.\n");
      const out = semanticSearch({
        graph: GRAPH,
        bodies: {},
        index: INDEX,
        queryVector: new Float32Array([1]),
        query: "hello",
        readBody: diskBodyReader(dir),
      });
      expect(out.note).toBe(FULL_TEXT_SEARCH_OFF_MESSAGE);
      expect(out.results).toHaveLength(1);
      expect(out.results[0].sources).toEqual(["vector"]);
      expect(out.results[0].snippet).toBe("hello world.");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("diskBodyReader returns undefined for a missing file", () => {
    expect(diskBodyReader(os.tmpdir())("nope-172.md")).toBeUndefined();
  });
});

describe("tool descriptions and the search command mention the setting", () => {
  it("the Search across files command shows the message with Open Settings", () => {
    const src = read("src/features/flow/commands.ts");
    expect(src).toContain("indexerFullTextSearch");
    expect(src).toContain("FULL_TEXT_SEARCH_OFF_MESSAGE");
    expect(src).toContain('"Open Settings"');
    expect(src).toContain('page: "indexer"');
    expect(src).toContain("FULL_TEXT_SEARCH_SETTING_ANCHOR");
  });

  it("LM flow_search_docs descriptions name Full-text search", () => {
    expect(FULL_TEXT_SEARCH_TOOL_NOTE).toContain("Full-text search");
    for (const name of ["flow_search_docs", "flow_semantic_search"]) {
      const catalogTool = TOOL_CATALOG.find((t) => t.name === name);
      expect(catalogTool?.modelDescription).toContain("Full-text search");
    }
    const pkg = JSON.parse(read("package.json")) as {
      contributes: {
        languageModelTools: Array<{ name: string; modelDescription: string }>;
      };
    };
    for (const name of ["flow_search_docs", "flow_semantic_search"]) {
      const tool = pkg.contributes.languageModelTools.find(
        (t) => t.name === name,
      );
      expect(tool?.modelDescription).toContain("Full-text search");
    }
  });
});
