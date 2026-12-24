/**
 * Knowledge-graph query core — query test suite (shared by the MCP server
 * and the Language Model tools)
 *
 * Tests all tools using an in-memory GraphSnapshot fixture.
 * No filesystem, no environment variables, no VS Code API, no SQLite.
 *
 * Run: npx jest src/__tests__/core/graph/queries.test.ts
 */

import { describe, it, expect } from "@jest/globals";

import {
  findDocs,
  findIssues,
  getBlastRadius,
  getDoc,
  getNeighbourhood,
  getVaultStats,
  listDocs,
  getDocLinks,
  resolveDoc,
  normalizeDocParam,
  isAbsoluteOsPath,
  type GraphSnapshot,
} from "../../../core/graph";

// ── Fixture ───────────────────────────────────────────────────────────────────
//
// Docs:
//  docs/alpha.md   "Alpha Doc"   tags: api, authentication  props: type=project status=active
//  docs/beta.md    "Beta Doc"    tags: api                  props: type=project status=draft
//  docs/gamma.md   "Gamma Doc"   tags: api                  props: type=reference
//  docs/delta.md   "Delta Doc"   tags: orphan-test          (tagged → NOT a true orphan)
//  docs/orphan.md  "Orphan Doc"  no tags, no links          (TRUE orphan)
//
// Links:
//  alpha → beta         (resolved)
//  alpha → gamma        (resolved)
//  alpha → nonexistent  (BROKEN)
//  beta  → gamma        (resolved)

const FIXTURE_GRAPH: GraphSnapshot = {
  meta: {
    version: 3,
    generator: "Flow",
    workspace: "/test/workspace",
    generated: new Date().toISOString(),
    documentCount: 5,
    linkCount: 4,
    brokenLinkCount: 1,
    tagCount: 3,
    orphanCount: 1,
  },
  documents: {
    "docs/alpha.md": {
      title: "Alpha Doc",
      hash: "h1",
      indexed: new Date().toISOString(),
      tags: ["api", "authentication"],
      properties: { type: "project", status: "active" },
      outgoing: [
        { to: "docs/beta.md", target: "beta", text: "see beta", line: 10 },
        { to: "docs/gamma.md", target: "gamma", text: "see gamma", line: 20 },
        { to: null, target: "nonexistent", text: "see nonexistent", line: 30 },
      ],
      incoming: [],
    },
    "docs/beta.md": {
      title: "Beta Doc",
      hash: "h2",
      indexed: new Date().toISOString(),
      tags: ["api"],
      properties: { type: "project", status: "draft" },
      outgoing: [
        { to: "docs/gamma.md", target: "gamma", text: "ref gamma", line: 5 },
      ],
      incoming: [{ from: "docs/alpha.md", text: "see beta", line: 10 }],
    },
    "docs/gamma.md": {
      title: "Gamma Doc",
      hash: "h3",
      indexed: new Date().toISOString(),
      tags: ["api"],
      properties: { type: "reference" },
      outgoing: [],
      incoming: [
        { from: "docs/alpha.md", text: "see gamma", line: 20 },
        { from: "docs/beta.md", text: "ref gamma", line: 5 },
      ],
    },
    "docs/delta.md": {
      title: "Delta Doc",
      hash: "h4",
      indexed: new Date().toISOString(),
      tags: ["orphan-test"],
      properties: {},
      outgoing: [],
      incoming: [],
    },
    "docs/orphan.md": {
      title: "Orphan Doc",
      hash: "h5",
      indexed: new Date().toISOString(),
      tags: [],
      properties: {},
      outgoing: [],
      incoming: [],
    },
  },
  tagIndex: {
    api: ["docs/alpha.md", "docs/beta.md", "docs/gamma.md"],
    authentication: ["docs/alpha.md"],
    "orphan-test": ["docs/delta.md"],
  },
  orphans: ["docs/orphan.md"],
  brokenLinks: [
    {
      from: "docs/alpha.md",
      target: "nonexistent",
      line: 30,
      text: "see nonexistent",
    },
  ],
};

const FIXTURE_BODIES: Record<string, string> = {
  "docs/alpha.md": "authentication oauth login security credentials",
  "docs/beta.md": "api endpoints rest authentication",
  "docs/gamma.md": "reference guide api documentation",
  "docs/delta.md": "configuration settings options",
  "docs/orphan.md": "isolated standalone notes",
};

function asAny(x: unknown): any {
  return x;
}

