import * as path from "path";
import {
  computeBrokenMarkdownLinks,
  extractHeadingSlugs,
  isExternalSchemeHref,
} from "../../../../core/graph/brokenLinkQuery";

describe("computeBrokenMarkdownLinks", () => {
  const workspacePath = "/workspace";

  it("flags a link as broken when the resolved target does not exist, for any extension", () => {
    const links = [
      {
        sourcePath: "docs/a.md",
        rawTarget: "./missing.pdf",
        lineNumber: 1,
        context: "",
      },
      {
        sourcePath: "docs/a.md",
        rawTarget: "./present.csv",
        lineNumber: 2,
        context: "",
      },
      {
        sourcePath: "docs/a.md",
        rawTarget: "https://example.com",
        lineNumber: 3,
        context: "",
      },
    ];
    const presentAbs = path.posix.resolve(workspacePath, "docs/present.csv");
    const fileExists = (p: string) => p === presentAbs;

    const broken = computeBrokenMarkdownLinks(links, workspacePath, fileExists);

    expect(broken).toHaveLength(1);
    expect(broken[0].rawTarget).toBe("./missing.pdf");
  });

  it("never flags external URLs, mailto, or anchor-only hrefs when no file reader is given", () => {
    const links = [
      {
        sourcePath: "docs/a.md",
        rawTarget: "http://x.com",
        lineNumber: 1,
        context: "",
      },
      {
        sourcePath: "docs/a.md",
        rawTarget: "mailto:a@b.com",
        lineNumber: 2,
        context: "",
      },
      {
        sourcePath: "docs/a.md",
        rawTarget: "#heading",
        lineNumber: 3,
        context: "",
      },
    ];
    const broken = computeBrokenMarkdownLinks(
      links,
      workspacePath,
      () => false,
    );
    expect(broken).toHaveLength(0);
  });

  describe("heading-anchor validation (parity with VS Code's link_noSuchHeaderIn* diagnostics)", () => {
    it("flags an own-file anchor whose heading doesn't exist in the source file", () => {
      const links = [
        {
          sourcePath: "docs/a.md",
          rawTarget: "#does-not-exist",
          lineNumber: 1,
          context: "",
        },
      ];
      const sourceAbs = path.posix.resolve(workspacePath, "docs/a.md");
      const broken = computeBrokenMarkdownLinks(
        links,
        workspacePath,
        () => true,
        (p) => (p === sourceAbs ? "# Real Heading\n\nbody" : null),
      );
      expect(broken).toHaveLength(1);
      expect(broken[0].reason).toBe("missing-heading");
      expect(broken[0].resolvedAbsolutePath).toBe(sourceAbs);
    });

    it("does not flag an own-file anchor whose heading exists", () => {
      const links = [
        {
          sourcePath: "docs/a.md",
          rawTarget: "#real-heading",
          lineNumber: 1,
          context: "",
        },
      ];
      const sourceAbs = path.posix.resolve(workspacePath, "docs/a.md");
      const broken = computeBrokenMarkdownLinks(
        links,
        workspacePath,
        () => true,
        (p) => (p === sourceAbs ? "# Real Heading\n\nbody" : null),
      );
      expect(broken).toHaveLength(0);
    });

    it("flags a cross-file anchor whose heading doesn't exist in the target file", () => {
      const links = [
        {
          sourcePath: "docs/a.md",
          rawTarget: "./b.md#missing",
          lineNumber: 1,
          context: "",
        },
      ];
      const targetAbs = path.posix.resolve(workspacePath, "docs/b.md");
      const broken = computeBrokenMarkdownLinks(
        links,
        workspacePath,
        (p) => p === targetAbs,
        (p) => (p === targetAbs ? "## Something Else" : null),
      );
      expect(broken).toHaveLength(1);
      expect(broken[0].reason).toBe("missing-heading");
    });

    it("does not flag a cross-file anchor whose heading exists, including duplicate-slug suffixing", () => {
      const links = [
        {
          sourcePath: "docs/a.md",
          rawTarget: "./b.md#overview-1",
          lineNumber: 1,
          context: "",
        },
      ];
      const targetAbs = path.posix.resolve(workspacePath, "docs/b.md");
      const broken = computeBrokenMarkdownLinks(
        links,
        workspacePath,
        (p) => p === targetAbs,
        (p) =>
          p === targetAbs ? "# Overview\n\ntext\n\n# Overview\n\nmore" : null,
      );
      expect(broken).toHaveLength(0);
    });

    it("still reports missing-file (not missing-heading) when the target file itself doesn't exist", () => {
      const links = [
        {
          sourcePath: "docs/a.md",
          rawTarget: "./missing.md#heading",
          lineNumber: 1,
          context: "",
        },
      ];
      const broken = computeBrokenMarkdownLinks(
        links,
        workspacePath,
        () => false,
        () => null,
      );
      expect(broken).toHaveLength(1);
      expect(broken[0].reason).toBe("missing-file");
    });
  });

  it("never flags custom-scheme app links (webexteams, slack, tel, obsidian, vscode)", () => {
    const links = [
      "webexteams://im?space=0a005950-1b98-11f1-bdc2-9b3926b484df",
      "slack://channel?id=C123&team=T456",
      "tel:+15551234567",
      "obsidian://open?vault=Notes&file=Foo",
      "vscode://file/some/path",
    ].map((rawTarget, i) => ({
      sourcePath: "docs/a.md",
      rawTarget,
      lineNumber: i + 1,
      context: "",
    }));

    const broken = computeBrokenMarkdownLinks(
      links,
      workspacePath,
      () => false,
    );
    expect(broken).toHaveLength(0);
  });

  it("still treats Windows drive-letter paths as local, not as a one-letter scheme", () => {
    expect(isExternalSchemeHref("C:\\Users\\me\\file.md")).toBe(false);
    expect(isExternalSchemeHref("C:/Users/me/file.md")).toBe(false);
  });

  it("extractHeadingSlugs dedupes repeated heading text like GitHub and ignores headings inside fenced code", () => {
    const content = [
      "# Overview",
      "",
      "```",
      "# Overview (not a real heading)",
      "```",
      "",
      "# Overview",
      "",
      "## Sub Heading!",
    ].join("\n");
    const slugs = extractHeadingSlugs(content);
    expect(slugs).toEqual(new Set(["overview", "overview-1", "sub-heading"]));
  });

  it("treats any other scheme: link as external via isExternalSchemeHref", () => {
    expect(isExternalSchemeHref("webexteams://im?space=abc")).toBe(true);
    expect(isExternalSchemeHref("https://example.com")).toBe(true);
    expect(isExternalSchemeHref("./relative/path.md")).toBe(false);
    expect(isExternalSchemeHref("relative/path.md")).toBe(false);
  });
});

