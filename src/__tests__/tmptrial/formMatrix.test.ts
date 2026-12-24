import * as path from "path";
import { parseMarkdownFile } from "../../core/graph/indexer";
import { findBacklinksToPath } from "../../features/flow/linkGuardian/linkImpactQuery";
import { rewriteMarkdownLinksInContent } from "../../core/graph/markdownLinkRename";

const WS = "/ws";

const FORMS: Array<[string, string]> = [
  ["inline ./", "[t](./old.md)"],
  ["inline bare", "[t](old.md)"],
  ["inline root-abs", "[t](/docs/old.md)"],
  ["image", "![a](./old.md)"],
  ["with title", '[t](./old.md "Title")'],
  ["with anchor", "[t](./old.md#sec)"],
  ["angle brackets", "[t](<./old.md>)"],
  ["href with space (angle)", "[t](<./old file.md>)"],
  ["href with space (raw)", "[t](./old file.md)"],
  ["url-encoded", "[t](./old%20file.md)"],
  ["two on one line", "[a](./old.md) and [b](./old.md)"],
  ["in table cell", "| [t](./old.md) | x |"],
  ["ref definition", "[lbl]: ./old.md"],
  ["ref usage+def", "See [t][lbl]\n\n[lbl]: ./old.md"],
  ["html anchor", '<a href="./old.md">t</a>'],
  ["html img", '<img src="./old.md" />'],
  ["autolink", "<./old.md>"],
  ["wikilink", "[[old]]"],
  ["dotdot path", "[t](../docs/old.md)"],
  ["in code fence", "```\n[t](./old.md)\n```"],
];

it("matrix: which reference forms survive index -> backlink -> rewrite", () => {
  const rows: string[] = [];
  for (const [name, body] of FORMS) {
    const srcRel = "docs/src.md";
    const srcFs = path.join(WS, srcRel);
    const parsed = parseMarkdownFile(body, srcRel);
    const links = parsed.links
      .filter((l) => l.linkType === "markdown")
      .map((l) => ({
        sourcePath: srcRel,
        rawTarget: l.rawTarget,
        lineNumber: l.lineNumber,
        context: l.context,
      }));
    const indexed = links.length;
    const target =
      name.includes("space") || name.includes("encoded")
        ? "docs/old file.md"
        : "docs/old.md";
    const oldFs = path.join(WS, target);
    const newFs = path.join(WS, target.replace("old", "new"));
    const hits = findBacklinksToPath(links, target, WS);
    const rewritten = rewriteMarkdownLinksInContent(body, srcFs, oldFs, newFs);
    const rewrote = rewritten !== body;
    const expectFix = name !== "in code fence" && name !== "wikilink";
    const endToEnd = hits.length > 0 && rewrote;
    rows.push(
      `${endToEnd === expectFix ? "ok  " : "MISS"} | ${name.padEnd(24)} | indexed=${indexed} backlinks=${hits.length} rewritten=${rewrote ? "Y" : "N"}`,
    );
  }
  console.log("\n" + rows.join("\n"));
});