// ── flow_search_docs ─────────────────────────────────────────────────────

describe("flow_search_docs", () => {
  it("returns results for a matching term", () => {
    const r = asAny(
      findDocs(FIXTURE_GRAPH, FIXTURE_BODIES, { query: "authentication" }),
    );
    expect(r.total).toBeGreaterThanOrEqual(1);
    expect(
      r.results.some(
        (d: Record<string, string>) =>
          d.path === "docs/alpha.md" || d.path === "docs/beta.md",
      ),
    ).toBe(true);
  });

  it("respects limit", () => {
    const r = asAny(
      findDocs(FIXTURE_GRAPH, FIXTURE_BODIES, { query: "api", limit: 1 }),
    );
    expect(r.results.length).toBeLessThanOrEqual(1);
  });

  it("returns empty result set for no match", () => {
    const r = asAny(
      findDocs(FIXTURE_GRAPH, FIXTURE_BODIES, {
        query: "xyzzy_nomatch_ever_12345",
      }),
    );
    expect(r.total).toBe(0);
    expect(r.results).toHaveLength(0);
  });

  it("returns empty results for empty query", () => {
    const r = asAny(findDocs(FIXTURE_GRAPH, FIXTURE_BODIES, { query: "" }));
    expect(r.total).toBe(0);
  });
});

// ── flow_list_docs (spec 166: takes in get_docs_by_tag / get_docs_by_property) ──

describe("flow_list_docs", () => {
  it("lists all docs; total counts every match before paging", () => {
    const r = asAny(listDocs(FIXTURE_GRAPH, { limit: 2 }));
    expect(r.total).toBe(5);
    expect(r.results.length).toBe(2);
  });

  it("paginates correctly", () => {
    const r = asAny(listDocs(FIXTURE_GRAPH, { limit: 2, offset: 0 }));
    const r2 = asAny(listDocs(FIXTURE_GRAPH, { limit: 2, offset: 2 }));
    expect(r2.results.length).toBe(2);
    expect(r.results[0].path).not.toBe(r2.results[0].path);
  });

  it("filters by tag, with or without #", () => {
    for (const tag of ["api", "#api"]) {
      const r = asAny(listDocs(FIXTURE_GRAPH, { tag }));
      expect(r.total).toBe(3);
      expect(r.results.map((d: Record<string, string>) => d.path)).toEqual([
        "docs/alpha.md",
        "docs/beta.md",
        "docs/gamma.md",
      ]);
    }
  });

  it("returns zero results for a tag nobody uses", () => {
    expect(asAny(listDocs(FIXTURE_GRAPH, { tag: "no-such-tag" })).total).toBe(
      0,
    );
  });

  it("filters by property key, returning each value", () => {
    const r = asAny(listDocs(FIXTURE_GRAPH, { property: "type" }));
    expect(r.total).toBe(3);
    expect(r.results[0]).toEqual({
      path: "docs/alpha.md",
      title: "Alpha Doc",
      value: "project",
    });
  });

  it("filters by property key and value (substring, case-insensitive)", () => {
    const r = asAny(
      listDocs(FIXTURE_GRAPH, { property: "status", value: "ACT" }),
    );
    expect(r.total).toBe(1);
    expect(r.results[0].path).toBe("docs/alpha.md");
  });

  it("combines tag and property as AND, and echoes the filter", () => {
    const r = asAny(
      listDocs(FIXTURE_GRAPH, {
        tag: "api",
        property: "type",
        value: "reference",
      }),
    );
    expect(r.results.map((d: Record<string, string>) => d.path)).toEqual([
      "docs/gamma.md",
    ]);
    expect(r.filter).toEqual({
      tag: "api",
      property: "type",
      value: "reference",
    });
  });
});

// ── flow_get_vault_overview (spec 166: takes in list_tags / list_properties) ──

describe("flow_get_vault_overview", () => {
  it("returns the counts", () => {
    const r = asAny(getVaultStats(FIXTURE_GRAPH, {}));
    expect(r).toMatchObject({
      documents: 5,
      links: 4,
      brokenLinks: 1,
      orphanDocuments: 1,
      tags: 3,
    });
    expect(r.tagList).toBeUndefined();
    expect(r.propertyList).toBeUndefined();
  });

  it("adds the tag list, sorted by count", () => {
    const r = asAny(getVaultStats(FIXTURE_GRAPH, { include: ["tags"] }));
    expect(r.tagList[0]).toEqual({ tag: "api", count: 3 });
    expect(r.propertyList).toBeUndefined();
  });

  it("adds the property list with counts", () => {
    const r = asAny(getVaultStats(FIXTURE_GRAPH, { include: ["properties"] }));
    const typeEntry = r.propertyList.find(
      (p: Record<string, unknown>) => p.key === "type",
    );
    expect(typeEntry.count).toBe(3);
  });
});

