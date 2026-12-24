/** @jest-environment node */
import { GraphSearchIndex } from "../../../core/graph/searchIndex";

function index(docs: Array<[string, string, string]>): GraphSearchIndex {
  const i = new GraphSearchIndex();
  for (const [p, title, body] of docs) i.load(p, title, body);
  i.rebuild();
  return i;
}

describe("GraphSearchIndex.search — ranked, with a substring fallback", () => {
  const idx = index([
    ["a.md", "Deployment guide", "How we ship the service to production."],
    ["b.md", "Notes", "Remember the deployment checklist before Friday."],
    ["c.md", "OAuth flow", "Tokens are refreshed by the oauth middleware."],
  ]);

  it("ranks a title match above a body-only match", () => {
    expect(idx.search("deployment", 10).map((r) => r.path)).toEqual([
      "a.md",
      "b.md",
    ]);
  });

  it("matches word prefixes", () => {
    expect(idx.search("deploy", 10).map((r) => r.path)).toContain("a.md");
  });

  it("falls back to substring matching when the ranked search finds nothing", () => {
    // FlexSearch matches word prefixes only: "auth" is inside "oauth".
    expect(idx.search("auth", 10).map((r) => r.path)).toEqual(["c.md"]);
  });

  it("finds terms split across title and body via the fallback", () => {
    // FlexSearch needs every term in the same field, so this returned nothing.
    expect(idx.search("oauth refreshed", 10).map((r) => r.path)).toEqual([
      "c.md",
    ]);
  });

  it("returns a snippet around the match and respects the limit", () => {
    const [hit] = idx.search("checklist", 1);
    expect(hit.title).toBe("Notes");
    expect(hit.snippet).toContain("checklist");
    expect(idx.search("the", 1)).toHaveLength(1);
  });

  it("returns nothing for an empty query", () => {
    expect(idx.search("   ", 10)).toEqual([]);
  });
});

describe("GraphSearchIndex.rebuildAsync — batched, non-blocking (spec 172)", () => {
  it("yields to the event loop between batches and searches [] while indexing", async () => {
    const i = new GraphSearchIndex();
    for (let n = 0; n < 120; n++) i.load(`d${n}.md`, `Doc ${n}`, `walrus ${n}`);
    let ticks = 0;
    const build = i.rebuildAsync(50);
    expect(i.isIndexing()).toBe(true);
    expect(i.search("walrus", 10)).toEqual([]);
    setImmediate(() => {
      ticks++;
      expect(i.isIndexing()).toBe(true);
      expect(i.search("walrus", 10)).toEqual([]);
    });
    await build;
    expect(ticks).toBeGreaterThan(0);
    expect(i.isIndexing()).toBe(false);
    expect(i.search("walrus", 200)).toHaveLength(120);
  });

  it("a clear() during the build stops it", async () => {
    const i = new GraphSearchIndex();
    for (let n = 0; n < 120; n++) i.load(`d${n}.md`, `Doc ${n}`, "x");
    const build = i.rebuildAsync(50);
    i.clear();
    await build;
    expect(i.isIndexing()).toBe(false);
    expect(i.search("x", 10)).toEqual([]);
  });
});
