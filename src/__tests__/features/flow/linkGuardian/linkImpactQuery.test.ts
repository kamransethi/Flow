import {
  findBacklinksToPath,
  findBacklinksUnderPrefix,
} from "../../../../features/flow/linkGuardian/linkImpactQuery";

const workspacePath = "/workspace";

describe("findBacklinksToPath", () => {
  it("finds a link whose resolved target is exactly the given path", () => {
    const links = [
      {
        sourcePath: "docs/a.md",
        rawTarget: "./report.pdf",
        lineNumber: 5,
        context: "",
      },
      {
        sourcePath: "docs/b.md",
        rawTarget: "./unrelated.md",
        lineNumber: 1,
        context: "",
      },
    ];
    const hits = findBacklinksToPath(links, "docs/report.pdf", workspacePath);
    expect(hits).toHaveLength(1);
    expect(hits[0].sourcePath).toBe("docs/a.md");
  });
});

describe("findBacklinksUnderPrefix", () => {
  it("finds links resolving to any path under the given folder", () => {
    const links = [
      {
        sourcePath: "docs/a.md",
        rawTarget: "./assets/photo.png",
        lineNumber: 2,
        context: "",
      },
      {
        sourcePath: "docs/b.md",
        rawTarget: "./other/file.md",
        lineNumber: 1,
        context: "",
      },
    ];
    const hits = findBacklinksUnderPrefix(links, "docs/assets", workspacePath);
    expect(hits).toHaveLength(1);
    expect(hits[0].sourcePath).toBe("docs/a.md");
  });

  it("finds a bare link that points at the folder itself, not just files inside it", () => {
    // A link like [docs](./docs/) or [docs](./docs) resolves to exactly the
    // folder path — not nested under it — so it must also count as a hit.
    const links = [
      {
        sourcePath: "a.md",
        rawTarget: "./docs/",
        lineNumber: 1,
        context: "",
      },
      {
        sourcePath: "b.md",
        rawTarget: "./docs",
        lineNumber: 1,
        context: "",
      },
      {
        sourcePath: "c.md",
        rawTarget: "./docsExtra",
        lineNumber: 1,
        context: "",
      },
    ];
    const hits = findBacklinksUnderPrefix(links, "docs", workspacePath);
    expect(hits.map((h) => h.sourcePath).sort()).toEqual(["a.md", "b.md"]);
  });
});