// ── flow_get_doc (spec 166: get_doc_info + get_doc_links) ─────────────────

describe("flow_get_doc", () => {
  it("returns metadata, outgoing links and backlinks in one result", () => {
    const r = asAny(getDoc(FIXTURE_GRAPH, { doc: "docs/alpha.md" }));
    expect(r.found).toBe(true);
    expect(r.document).toEqual({ path: "docs/alpha.md", title: "Alpha Doc" });
    expect(r.tags.length).toBe(2);
    expect(r.properties.length).toBe(2);
    expect(r.counts).toEqual({ outgoingLinks: 3, backlinks: 0 });
    expect(r.outgoing.length).toBe(3);
    expect(r.backlinks).toEqual([]);
  });

  it("marks an unresolved link resolved=false", () => {
    const r = asAny(getDoc(FIXTURE_GRAPH, { doc: "docs/alpha.md" }));
    const broken = r.outgoing.find((l: Record<string, unknown>) => !l.resolved);
    expect(broken.target_title).toBe("nonexistent");
  });

  it("lists backlinks", () => {
    const r = asAny(getDoc(FIXTURE_GRAPH, { doc: "docs/gamma.md" }));
    expect(r.backlinks.length).toBe(2);
  });

  it("finds a doc by title (case-insensitive)", () => {
    const r = asAny(getDoc(FIXTURE_GRAPH, { doc: "alpha doc" }));
    expect(r.document.path).toBe("docs/alpha.md");
  });

  it("returns found=false for an unknown doc", () => {
    expect(asAny(getDoc(FIXTURE_GRAPH, { doc: "no/such.md" })).found).toBe(
      false,
    );
  });
});

// ── flow_find_issues (spec 166: find_broken_links + find_isolated_docs) ───

describe("flow_find_issues", () => {
  it("kind broken_links returns the broken link from alpha", async () => {
    const r = asAny(await findIssues(FIXTURE_GRAPH, { kind: "broken_links" }));
    expect(r.kind).toBe("broken_links");
    expect(r.total).toBe(1);
    expect(r.results[0].target_title).toBe("nonexistent");
    expect(r.results[0].source_path).toBe("docs/alpha.md");
  });

  it("returns each broken link's reason and type", async () => {
    const graph: GraphSnapshot = {
      ...FIXTURE_GRAPH,
      brokenLinks: [
        {
          from: "docs/alpha.md",
          target: "img/gone.png",
          line: 3,
          text: "![](img/gone.png)",
          reason: "missing-file",
          linkType: "markdown",
        },
      ],
    };
    const r = asAny(await findIssues(graph, { kind: "broken_links" }));
    expect(r.results[0]).toMatchObject({
      reason: "missing-file",
      link_type: "markdown",
    });
    expect(r.note).toBeUndefined();
  });

  it("warns that a graph without reasons predates the fix", async () => {
    const r = asAny(await findIssues(FIXTURE_GRAPH, { kind: "broken_links" }));
    expect(r.results[0].reason).toBeNull();
    expect(r.note).toMatch(/re-index/);
  });

  it("kind isolated_docs returns the orphan", async () => {
    const r = asAny(await findIssues(FIXTURE_GRAPH, { kind: "isolated_docs" }));
    expect(r.kind).toBe("isolated_docs");
    expect(r.total).toBe(1);
    expect(r.results[0].path).toBe("docs/orphan.md");
  });

  it("rejects an unknown kind, naming the valid ones", async () => {
    await expect(findIssues(FIXTURE_GRAPH, { kind: "typos" })).rejects.toThrow(
      /broken_links.*isolated_docs.*diagrams/,
    );
  });
});

// ── flow_get_neighbourhood / flow_get_blast_radius (replace get_connected_docs) ──

describe("flow_get_neighbourhood", () => {
  it("returns neighbours of alpha", () => {
    const r = asAny(getNeighbourhood(FIXTURE_GRAPH, { doc: "docs/alpha.md" }));
    expect(r.found).toBe(true);
    const paths = r.results.map((d: Record<string, string>) => d.path);
    expect(paths).toContain("docs/beta.md");
    expect(paths).toContain("docs/gamma.md");
  });

  it("returns found=false for unknown doc", () => {
    expect(
      asAny(getNeighbourhood(FIXTURE_GRAPH, { doc: "no/such.md" })).found,
    ).toBe(false);
  });
});

