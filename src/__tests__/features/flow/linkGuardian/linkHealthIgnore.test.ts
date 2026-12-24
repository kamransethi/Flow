/** @jest-environment node */
import * as path from "path";
import {
  computeLinkHealth,
  type LinkHealthSource,
} from "../../../../core/graph/linkHealth";
import { issuesFromHealth } from "../../../../core/graph/linkHealthModel";
import { createIgnoreMatcher } from "../../../../shared/ignorePatterns";

const WS = "/ws";
const docs = [
  { path: "site/a.md", title: "A" },
  { path: "notes/b.md", title: "B" },
  { path: "notes/x/readme.md", title: "R1" },
  { path: "other/readme.md", title: "R2" },
];
const files = new Set(docs.map((d) => path.posix.join(WS, d.path)));
const io = {
  fileExists: (abs: string) => files.has(abs),
  readFileContent: () => null,
};
const md = (sourcePath: string, rawTarget: string, line = 1) => ({
  sourcePath,
  rawTarget,
  lineNumber: line,
  context: rawTarget,
});
const wiki = (
  sourcePath: string,
  target: string,
  resolvedPath: string | null,
) => ({
  sourcePath,
  target,
  lineNumber: 1,
  context: `[[${target}]]`,
  resolvedPath,
});

function source(over: Partial<LinkHealthSource>): LinkHealthSource {
  return {
    getAllDocuments: () => docs,
    getAllMarkdownLinks: () => [],
    getAllWikilinks: () => [],
    getDocumentBody: () => undefined,
    ...over,
  };
}

const matcher = createIgnoreMatcher("site/", { caseInsensitive: false });

describe("computeLinkHealth with isIgnored (spec 155)", () => {
  it("drops broken markdown links, unresolved and ambiguous wikilinks of an ignored source", () => {
    const src = source({
      getAllMarkdownLinks: () => [
        md("site/a.md", "./gone.md"),
        md("notes/b.md", "./gone.md"),
      ],
      getAllWikilinks: () => [
        wiki("site/a.md", "nope", null),
        wiki("site/a.md", "readme", "other/readme.md"),
        wiki("notes/b.md", "nope", null),
      ],
    });
    const health = computeLinkHealth(src, WS, io, {
      isIgnored: (p) => matcher(p).ignored,
    });
    expect(health.broken.map((b) => b.from)).toEqual([
      "notes/b.md",
      "notes/b.md",
    ]);
    expect(health.ambiguous).toEqual([]);
    // Without the filter the ignored source is reported.
    expect(computeLinkHealth(src, WS, io).broken).toHaveLength(4);
  });

  it("still checks links from other notes INTO an ignored folder", () => {
    const src = source({
      getAllMarkdownLinks: () => [md("notes/b.md", "../site/missing.md")],
    });
    const health = computeLinkHealth(src, WS, io, {
      isIgnored: (p) => matcher(p).ignored,
    });
    expect(health.broken).toHaveLength(1);
  });

  it("asks the predicate at most once per source path", () => {
    const isIgnored = jest.fn((p: string) => p === "site/a.md");
    const src = source({
      getAllMarkdownLinks: () => [
        md("site/a.md", "./1.md"),
        md("site/a.md", "./2.md", 2),
        md("notes/b.md", "./3.md"),
        md("notes/b.md", "./4.md", 2),
      ],
    });
    computeLinkHealth(src, WS, io, { isIgnored });
    const calls = isIgnored.mock.calls.map((c) => c[0]);
    expect(new Set(calls).size).toBe(calls.length);
  });

  it("keeps an ignored note indexed and resolvable as a target (FR-008)", () => {
    const src = source({
      getAllMarkdownLinks: () => [md("notes/b.md", "../site/a.md")],
    });
    const health = computeLinkHealth(src, WS, io, {
      isIgnored: (p) => matcher(p).ignored,
    });
    expect(health.broken).toEqual([]);
    expect(src.getAllDocuments().map((d) => d.path)).toContain("site/a.md");
  });

  it("produces no Link Guardian issue (and so no diagnostic) for an ignored file", () => {
    const src = source({
      getAllMarkdownLinks: () => [md("site/a.md", "./gone.md")],
    });
    const health = computeLinkHealth(src, WS, io, {
      isIgnored: (p) => matcher(p).ignored,
    });
    expect(issuesFromHealth(WS, health)).toEqual([]);
  });
});
