/** @jest-environment jsdom */

/**
 * Spec 146 AC 4, 5, 6, 8, 9, 17: block-boundary edits, inserts, deletes,
 * tables, code blocks, and that only changed blocks are serialized. Real
 * `getEditorMarkdownForSync`; documents loaded through the production load
 * path (helpers/sourceMapEditor.ts). Each source keeps a distinctive style
 * (`*` bullets, `_emph_`, setext) that a full re-serialize would normalise.
 */

import {
  blockIndex,
  makeLoadedEditor,
  paragraph,
  replaceWord,
  textOf,
} from "../../helpers/sourceMapEditor";

const NEIGHBOURS =
  "* a\n* b\n\nfirst para\n\nsecond para\n\n---\n\nSetext\n======\n";
const JOINED = "* a\n* b\n\nfirst parasecond para\n\n---\n\nSetext\n======\n";

describe("AC4: edits at block boundaries", () => {
  const src = "A *x*\n\nThe quick brown fox.\n\nB _y_\n";

  it("typing at the first character", () => {
    const fx = makeLoadedEditor(src);
    fx.edit((d) => replaceWord(d, "The quick", "Zhe quick"));
    expect(fx.save()).toBe("A *x*\n\nZhe quick brown fox.\n\nB _y_\n");
  });

  it("typing at the last character", () => {
    const fx = makeLoadedEditor(src);
    fx.edit((d) => replaceWord(d, "fox.", "fox!"));
    expect(fx.save()).toBe("A *x*\n\nThe quick brown fox!\n\nB _y_\n");
  });

  it("joining two blocks (backspace at the start of the second)", () => {
    const fx = makeLoadedEditor(NEIGHBOURS);
    fx.edit((d) => {
      const i = blockIndex(d, "first para");
      d.content![i] = paragraph("first parasecond para");
      d.content!.splice(i + 1, 1);
    });
    expect(fx.save()).toBe(JOINED);
  });

  it("splitting one block (Enter in the middle)", () => {
    const fx = makeLoadedEditor(JOINED);
    fx.edit((d) => {
      const i = blockIndex(d, "first para");
      d.content!.splice(
        i,
        1,
        paragraph("first para"),
        paragraph("second para"),
      );
    });
    expect(fx.save()).toBe(NEIGHBOURS);
  });

  it("only the affected block is serialized", () => {
    const fx = makeLoadedEditor(NEIGHBOURS);
    fx.serializeCalls.length = 0;
    fx.edit((d) => replaceWord(d, "first para", "1st para"));
    fx.save();
    expect(fx.serializeCalls.length).toBeGreaterThan(0);
    expect(fx.serializeCalls.length).toBeLessThanOrEqual(2);
  });
});

describe("AC5: insert a block", () => {
  const src = "A *x*\n\nB _y_\n";

  it("between two untouched blocks", () => {
    const fx = makeLoadedEditor(src);
    fx.edit((d) => d.content!.splice(1, 0, paragraph("NEW")));
    expect(fx.save()).toBe("A *x*\n\nNEW\n\nB _y_\n");
  });

  it("at the document start", () => {
    const fx = makeLoadedEditor(src);
    fx.edit((d) => d.content!.unshift(paragraph("NEW")));
    expect(fx.save()).toBe("NEW\n\nA *x*\n\nB _y_\n");
  });

  it("at the document end", () => {
    const fx = makeLoadedEditor(src);
    fx.edit((d) => d.content!.push(paragraph("NEW")));
    const out = fx.save();
    expect(out.startsWith("A *x*\n\nB _y_")).toBe(true);
    expect(out.slice("A *x*\n\nB _y_".length)).toMatch(/^\n\nNEW\n?$/);
  });
});

