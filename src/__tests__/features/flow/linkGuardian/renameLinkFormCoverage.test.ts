/**
 * End-to-end coverage matrix for rename link fixing: index -> backlink lookup
 * -> rewrite. A form only gets fixed if all three stages agree, so asserting
 * each stage separately would miss the gaps this guards against — several
 * forms rewrote correctly but never reached the rewriter because the indexer
 * had already dropped them.
 */
import * as path from "path";
import { parseMarkdownFile } from "../../../../core/graph/indexer";
import { findBacklinksToPath } from "../../../../features/flow/linkGuardian/linkImpactQuery";
import { rewriteMarkdownLinksInContent } from "../../../../core/graph/markdownLinkRename";

const WS = path.resolve(path.sep, "ws");
const SRC_REL = "docs/src.md";

/** Runs the full pipeline and reports whether the reference ends up fixed. */
function fixesReference(body: string, targetRel: string): boolean {
  const parsed = parseMarkdownFile(body, SRC_REL);
  const links = parsed.links
    .filter((l) => l.linkType === "markdown")
    .map((l) => ({
      sourcePath: SRC_REL,
      rawTarget: l.rawTarget,
      lineNumber: l.lineNumber,
      context: l.context,
    }));
  const hits = findBacklinksToPath(links, targetRel, WS);
  if (hits.length === 0) return false;
  const rewritten = rewriteMarkdownLinksInContent(
    body,
    path.join(WS, SRC_REL),
    path.join(WS, targetRel),
    path.join(WS, targetRel.replace("old", "new")),
    WS,
  );
  return rewritten !== body;
}

describe("rename link fixing — reference form coverage", () => {
  const SUPPORTED: Array<[string, string, string]> = [
    ["inline relative", "[t](./old.md)", "docs/old.md"],
    ["inline bare sibling", "[t](old.md)", "docs/old.md"],
    ["root-absolute", "[t](/docs/old.md)", "docs/old.md"],
    ["image", "![a](./old.md)", "docs/old.md"],
    ["with title", '[t](./old.md "Title")', "docs/old.md"],
    ["with anchor", "[t](./old.md#sec)", "docs/old.md"],
    ["angle-bracket escape", "[t](<./old.md>)", "docs/old.md"],
    ["space in href, escaped", "[t](<./old file.md>)", "docs/old file.md"],
    ["space in href, raw", "[t](./old file.md)", "docs/old file.md"],
    ["url-encoded space", "[t](./old%20file.md)", "docs/old file.md"],
    ["parent-relative", "[t](../docs/old.md)", "docs/old.md"],
    ["inside a table cell", "| [t](./old.md) | x |", "docs/old.md"],
    ["reference definition", "[lbl]: ./old.md", "docs/old.md"],
    [
      "reference usage + definition",
      "See [t][lbl]\n\n[lbl]: ./old.md",
      "docs/old.md",
    ],
    ["html anchor", '<a href="./old.md">t</a>', "docs/old.md"],
    ["html img", '<img src="./old.md" />', "docs/old.md"],
  ];

  it.each(SUPPORTED)("fixes %s", (_name, body, target) => {
    expect(fixesReference(body, target)).toBe(true);
  });

  it("fixes every reference on a line, not just the first", () => {
    const body = "[a](./old.md) and [b](./old.md)";
    const parsed = parseMarkdownFile(body, SRC_REL);
    expect(parsed.links.filter((l) => l.linkType === "markdown")).toHaveLength(
      2,
    );
    expect(
      rewriteMarkdownLinksInContent(
        body,
        path.join(WS, SRC_REL),
        path.join(WS, "docs/old.md"),
        path.join(WS, "docs/new.md"),
        WS,
      ),
    ).toBe("[a](./new.md) and [b](./new.md)");
  });

  it("keeps a root-absolute href root-absolute", () => {
    expect(
      rewriteMarkdownLinksInContent(
        "[t](/docs/old.md)",
        path.join(WS, SRC_REL),
        path.join(WS, "docs/old.md"),
        path.join(WS, "docs/new.md"),
        WS,
      ),
    ).toBe("[t](/docs/new.md)");
  });

  // Deliberately out of scope — documented so a future reader does not take
  // these for oversights. A relative path in angle brackets alone is not a
  // CommonMark autolink, and a wikilink carries no path to rewrite.
  const UNSUPPORTED: Array<[string, string, string]> = [
    ["autolink", "<./old.md>", "docs/old.md"],
    ["wikilink", "[[old]]", "docs/old.md"],
    ["fenced code block", "```\n[t](./old.md)\n```", "docs/old.md"],
  ];

  it.each(UNSUPPORTED)("leaves %s alone", (_name, body, target) => {
    expect(fixesReference(body, target)).toBe(false);
  });
});
