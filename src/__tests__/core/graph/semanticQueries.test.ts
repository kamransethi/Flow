import {
  fuseRrf,
  semanticSearch,
  topK,
  type GraphSnapshot,
} from "../../../core/graph";
import type { GraphDocument } from "../../../core/graph/types";
import type {
  SemanticChunkRow,
  SemanticIndex,
} from "../../../core/graph/semanticStore";

function doc(
  title: string,
  hash: string,
  extra: Partial<GraphDocument> = {},
): GraphDocument {
  return {
    title,
    hash,
    indexed: "2026-11-14T00:00:00.000Z",
    tags: [],
    properties: {},
    outgoing: [],
    incoming: [],
    ...extra,
  };
}

// Vectors are 3-d unit axes so scores are easy to reason about.
//  docs/cats.md      x-axis chunk (best vector hit for query x)
//  docs/dogs.md      mix x/y; "kennel" keyword only here
//  docs/birds.md     y-axis; linked from cats (outgoing)
//  docs/fish.md      not indexed (stale: missing)
//  docs/old.md       indexed with an old hash (stale)
//  docs/linker.md    links to cats (incoming of cats)
//  img/pic.png       not Markdown, never stale
const GRAPH: GraphSnapshot = {
  meta: {
    version: 8,
    generator: "Flow",
    workspace: "/ws",
    generated: "2026-11-14T00:00:00.000Z",
    documentCount: 7,
    linkCount: 2,
    brokenLinkCount: 0,
    tagCount: 0,
    orphanCount: 0,
  },
  documents: {
    "docs/cats.md": doc("Cats", "hc", {
      outgoing: [
        { to: "docs/birds.md", target: "birds", text: "birds", line: 3 },
        { to: null, target: "missing", text: "missing", line: 4 },
      ],
      incoming: [{ from: "docs/linker.md", text: "cats", line: 1 }],
    }),
    "docs/dogs.md": doc("Dogs", "hd"),
    "docs/birds.md": doc("Birds", "hb", {
      incoming: [{ from: "docs/cats.md", text: "birds", line: 3 }],
    }),
    "docs/fish.md": doc("Fish", "hf"),
    "docs/old.md": doc("Old", "new-hash"),
    "docs/linker.md": doc("Linker", "hl", {
      outgoing: [{ to: "docs/cats.md", target: "cats", text: "cats", line: 1 }],
    }),
    "img/pic.png": doc("pic", "hp"),
  },
  tagIndex: {},
  orphans: [],
  brokenLinks: [],
};

const BODIES: Record<string, string> = {
  "docs/cats.md": "# Cats\n\nFeline friends purr.\n\n## Care\n\nBrush weekly.",
  "docs/dogs.md": "# Dogs\n\nA kennel for canines.",
  "docs/birds.md": "# Birds\n\nThey fly.",
  "docs/fish.md": "# Fish\n\nThey swim.",
  "docs/old.md": "# Old\n\nOutdated.",
  "docs/linker.md": "# Linker\n\nSee cats.",
};

function row(
  p: string,
  hash: string,
  headerPath: string,
  start: number,
  end: number,
): SemanticChunkRow {
  return { path: p, headerPath, start, end, hash, kind: "markdown" };
}

const ROWS: SemanticChunkRow[] = [
  row("docs/cats.md", "hc", "Cats", 8, 28), // "Feline friends purr."
  row("docs/cats.md", "hc", "Cats > Care", 39, 52), // "Brush weekly."
  row("docs/dogs.md", "hd", "Dogs", 8, 29),
  row("docs/birds.md", "hb", "Birds", 9, 18),
  row("docs/old.md", "old-hash", "Old", 7, 16),
];
const s = Math.SQRT1_2;
const VECTORS = new Float32Array([
  1,
  0,
  0,
  0.6,
  0.8,
  0,
  s,
  s,
  0,
  0,
  1,
  0,
  0,
  0,
  1,
]);