describe("flow_get_blast_radius", () => {
  it("gamma has alpha and beta as inbound references", () => {
    const r = asAny(
      getBlastRadius(FIXTURE_GRAPH, { doc: "docs/gamma.md", depth: 2 }),
    );
    const paths = r.results.map((d: Record<string, string>) => d.path);
    expect(paths).toContain("docs/alpha.md");
    expect(paths).toContain("docs/beta.md");
  });

  it("orphan has no inbound references", () => {
    const r = asAny(getBlastRadius(FIXTURE_GRAPH, { doc: "docs/orphan.md" }));
    expect(r.found).toBe(true);
    expect(r.total).toBe(0);
  });
});

// ── Absolute-path regression (Issues 1 & 2) ──────────────────────────────────
//
// Before the fix, passing an absolute OS path without workspace would fall
// through to basename-stem matching and return ambiguous results for every
// file in the vault sharing that filename (e.g. 60+ spec.md files).
// After the fix: found=false + a clear message explaining why.

describe("absolute OS path handling", () => {
  const ABS_PATH = "/Users/me/my-notes/docs/alpha.md";
  const WORKSPACE = "/Users/me/my-notes";

  it("isAbsoluteOsPath detects Unix absolute paths", () => {
    expect(isAbsoluteOsPath("/Users/me/vault/doc.md")).toBe(true);
    expect(isAbsoluteOsPath("folder/doc.md")).toBe(false);
    expect(isAbsoluteOsPath("doc.md")).toBe(false);
  });

  it("isAbsoluteOsPath detects Windows absolute paths", () => {
    expect(isAbsoluteOsPath("C:/Users/me/vault/doc.md")).toBe(true);
    expect(isAbsoluteOsPath("C:\\Users\\me\\vault\\doc.md")).toBe(true);
  });

  it("normalizeDocParam strips workspace prefix from absolute path", () => {
    expect(normalizeDocParam(ABS_PATH, WORKSPACE)).toBe("docs/alpha.md");
  });

  it("normalizeDocParam leaves relative path unchanged", () => {
    expect(normalizeDocParam("docs/alpha.md", WORKSPACE)).toBe("docs/alpha.md");
  });

  it("resolveDoc returns not_found (with message) for absolute path without workspace", () => {
    const r = resolveDoc(FIXTURE_GRAPH, ABS_PATH);
    expect(r.status).toBe("not_found");
    expect((r as { status: string; message?: string }).message).toMatch(
      /vault-relative/i,
    );
  });

  it("resolveDoc resolves correctly when absolute path is pre-normalized via normalizeDocParam", () => {
    const relative = normalizeDocParam(ABS_PATH, WORKSPACE);
    const r = resolveDoc(FIXTURE_GRAPH, relative);
    expect(r.status).toBe("found");
    expect((r as { status: string; path: string }).path).toBe("docs/alpha.md");
  });

  it("getDocLinks returns found=false with message for absolute path without workspace", () => {
    const r = asAny(getDocLinks(FIXTURE_GRAPH, { doc: ABS_PATH }));
    expect(r.found).toBe(false);
    expect(r.message).toMatch(/vault-relative/i);
    expect(r.outgoing).toEqual([]);
  });

  it("getDoc returns found=false with message for absolute path without workspace", () => {
    const r = asAny(getDoc(FIXTURE_GRAPH, { doc: ABS_PATH }));
    expect(r.found).toBe(false);
    expect(r.message).toMatch(/vault-relative/i);
  });

  it("getBlastRadius returns found=false (not ambiguous list) for absolute path without workspace", () => {
    const r = asAny(getBlastRadius(FIXTURE_GRAPH, { doc: ABS_PATH }));
    expect(r.found).toBe(false);
    expect(r.ambiguous).toBeUndefined();
    expect(r.message).toMatch(/vault-relative/i);
  });
});

// ── Tags: case-insensitive, counted in documents, with their source ─────────

