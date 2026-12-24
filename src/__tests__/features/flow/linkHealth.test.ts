/** @jest-environment node */
import * as path from "path";
import {
  computeLinkHealth,
  type LinkHealthSource,
} from "../../../core/graph/linkHealth";

const WS = "/ws";

function source(over: Partial<LinkHealthSource> = {}): LinkHealthSource {
  return {
    getAllDocuments: () => [
      { path: "notes/a.md", title: "A" },
      { path: "docs/readme.md", title: "Docs" },
      { path: "api/readme.md", title: "API" },
      { path: "guide.md", title: "Guide" },
    ],
    getAllMarkdownLinks: () => [],
    getAllWikilinks: () => [],
    getDocumentBody: (p) =>
      p === "guide.md" ? "# Intro\n\n## Setup\n" : undefined,
    ...over,
  };
}

const files = new Set(
  [
    "notes/a.md",
    "docs/readme.md",
    "api/readme.md",
    "guide.md",
    "img/logo.png",
  ].map((p) => path.posix.join(WS, p)),
);
const io = {
  fileExists: (abs: string) => files.has(abs),
  readFileContent: () => null,
};

const md = (rawTarget: string, line = 1) => ({
  sourcePath: "notes/a.md",
  rawTarget,
  lineNumber: line,
  context: rawTarget,
});
const wiki = (target: string, resolvedPath: string | null, line = 1) => ({
  sourcePath: "notes/a.md",
  target,
  lineNumber: line,
  context: `[[${target}]]`,
  resolvedPath,
});

describe("computeLinkHealth — one definition of a broken link", () => {
  it("does not report an image or attachment that exists", () => {
    // Regression: graph.json listed every link without an indexed target as
    // broken, so the AI tools reported existing images and PDFs.
    const h = computeLinkHealth(
      source({ getAllMarkdownLinks: () => [md("../img/logo.png")] }),
      WS,
      io,
    );
    expect(h.broken).toEqual([]);
  });

  it("reports a markdown link to a missing file as missing-file", () => {
    const h = computeLinkHealth(
      source({ getAllMarkdownLinks: () => [md("../img/gone.png")] }),
      WS,
      io,
    );
    expect(h.broken).toMatchObject([
      {
        reason: "missing-file",
        linkType: "markdown",
        target: "../img/gone.png",
      },
    ]);
  });

  it("reports a missing file of any extension", () => {
    const h = computeLinkHealth(
      source({ getAllMarkdownLinks: () => [md("./missing.bin")] }),
      WS,
      io,
    );
    expect(h.broken).toMatchObject([{ reason: "missing-file" }]);
  });

  it("ignores external, mailto and anchor-only-to-existing-heading links", () => {
    const h = computeLinkHealth(
      source({
        getAllMarkdownLinks: () => [
          md("https://example.com/x", 1),
          md("mailto:me@example.com", 2),
          md("slack://channel", 3),
        ],
      }),
      WS,
      io,
    );
    expect(h.broken).toEqual([]);
  });

  it("reports a link to a heading the target does not have as missing-heading", () => {
    const h = computeLinkHealth(
      source({
        getAllMarkdownLinks: () => [
          md("../guide.md#setup", 1),
          md("../guide.md#nope", 2),
        ],
      }),
      WS,
      io,
    );
    expect(h.broken).toMatchObject([{ reason: "missing-heading", line: 2 }]);
  });

  it("reports an unresolved wikilink — the status bar used to ignore wikilinks", () => {
    const h = computeLinkHealth(
      source({ getAllWikilinks: () => [wiki("nowhere", null)] }),
      WS,
      io,
    );
    expect(h.broken).toMatchObject([
      {
        reason: "unresolved-wikilink",
        linkType: "wikilink",
        target: "nowhere",
      },
    ]);
  });

  it("does not report a wikilink to an existing non-note file", () => {
    const h = computeLinkHealth(
      source({ getAllWikilinks: () => [wiki("img/logo.png", null)] }),
      WS,
      io,
    );
    expect(h.broken).toEqual([]);
  });

  it("lists an ambiguous wikilink with its candidates, without calling it broken", () => {
    const h = computeLinkHealth(
      source({ getAllWikilinks: () => [wiki("readme", "docs/readme.md")] }),
      WS,
      io,
    );
    expect(h.broken).toEqual([]);
    expect(h.ambiguous).toMatchObject([
      {
        target: "readme",
        candidates: ["api/readme.md", "docs/readme.md"],
        chosen: "docs/readme.md",
      },
    ]);
  });
});