const INDEX: SemanticIndex = {
  manifest: {
    schema: 1,
    model: "test",
    revision: "r",
    dimensions: 3,
    chunkerVersion: 1,
    generation: 1,
    files: 4,
    chunks: ROWS.length,
    indexedAt: "2026-11-14T00:00:00.000Z",
  },
  rows: ROWS,
  vectors: VECTORS,
};

const X = new Float32Array([1, 0, 0]);

describe("topK", () => {
  it("ranks rows by dot product", () => {
    const hits = topK(INDEX, X, 3);
    expect(hits.map((h) => [h.row.path, h.row.headerPath])).toEqual([
      ["docs/cats.md", "Cats"],
      ["docs/dogs.md", "Dogs"],
      ["docs/cats.md", "Cats > Care"],
    ]);
    expect(hits[0].score).toBeCloseTo(1);
    expect(topK(INDEX, X, 0)).toEqual([]);
  });
});

describe("fuseRrf", () => {
  it("sums 1/(k + rank) across lists", () => {
    const fused = fuseRrf([
      ["a", "b", "c"],
      ["b", "d"],
    ]);
    expect(fused[0]).toEqual({ key: "b", score: 1 / 62 + 1 / 61 });
    expect(fused.map((f) => f.key)).toEqual(["b", "a", "d", "c"]);
    expect(fuseRrf([["a"]], 0)).toEqual([{ key: "a", score: 1 }]);
    expect(fuseRrf([])).toEqual([]);
  });
});

describe("semanticSearch", () => {
  const base = { graph: GRAPH, bodies: BODIES, index: INDEX, queryVector: X };

  it("aggregates vector hits per file with the best chunk's header and snippet", () => {
    const { results } = semanticSearch({ ...base, query: "zzzz-no-keyword" });
    const cats = results.find((r) => r.path === "docs/cats.md");
    expect(results[0].path).toBe("docs/cats.md");
    expect(cats).toMatchObject({
      title: "Cats",
      headerPath: "Cats",
      snippet: "Feline friends purr.",
      sources: ["vector"],
    });
    expect(results.filter((r) => r.path === "docs/cats.md")).toHaveLength(1);
  });

  it("fuses keyword hits and marks both sources", () => {
    const { results } = semanticSearch({ ...base, query: "kennel" });
    const dogs = results.find((r) => r.path === "docs/dogs.md");
    expect(dogs?.sources).toEqual(["vector", "fts"]);
    expect(results[0].path).toBe("docs/dogs.md");
  });

  it("falls back to extractSnippet when the chunk offsets exceed the body", () => {
    const { results } = semanticSearch({
      ...base,
      bodies: { ...BODIES, "docs/cats.md": "short" },
      query: "zzzz",
    });
    expect(results.find((r) => r.path === "docs/cats.md")?.snippet).toBe(
      "short",
    );
  });

  it("respects the limit", () => {
    expect(
      semanticSearch({ ...base, query: "zzzz", limit: 2 }).results,
    ).toHaveLength(2);
  });

  it("expands 1-hop neighbours of the top results as graph hits ranked after", () => {
    const { results } = semanticSearch({
      ...base,
      query: "zzzz",
      limit: 1,
      expand: true,
    });
    expect(results.map((r) => r.path)).toEqual([
      "docs/cats.md",
      "docs/birds.md",
      "docs/linker.md",
    ]);
    expect(results[1].sources).toEqual(["graph"]);
    expect(results[1].score).toBeLessThan(results[0].score);
    expect(results[2].score).toBeLessThan(results[1].score);
  });

  it("does not expand by default", () => {
    const { results } = semanticSearch({ ...base, query: "zzzz", limit: 1 });
    expect(results).toHaveLength(1);
  });

  it("counts stale Markdown files: changed hash or missing from the index", () => {
    expect(semanticSearch({ ...base, query: "x" }).staleFiles).toBe(3); // fish, old, linker
  });
});
