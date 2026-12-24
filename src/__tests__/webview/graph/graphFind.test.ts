import {
  formatFindStatus,
  formatGraphCounts,
  nextMatchIndex,
  searchGraphNodes,
} from "../../../webview/graph-panel/graphFind";

const nodes = [
  { id: "1", title: "Release notes" },
  { id: "2", title: "roadmap" },
  { id: "3", title: "Graph design" },
  { id: "4", title: "Notes" },
  { id: "5", title: "q3-plan-notes", relativePath: "plans/q3-plan-notes.md" },
  { id: "6", title: "Annotations" },
];

describe("searchGraphNodes", () => {
  it("matches titles case-insensitively, best match first", () => {
    expect(searchGraphNodes(nodes, [], "notes").map((r) => r.id)).toEqual([
      "4",
      "5",
      "1",
    ]);
    expect(searchGraphNodes(nodes, [], "NOT").map((r) => r.id)).toEqual([
      "4",
      "5",
      "1",
      "6",
    ]);
  });

  it("matches tags, folders and link text", () => {
    const tagged = [
      { id: "a", title: "Alpha", tags: [{ label: "project" }] },
      { id: "b", title: "Beta", relativePath: "docs/guide.md" },
      { id: "c", title: "Gamma" },
    ];
    const links = [
      { source: "a", target: "c", context: "See the launch checklist" },
    ];
    expect(
      searchGraphNodes(tagged, [], "project").map((r) => [r.id, r.reason]),
    ).toEqual([["a", "tag"]]);
    expect(
      searchGraphNodes(tagged, [], "docs").map((r) => [r.id, r.reason]),
    ).toEqual([["b", "folder"]]);
    const link = searchGraphNodes(tagged, links, "launch");
    expect(link.map((r) => [r.id, r.reason])).toEqual([["a", "link"]]);
    expect(link[0].snippet).toContain("launch checklist");
  });

  it("requires every term and matches nothing for a blank query", () => {
    expect(searchGraphNodes(nodes, [], "")).toEqual([]);
    expect(searchGraphNodes(nodes, [], "   ")).toEqual([]);
    expect(searchGraphNodes(nodes, [], "release zzz")).toEqual([]);
    expect(searchGraphNodes(nodes, [], "zzz")).toEqual([]);
  });
});

describe("nextMatchIndex", () => {
  it("cycles forward and backward with wrap-around", () => {
    expect(nextMatchIndex(-1, 3)).toBe(0);
    expect(nextMatchIndex(0, 3)).toBe(1);
    expect(nextMatchIndex(2, 3)).toBe(0);
    expect(nextMatchIndex(0, 3, true)).toBe(2);
    expect(nextMatchIndex(-1, 3, true)).toBe(2);
  });

  it("is -1 with no matches", () => {
    expect(nextMatchIndex(0, 0)).toBe(-1);
  });
});

describe("formatFindStatus", () => {
  it("is empty without a query, then 'No matches' or 'n of m'", () => {
    expect(formatFindStatus("", -1, 0)).toBe("");
    expect(formatFindStatus("x", -1, 0)).toBe("No matches");
    expect(formatFindStatus("x", 1, 5)).toBe("2 of 5");
  });
});

describe("formatGraphCounts", () => {
  it("pluralises and groups thousands", () => {
    expect(formatGraphCounts(1, 1)).toBe("1 node \u00b7 1 link");
    expect(formatGraphCounts(1204, 0)).toBe("1,204 nodes \u00b7 0 links");
  });
});