describe("AC6: delete a block", () => {
  const src = "A *x*\n\nB _y_\n\nC *z*\n";

  it("in the middle removes the block and one separator", () => {
    const fx = makeLoadedEditor(src);
    fx.edit((d) => d.content!.splice(1, 1));
    expect(fx.save()).toBe("A *x*\n\nC *z*\n");
  });

  it("at the start", () => {
    const fx = makeLoadedEditor(src);
    fx.edit((d) => d.content!.splice(0, 1));
    expect(fx.save()).toBe("B _y_\n\nC *z*\n");
  });

  it("at the end", () => {
    const fx = makeLoadedEditor(src);
    fx.edit((d) => d.content!.splice(2, 1));
    const out = fx.save();
    expect(out.startsWith("A *x*\n\nB _y_")).toBe(true);
    expect(out.slice("A *x*\n\nB _y_".length)).toMatch(/^\n?$/);
  });

  it("repeated insert then delete accumulates no blank lines", () => {
    const fx = makeLoadedEditor(src);
    for (let i = 0; i < 5; i++) {
      fx.edit((d) => d.content!.splice(1, 0, paragraph("TMP")));
      const withTmp = fx.save();
      expect(withTmp).toBe("A *x*\n\nTMP\n\nB _y_\n\nC *z*\n");
      fx.edit((d) => d.content!.splice(1, 1));
      expect(fx.save()).toBe(src);
    }
  });
});

describe("AC8: tables", () => {
  const TABLE =
    "| Name   | Qty |  Price |\n|:-------|:---:|-------:|\n| apple  |  3  |   1.50 |\n| a \\| b |  1  |   2.00 |";
  const COMPACT = "|a|b|\n|-|-|\n|1|2|";
  const src = `Intro *x*\n\n${TABLE}\n\nMiddle _y_\n\n${COMPACT}\n\nEnd *z*\n`;

  it("untouched tables (padded, aligned, escaped pipe, compact) are byte-identical after an edit elsewhere", () => {
    const fx = makeLoadedEditor(src);
    fx.edit((d) => replaceWord(d, "Intro", "Start"));
    expect(fx.save()).toBe(src.replace("Intro", "Start"));
  });

  it("an edited table is re-serialized alone; neighbours and the other table are untouched", () => {
    const fx = makeLoadedEditor(src);
    fx.edit((d) => replaceWord(d, "apple", "pear"));
    const out = fx.save();
    const head = "Intro *x*\n\n";
    const tail = `\n\nMiddle _y_\n\n${COMPACT}\n\nEnd *z*\n`;
    expect(out.startsWith(head)).toBe(true);
    expect(out.endsWith(tail)).toBe(true);
    const middle = out.slice(head.length, out.length - tail.length);
    expect(middle).toContain("pear");
    expect(middle).not.toContain("apple");
    expect(middle.split("\n")).toHaveLength(4);
  });
});

describe("AC9: code blocks", () => {
  const CODE =
    '~~~python title="demo"\ndef f():   \n    return 1\n\n\nprint(f())\n~~~';
  const src = `Before *x*\n\n${CODE}\n\nAfter _y_\n`;

  it("an untouched ~~~ block with trailing spaces and inner blank lines is byte-identical", () => {
    const fx = makeLoadedEditor(src);
    fx.edit((d) => replaceWord(d, "Before", "Prior"));
    expect(fx.save()).toBe(src.replace("Before", "Prior"));
  });

  it("an edit inside the block re-serializes that block only", () => {
    const fx = makeLoadedEditor(src);
    fx.edit((d) => replaceWord(d, "return 1", "return 2"));
    const out = fx.save();
    expect(out.startsWith("Before *x*\n\n")).toBe(true);
    expect(out.endsWith("\n\nAfter _y_\n")).toBe(true);
    expect(out).toContain("return 2");
    expect(out).not.toContain("return 1");
    expect(out).toContain("print(f())");
  });
});

describe("AC17: size", () => {
  const N = 5000;
  const src =
    Array.from(
      { length: N },
      (_, i) => `Block ${i} with _style_ and *more*`,
    ).join("\n\n") + "\n";

  it("serializes only the changed block of a 5,000-block document", () => {
    const fx = makeLoadedEditor(src);
    expect((fx.editor.getJSON().content ?? []).length).toBeGreaterThanOrEqual(
      N,
    );
    fx.serializeCalls.length = 0;
    fx.edit((d) => replaceWord(d, "Block 2500 ", "Block X "));
    expect(textOf(fx.editor.getJSON())).toContain("Block X");
    const out = fx.save();
    const want = src.replace("Block 2500 ", "Block X ").split("\n");
    const got = out.split("\n");
    const differing = got.filter((l, i) => l !== want[i]).length;
    expect(differing + Math.abs(got.length - want.length)).toBe(0);
    expect(fx.serializeCalls.length).toBeLessThanOrEqual(3);
  });
});
