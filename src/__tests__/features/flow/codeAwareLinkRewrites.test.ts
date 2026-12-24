import { describe, expect, it } from "@jest/globals";
import { parseMarkdownFile } from "../../../core/graph/indexer";
import { rewriteWikilinksInContent } from "../../../core/graph/wikilinkRename";
import { rewriteMarkdownLinksCounted } from "../../../core/graph/markdownLinkRename";
import { rebaseOwnLinks } from "../../../features/flow/linkGuardian/renameEditPlan";
import { buildAnchorRewriteEdits } from "../../../features/flow/linkGuardian/headingRenameGuard";

const targets = (md: string) =>
  parseMarkdownFile(md, "/w/note.md").links.map((l) => l.target);

describe("indexer: code is not a link", () => {
  it("skips HTML <a>/<img> and reference definitions written as code", () => {
    expect(
      targets('# N\n\n`<a href="x.md">x</a>` `<img src="p.png">`\n'),
    ).toEqual([]);
  });

  it("skips ~~~ fences and long nested fences", () => {
    expect(targets("# N\n\n~~~\n[[a]]\n~~~\n")).toEqual([]);
    expect(
      targets("# N\n\n````md\n```\n[[a]]\n```\n[[b]]\n````\n[[c]]\n"),
    ).toEqual(["c"]);
  });

  it("keeps a link whose text is a code span", () => {
    expect(targets("# N\n\n[`code`](x.md)\n")).toHaveLength(1);
  });

  it("skips #tags inside ~~~ fences and inline spans", () => {
    const tags = parseMarkdownFile(
      "# N\n\n~~~\n#hidden\n~~~\n`a #hidden2` #real\n",
      "/w/n.md",
    ).tags.map((t) => t.tag);
    expect(tags).toEqual(["real"]);
  });

  it("keeps inline code text in an H1 title (not blanked)", () => {
    const doc = parseMarkdownFile("# Using `foo()` here\n", "/w/n.md");
    expect(doc.title).toBe("Using foo() here");
  });

  it("ignores a # comment inside a ~~~ fence when picking the title", () => {
    const doc = parseMarkdownFile(
      "~~~sh\n# comment\n~~~\n\n# Real\n",
      "/w/n.md",
    );
    expect(doc.title).toBe("Real");
  });
});

describe("rewrites leave code untouched", () => {
  it("wikilink rename", () => {
    expect(
      rewriteWikilinksInContent(
        "`[[old]]` [[old]]\n```\n[[old]]\n```\n",
        "old",
        "new",
        "old",
        "new",
      ),
    ).toBe("`[[old]]` [[new]]\n```\n[[old]]\n```\n");
  });

  it("markdown link rename, including a code-span link text", () => {
    const { content, replacements } = rewriteMarkdownLinksCounted(
      "`[a](./old.md)` [a](./old.md) [`c`](./old.md)\n~~~\n[a](./old.md)\n~~~\n",
      "/w/n.md",
      "/w/old.md",
      "/w/new.md",
    );
    expect(replacements).toBe(2);
    expect(content).toBe(
      "`[a](./old.md)` [a](./new.md) [`c`](./new.md)\n~~~\n[a](./old.md)\n~~~\n",
    );
  });

  it("rebaseOwnLinks", () => {
    const { content } = rebaseOwnLinks(
      "`[a](./x.md)` [a](./x.md)\n",
      "/w/a/n.md",
      "/w/b/n.md",
      [],
    );
    expect(content).toBe("`[a](./x.md)` [a](../a/x.md)\n");
  });

  it("heading anchor rewrite", () => {
    const edits = buildAnchorRewriteEdits({
      backlinks: [
        {
          sourcePath: "src.md",
          resolvedAbsolutePath: "/w/t.md",
          rawTarget: "t.md#old",
          lineNumber: 1,
          context: "",
        },
      ],
      oldSlug: "old",
      newSlug: "new",
      targetRelPath: "t.md",
      workspacePath: "/w",
      readFile: () =>
        "`[a](t.md#old)` [a](t.md#old)\n```\n[a](t.md#old)\n```\n",
    });
    expect(edits).toHaveLength(1);
    expect(edits[0].replacements).toBe(1);
    expect(edits[0].newContent).toBe(
      "`[a](t.md#old)` [a](t.md#new)\n```\n[a](t.md#old)\n```\n",
    );
  });
});
