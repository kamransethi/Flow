import {
  formatWikilink,
  parseWikilink,
  parseWikilinkInner,
  wikilinkFragmentKind,
} from "../../../shared/wikilinkSyntax";
import { findBlock, extractBlockIds } from "../../../shared/blockRefs";
import { buildNoteIndex, resolveNote } from "../../../shared/noteResolution";
import { parseMarkdownFile } from "../../../core/graph/indexer";
import { rewriteWikilinksInContent } from "../../../core/graph/wikilinkRename";
import { computeLinkHealth } from "../../../core/graph/linkHealth";
import {
  buildAnchorRewriteEdits,
  planHeadingSaveAction,
} from "../../../features/flow/linkGuardian/headingRenameGuard";
import { buildBatchRenamePlan } from "../../../features/flow/linkGuardian/renameEditPlan";
import { normalizeWikiLinkTarget } from "../../../core/graph/graphFileTypes";

describe("wikilink syntax parser", () => {
  it("splits target, heading/block fragment and alias", () => {
    expect(parseWikilinkInner("docs/Note#Heading Text|Shown")).toEqual({
      target: "docs/Note",
      fragment: "Heading Text",
      alias: "Shown",
      identifier: "docs/Note#Heading Text",
    });
    expect(parseWikilinkInner("Note#^block-id")).toMatchObject({
      target: "Note",
      fragment: "^block-id",
      alias: "",
    });
    expect(wikilinkFragmentKind("^block-id")).toEqual({
      kind: "block",
      value: "block-id",
    });
    expect(wikilinkFragmentKind("Heading")).toEqual({
      kind: "heading",
      value: "Heading",
    });
  });

  it("accepts the table-escaped alias pipe and rebuilds canonical Markdown", () => {
    expect(parseWikilinkInner("Note\\|Shown")).toEqual({
      target: "Note",
      fragment: "",
      alias: "Shown",
      identifier: "Note",
    });
    expect(parseWikilink("![[Note#Heading|Shown]]")).toMatchObject({
      target: "Note",
      fragment: "Heading",
      alias: "Shown",
      embedded: true,
    });
    expect(
      formatWikilink({
        identifier: "Note#^blk",
        alias: "Shown",
        embedded: true,
      }),
    ).toBe("![[Note#^blk|Shown]]");
  });

  it("normalizes stored targets without losing attachment extensions", () => {
    expect(normalizeWikiLinkTarget("docs/Note#Heading|Alias")).toBe(
      "docs/note",
    );
    expect(normalizeWikiLinkTarget("report.PDF")).toBe("report.pdf");
  });
});

describe("block references", () => {
  it("finds block ids outside code fences and returns the annotated text", () => {
    const content = [
      "# Notes",
      "First paragraph ^first",
      "```",
      "not a block ^ignored",
      "```",
      "Second paragraph",
      "^standalone",
    ].join("\n");
    expect(extractBlockIds(content)).toEqual(["first", "standalone"]);
    expect(findBlock(content, "first")).toMatchObject({
      id: "first",
      text: "First paragraph",
    });
    expect(findBlock(content, "standalone")?.text).toBe("Second paragraph");
    expect(findBlock(content, "ignored")).toBeNull();
  });
});

describe("frontmatter aliases and structured wikilink indexing", () => {
  it("resolves a wikilink by a frontmatter alias and keeps filename precedence", () => {
    const index = buildNoteIndex([
      { path: "docs/a.md", title: "Alpha Doc", aliases: ["Alpha"] },
      { path: "b.md", title: "B", aliases: ["Beta"] },
    ]);
    expect(resolveNote(index, "beta")).toMatchObject({
      status: "found",
      path: "b.md",
    });
    expect(resolveNote(index, "alpha")).toMatchObject({
      status: "found",
      path: "docs/a.md",
    });
  });

  it("parses aliases and per-link fragment/alias/embed metadata", () => {
    const parsed = parseMarkdownFile(
      [
        "---",
        "aliases:",
        "  - Alpha",
        "  - First Note",
        "---",
        "# Alpha Doc",
        "See [[docs/A#Heading|shown]] and ![[pic.png]].",
        "",
        "Block text ^blk-one",
      ].join("\n"),
      "docs/a.md",
    );
    expect(parsed.aliases).toEqual(["Alpha", "First Note"]);
    expect(parsed.blocks).toEqual(["blk-one"]);
    expect(parsed.links).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          target: "docs/a",
          fragment: "Heading",
          alias: "shown",
          linkType: "wikilink",
        }),
        expect.objectContaining({
          target: "pic.png",
          linkType: "wikilink",
          embedded: true,
        }),
      ]),
    );
  });
});