describe("legacy-slug anchors (spec 149)", () => {
  const workspacePath = "/workspace";
  const targetAbs = path.posix.resolve(workspacePath, "docs/b.md");
  const run = (rawTarget: string) =>
    computeBrokenMarkdownLinks(
      [{ sourcePath: "docs/a.md", rawTarget, lineNumber: 3, context: "" }],
      workspacePath,
      (p) => p === targetAbs,
      (p) => (p === targetAbs ? "## Webview ↔ host message\n" : null),
    );

  it("reports a link that matches only the old Flow slug, with the GitHub slug", () => {
    const broken = run("./b.md#webview-host-message");
    expect(broken).toHaveLength(1);
    expect(broken[0].reason).toBe("legacy-slug");
    expect(broken[0].suggestedSlug).toBe("webview--host-message");
  });

  it("does not report a link that uses the GitHub slug", () => {
    expect(run("./b.md#webview--host-message")).toHaveLength(0);
  });

  it("reports an own-file legacy anchor too", () => {
    const sourceAbs = path.posix.resolve(workspacePath, "docs/a.md");
    const broken = computeBrokenMarkdownLinks(
      [
        {
          sourcePath: "docs/a.md",
          rawTarget: "#a-b",
          lineNumber: 1,
          context: "",
        },
      ],
      workspacePath,
      () => true,
      (p) => (p === sourceAbs ? "# A & B\n" : null),
    );
    expect(broken.map((b) => [b.reason, b.suggestedSlug])).toEqual([
      ["legacy-slug", "a--b"],
    ]);
  });
});