function taggedGraph(): GraphSnapshot {
  const doc = (
    tags: string[],
    tagSources?: Record<string, "inline" | "frontmatter">,
  ) => ({
    title: "",
    hash: "",
    indexed: "",
    tags,
    ...(tagSources ? { tagSources } : {}),
    properties: {},
    outgoing: [],
    incoming: [],
  });
  return {
    ...FIXTURE_GRAPH,
    documents: {
      "a.md": doc(["API"], { API: "frontmatter" }),
      "b.md": doc(["api"]),
      "c.md": doc(["api"]),
    },
    // An older graph.json keeps one key per spelling.
    tagIndex: { API: ["a.md"], api: ["b.md", "c.md"] },
  };
}

describe("tags", () => {
  it("finds every doc for a tag regardless of case", () => {
    // Regression: lookup was exact-case, so a tag filter for `api`
    // missed docs tagged #API.
    const r = asAny(listDocs(taggedGraph(), { tag: "Api" }));
    expect(r.results.map((x: { path: string }) => x.path).sort()).toEqual([
      "a.md",
      "b.md",
      "c.md",
    ]);
  });

  it("lists one entry per tag, shown in its most common spelling, counting documents", () => {
    expect(
      asAny(getVaultStats(taggedGraph(), { include: ["tags"] })).tagList,
    ).toEqual([{ tag: "api", count: 3 }]);
  });

  it("filters listDocs by tag regardless of case", () => {
    const r = asAny(listDocs(taggedGraph(), { tag: "API" }));
    expect(r.total).toBe(3);
  });

  it("reports each tag's real source, and null when an old graph lacks it", () => {
    // Regression: every tag was reported as source "inline".
    const a = asAny(getDoc(taggedGraph(), { doc: "a.md" }));
    expect(a.tags).toEqual([{ tag: "API", source: "frontmatter" }]);
    const b = asAny(getDoc(taggedGraph(), { doc: "b.md" }));
    expect(b.tags).toEqual([{ tag: "api", source: null }]);
  });
});

// ── getDocLinks: section targets (spec 149) ─────────────────────────────────

describe("getDocLinks target sections", () => {
  const doc = (outgoing: GraphSnapshot["documents"][string]["outgoing"]) => ({
    title: "",
    hash: "",
    indexed: "",
    tags: [],
    properties: {},
    outgoing,
    incoming: [],
  });
  const graph: GraphSnapshot = {
    meta: {
      version: 8,
      generator: "Flow",
      workspace: "/ws",
      generated: "",
      documentCount: 2,
      linkCount: 5,
      brokenLinkCount: 0,
      tagCount: 0,
      orphanCount: 0,
    },
    documents: {
      "a.md": {
        ...doc([
          {
            to: "b.md",
            target: "b.md",
            rawTarget: "b.md#webview--host-message",
            linkType: "markdown",
            text: "[x](b.md#webview--host-message)",
            line: 1,
          },
          {
            to: "b.md",
            target: "b.md",
            rawTarget: "b.md#webview-host-message",
            linkType: "markdown",
            text: "[x](b.md#webview-host-message)",
            line: 2,
          },
          {
            to: "b.md",
            target: "b",
            rawTarget: "b",
            linkType: "wikilink",
            text: "see [[b#Webview ↔ host message]]",
            line: 3,
          },
          {
            to: "b.md",
            target: "b.md",
            rawTarget: "b.md#nope",
            linkType: "markdown",
            text: "[x](b.md#nope)",
            line: 4,
          },
          {
            to: "b.md",
            target: "b.md",
            rawTarget: "b.md",
            linkType: "markdown",
            text: "[x](b.md)",
            line: 5,
          },
        ]),
        title: "A",
      },
      "b.md": { ...doc([]), title: "B" },
    },
    tagIndex: {},
    orphans: [],
    brokenLinks: [],
  };
  const bodies = { "b.md": "# B\n\n## Webview ↔ host message\n\ntext\n" };

  it("reports the section and the heading it resolves to", () => {
    const r = asAny(getDocLinks(graph, { doc: "a.md" }, bodies));
    const pick = (o: Record<string, unknown>) => [
      o.target_section,
      o.target_heading,
    ];
    expect(r.outgoing.map(pick)).toEqual([
      ["webview--host-message", "Webview ↔ host message"],
      ["webview-host-message", "Webview ↔ host message"],
      ["Webview ↔ host message", "Webview ↔ host message"],
      ["nope", null],
      [null, null],
    ]);
  });

  it("leaves the heading null when no bodies are loaded", () => {
    const r = asAny(getDocLinks(graph, { doc: "a.md" }));
    expect(r.outgoing[0].target_section).toBe("webview--host-message");
    expect(r.outgoing[0].target_heading).toBeNull();
  });
});