describe("wikilink rewrite on rename/move", () => {
  it("keeps anchors, aliases and embeds, matches case-insensitively and suffix paths", () => {
    const content =
      "[[OLD#Heading|Shown]] ![[old]] [[sub/old]] [[sub/old#^blk]] [[old.md]]";
    expect(
      rewriteWikilinksInContent(
        content,
        "old",
        "new",
        "docs/sub/old",
        "docs/sub/new",
      ),
    ).toBe(
      "[[new#Heading|Shown]] ![[new]] [[sub/new]] [[sub/new#^blk]] [[new.md]]",
    );
  });

  it("updates wikilink backlinks in the single rename plan", async () => {
    const plan = await buildBatchRenamePlan({
      jobs: [
        {
          oldFsPath: "/ws/docs/old.md",
          newFsPath: "/ws/docs/new.md",
          isDirectory: false,
          workspacePath: "/ws",
          backlinks: [],
          wikilinkBacklinks: [
            {
              sourcePath: "docs/other.md",
              lineNumber: 1,
              target: "old",
              fragment: "Heading",
            },
          ],
          movedFileContent: "",
          nestedFiles: [],
        },
      ],
      readFile: (p) =>
        p === "/ws/docs/other.md"
          ? "See [[old#Heading|old name]] and ![[old]]."
          : "",
      fileExists: () => true,
    });
    expect(plan.refsFixed).toBe(2);
    expect(plan.edits[0]?.newContent).toBe(
      "See [[new#Heading|old name]] and ![[new]].",
    );
  });
});

describe("wikilink heading health and heading rename repair", () => {
  it("reports a missing heading/block on a resolved wikilink", () => {
    const health = computeLinkHealth(
      {
        getAllDocuments: () => [
          { path: "a.md", title: "A", aliases: ["Alpha"] },
          { path: "b.md", title: "B" },
        ],
        getAllMarkdownLinks: () => [],
        getAllWikilinks: () => [
          {
            sourcePath: "b.md",
            target: "alpha",
            fragment: "Missing",
            lineNumber: 1,
            context: "[[alpha#Missing]]",
            resolvedPath: "a.md",
          },
          {
            sourcePath: "b.md",
            target: "a",
            fragment: "^absent",
            lineNumber: 2,
            context: "[[a#^absent]]",
            resolvedPath: "a.md",
          },
          {
            sourcePath: "b.md",
            target: "a",
            fragment: "Present",
            lineNumber: 3,
            context: "[[a#Present]]",
            resolvedPath: "a.md",
          },
        ],
        getDocumentBody: () => "# A\n\n## Present\n\nText ^ok",
      },
      "/ws",
      { fileExists: () => true, readFileContent: () => null },
    );
    expect(health.broken.map((b) => [b.target, b.reason, b.linkType])).toEqual([
      ["alpha#Missing", "missing-heading", "wikilink"],
      ["a#^absent", "missing-heading", "wikilink"],
    ]);
  });

  it("plans and applies heading repairs for wikilink heading fragments", () => {
    const before = "# Guide\n\n## Setup\n\nInstall it.\n";
    const after = "# Guide\n\n## Configuration\n\nInstall it.\n";
    const action = planHeadingSaveAction({
      beforeContent: before,
      afterContent: after,
      savedRelPath: "docs/a.md",
      workspacePath: "/ws",
      allLinks: [],
      allWikilinks: [
        {
          sourcePath: "notes/b.md",
          target: "a",
          fragment: "Setup",
          lineNumber: 1,
          resolvedPath: "docs/a.md",
        },
      ],
    });
    expect(action.kind).toBe("repair");
    if (action.kind !== "repair") return;
    const edits = buildAnchorRewriteEdits({
      backlinks: action.backlinks,
      oldSlug: action.oldHeading.slug,
      newSlug: action.newHeading.slug,
      targetRelPath: "docs/a.md",
      workspacePath: "/ws",
      readFile: () => "See [[docs/a#Setup|guide]] and [[a#setup]].",
      wikilinkRewrite: {
        oldHeading: action.oldHeading,
        newHeading: action.newHeading,
        backlinks: action.wikilinkBacklinks ?? [],
      },
    });
    expect(edits).toHaveLength(1);
    expect(edits[0].replacements).toBe(2);
    expect(edits[0].newContent).toBe(
      "See [[docs/a#Configuration|guide]] and [[a#configuration]].",
    );
  });
});
