/** @jest-environment jsdom */

/**
 * Spec 146: the pure pieces of the block source map (block matching, pairing
 * of in-place edits, and the verified text patch), plus splice-path cases the
 * acceptance tests do not reach: typed Markdown syntax, a changed structure,
 * and a document whose blocks all changed.
 */

import {
  matchBlocks,
  pairChangedBlocks,
  patchChangedBlock,
} from "../../../webview/utils/blockSourceMap";
import { productionMarkdownPipeline } from "../../helpers/productionSchema";
import {
  makeLoadedEditor,
  paragraph,
  replaceWord,
} from "../../helpers/sourceMapEditor";

describe("matchBlocks", () => {
  it("matches a common prefix and suffix around one change", () => {
    expect(matchBlocks(["a", "b", "c"], ["a", "X", "c"])).toEqual([0, -1, 2]);
  });

  it("matches untouched blocks between two separate edits", () => {
    expect(
      matchBlocks(["a", "b", "c", "d", "e"], ["a", "X", "c", "Y", "e"]),
    ).toEqual([0, -1, 2, -1, 4]);
  });

  it("handles inserts and deletes", () => {
    expect(matchBlocks(["a", "c"], ["a", "b", "c"])).toEqual([0, -1, 1]);
    expect(matchBlocks(["a", "b", "c"], ["a", "c"])).toEqual([0, 2]);
  });

  it("duplicated content matches each baseline block at most once", () => {
    const m = matchBlocks(["a", "b"], ["a", "b", "a", "b"]);
    expect(m.filter((x) => x >= 0)).toEqual([0, 1]);
  });
});

describe("pairChangedBlocks", () => {
  it("pairs an in-place edit with the block it replaced", () => {
    expect(pairChangedBlocks([0, -1, 2], 3)).toEqual([-1, 1, -1]);
  });

  it("does not pair when counts differ (an insert)", () => {
    expect(pairChangedBlocks([0, -1, 1], 2)).toEqual([-1, -1, -1]);
  });
});

describe("patchChangedBlock", () => {
  const { markdown } = productionMarkdownPipeline();
  const parse = (md: string) => markdown.parse(md);
  const node = (md: string) => markdown.parse(md).content![0];

  it("keeps the source style of an in-place word edit", () => {
    const oldNode = node("The quick _fox_");
    const newNode = node("The slow _fox_");
    expect(
      patchChangedBlock(
        "The quick _fox_",
        oldNode,
        newNode,
        markdown.serialize({ type: "doc", content: [newNode] }),
        parse,
      ),
    ).toBe("The slow _fox_");
  });

  it("refuses a structural change (a new mark)", () => {
    const oldNode = node("plain words");
    const newNode = node("plain **words**");
    expect(
      patchChangedBlock(
        "plain words",
        oldNode,
        newNode,
        "plain **words**",
        parse,
      ),
    ).toBeNull();
  });
});

describe("splice path, beyond the acceptance tests", () => {
  it("typed Markdown syntax is escaped, not written raw into the source", () => {
    const fx = makeLoadedEditor("A _x_\n\nplain text\n\nB *y*\n");
    fx.edit((d) => replaceWord(d, "plain text", "plain *text"));
    const out = fx.save();
    expect(out.startsWith("A _x_\n\n")).toBe(true);
    expect(out.endsWith("\n\nB *y*\n")).toBe(true);
    // Round trip: what was saved reads back as the literal text typed.
    const reread = makeLoadedEditor(out).editor.getJSON();
    expect(JSON.stringify(reread)).toContain("plain *text");
  });

  it("a block whose marks changed is re-serialized, neighbours untouched", () => {
    const fx = makeLoadedEditor("A _x_\n\nplain words\n\nB *y*\n");
    fx.edit((d) => {
      d.content![1] = {
        type: "paragraph",
        content: [
          { type: "text", text: "plain " },
          { type: "text", text: "words", marks: [{ type: "bold" }] },
        ],
      };
    });
    expect(fx.save()).toBe("A _x_\n\nplain **words**\n\nB *y*\n");
  });

  it("replacing every block still writes every block", () => {
    const fx = makeLoadedEditor("one\n\ntwo\n");
    fx.edit((d) => {
      d.content = [paragraph("alpha"), paragraph("beta")];
    });
    const out = fx.save();
    expect(out).toContain("alpha");
    expect(out).toContain("beta");
  });
});
