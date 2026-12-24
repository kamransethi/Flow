import {
  buildDeleteImpactReports,
  computeDeleteImpact,
} from "../../../../features/flow/linkGuardian/deleteGuard";

describe("computeDeleteImpact", () => {
  it("returns every markdown file that links to the deleted file", () => {
    const links = [
      {
        sourcePath: "docs/a.md",
        rawTarget: "./report.pdf",
        lineNumber: 1,
        context: "[r](./report.pdf)",
      },
      {
        sourcePath: "docs/b.md",
        rawTarget: "./other.md",
        lineNumber: 1,
        context: "",
      },
    ];
    const impact = computeDeleteImpact(links, "docs/report.pdf", false, "/ws");
    expect(impact).toHaveLength(1);
    expect(impact[0].sourcePath).toBe("docs/a.md");
  });

  it("returns no impact when nothing links to the deleted file", () => {
    const impact = computeDeleteImpact([], "docs/report.pdf", false, "/ws");
    expect(impact).toHaveLength(0);
  });

  it("uses the prefix query for a deleted directory", () => {
    const links = [
      {
        sourcePath: "docs/a.md",
        rawTarget: "./folder/report.pdf",
        lineNumber: 1,
        context: "[r](./folder/report.pdf)",
      },
    ];
    const impact = computeDeleteImpact(links, "docs/folder", true, "/ws");
    expect(impact).toHaveLength(1);
    expect(impact[0].sourcePath).toBe("docs/a.md");
  });
});

describe("buildDeleteImpactReports", () => {
  const links = [
    {
      sourcePath: "index.md",
      rawTarget: "docs/a.md",
      lineNumber: 1,
      context: "[a](docs/a.md)",
    },
    {
      sourcePath: "index.md",
      rawTarget: "docs/b.md",
      lineNumber: 2,
      context: "[b](docs/b.md)",
    },
  ];

  it("keeps one report per file when the containing folders still exist", () => {
    const gone = new Set(["docs/a.md", "docs/b.md"]);
    const reports = buildDeleteImpactReports(
      "/ws",
      links,
      [],
      ["docs/a.md", "docs/b.md"],
      (rel) => !gone.has(rel),
    );
    expect(reports).toHaveLength(2);
    expect(reports.map((r) => r.isDirectory)).toEqual([false, false]);
    expect(
      reports.find((r) => r.deletedPath === "docs/a.md")?.impact,
    ).toHaveLength(1);
  });

  it("folds files under a deleted folder into one folder report", () => {
    const gone = new Set(["docs", "docs/a.md", "docs/b.md"]);
    const wikilinks = [
      {
        sourcePath: "notes/n.md",
        target: "docs/a",
        lineNumber: 3,
        context: "[[docs/a]]",
        resolvedPath: "docs/a.md",
      },
    ];
    const reports = buildDeleteImpactReports(
      "/ws",
      links,
      wikilinks,
      ["docs/a.md", "docs/b.md"],
      (rel) => !gone.has(rel),
    );
    expect(reports).toHaveLength(1);
    expect(reports[0].deletedPath).toBe("docs");
    expect(reports[0].isDirectory).toBe(true);
    expect(reports[0].impact.map((h) => h.rawTarget)).toEqual([
      "docs/a.md",
      "docs/b.md",
      "[[docs/a]]",
    ]);
  });

  it("excludes links sourced from files deleted in the same batch", () => {
    const gone = new Set(["docs/a.md", "docs/b.md"]);
    const nested = [
      ...links,
      {
        sourcePath: "docs/b.md",
        rawTarget: "docs/a.md",
        lineNumber: 1,
        context: "[a](docs/a.md)",
      },
    ];
    const reports = buildDeleteImpactReports(
      "/ws",
      nested,
      [],
      ["docs/a.md", "docs/b.md"],
      (rel) => !gone.has(rel),
    );
    expect(reports).toHaveLength(2);
    for (const report of reports) {
      expect(report.impact.some((h) => h.sourcePath === "docs/b.md")).toBe(
        false,
      );
    }
  });

  it("ignores paths that exist again by report time", () => {
    const reports = buildDeleteImpactReports(
      "/ws",
      links,
      [],
      ["docs/a.md"],
      () => true,
    );
    expect(reports).toEqual([]);
  });

  it("ascends to the highest missing folder for nested deleted files", () => {
    const gone = new Set([
      "docs",
      "docs/sub",
      "docs/sub/deep",
      "docs/sub/deep/a.md",
    ]);
    const reports = buildDeleteImpactReports(
      "/ws",
      [
        {
          sourcePath: "index.md",
          rawTarget: "docs/sub/deep/a.md",
          lineNumber: 1,
          context: "[a](docs/sub/deep/a.md)",
        },
      ],
      [],
      ["docs/sub/deep/a.md"],
      (rel) => !gone.has(rel),
    );
    expect(reports).toHaveLength(1);
    expect(reports[0].deletedPath).toBe("docs");
    expect(reports[0].isDirectory).toBe(true);
    expect(reports[0].impact).toHaveLength(1);
  });

  it("keeps duplicate identical hits on a line", () => {
    const reports = buildDeleteImpactReports(
      "/ws",
      [
        {
          sourcePath: "index.md",
          rawTarget: "docs/a.md",
          lineNumber: 1,
          context: "[x](docs/a.md) [y](docs/a.md)",
        },
        {
          sourcePath: "index.md",
          rawTarget: "docs/a.md",
          lineNumber: 1,
          context: "[x](docs/a.md) [y](docs/a.md)",
        },
      ],
      [],
      ["docs/a.md"],
      (rel) => rel === "docs" || rel === "index.md",
    );
    expect(reports).toHaveLength(1);
    expect(reports[0].impact).toHaveLength(2);
  });

  it("excludes links sourced from files that no longer exist on disk", () => {
    const gone = new Set(["docs", "docs/a.md", "docs/img.png"]);
    const reports = buildDeleteImpactReports(
      "/ws",
      [
        {
          sourcePath: "index.md",
          rawTarget: "docs/img.png",
          lineNumber: 1,
          context: "![img](docs/img.png)",
        },
        {
          sourcePath: "docs/a.md",
          rawTarget: "docs/img.png",
          lineNumber: 1,
          context: "![img](img.png)",
        },
      ],
      [],
      ["docs/img.png"],
      (rel) => !gone.has(rel),
    );
    expect(reports).toHaveLength(1);
    expect(reports[0].deletedPath).toBe("docs");
    expect(reports[0].impact.map((h) => h.sourcePath)).toEqual(["index.md"]);
  });
});
