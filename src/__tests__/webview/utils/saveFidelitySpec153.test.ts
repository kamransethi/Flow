/** @jest-environment jsdom */

/**
 * Spec 153 package A (A1-A5): the save path keeps untouched content byte for
 * byte. Loaded through the production load path with raw HTML preserved.
 */

import { makeLoadedEditor, replaceWord } from "../../helpers/sourceMapEditor";

const FIXTURE = [
  "<details><summary>More</summary>",
  "",
  "Hidden body.",
  "",
  "</details>",
  "",
  "An <abbr>HTML</abbr> abbreviation here.",
  "",
  "<!-- keep this comment -->",
  "",
  "See [the ref][r1] for more.",
  "",
  "[r1]: https://example.com/one",
  "",
  "* star bullet",
  "* second bullet",
  "",
  "Setext heading",
  "==============",
  "",
  "Edit target paragraph.",
  "",
  "Late [ref two][r2] use.",
  "",
  "[r2]: https://example.com/two",
  "",
].join("\n");

function editedSave(
  source: string,
  from: string,
  to: string,
  compression: Record<string, unknown> = {},
): string {
  const fx = makeLoadedEditor(source);
  fx.edit((doc) => replaceWord(doc, from, to));
  return fx.save(compression);
}

describe("A1/A2: untouched unknown HTML and reference links survive an edit", () => {
  it("saves the fixture unchanged with no edit", () => {
    expect(makeLoadedEditor(FIXTURE).save()).toBe(FIXTURE);
  });

  it("changes only the edited word", () => {
    expect(editedSave(FIXTURE, "target", "goal")).toBe(
      FIXTURE.replace("target", "goal"),
    );
  });

  it("handles a definition before its first use", () => {
    const md = "[r]: https://example.com\n\nUse [it][r] now.\n\nEdit me.\n";
    expect(editedSave(md, "Edit", "Changed")).toBe(
      md.replace("Edit", "Changed"),
    );
  });

  it("handles a definition far after its use", () => {
    const filler = Array.from({ length: 30 }, (_, i) => `Para ${i}.`).join(
      "\n\n",
    );
    const md = `Use [it][r] now.\n\n${filler}\n\n[r]: https://example.com\n`;
    expect(editedSave(md, "Para 3.", "Para three.")).toBe(
      md.replace("Para 3.", "Para three."),
    );
  });
});

describe("a body starting with a horizontal rule", () => {
  it("still splices untouched blocks", () => {
    const md = "---\n\n<span>x</span> text\n\n* star\n\nEdit me.\n";
    expect(editedSave(md, "Edit", "Changed")).toBe(
      md.replace("Edit", "Changed"),
    );
  });
});

describe("A3: the final newline survives compression saves", () => {
  it.each([["compressTables"], ["trimBlankLines"]])(
    "keeps a trailing newline with %s",
    (flag) => {
      const out = editedSave("One.\n\nTwo word.\n", "word", "term", {
        [flag]: true,
      });
      expect(out.endsWith("\n")).toBe(true);
      expect(out).toContain("Two term.");
    },
  );

  it("adds none when the source had none", () => {
    const out = editedSave("One.\n\nTwo word.", "word", "term", {
      compressTables: true,
    });
    expect(out.endsWith("\n")).toBe(false);
  });
});

describe("A4: a block with text that serializes to nothing aborts the save", () => {
  it("throws instead of dropping the block", () => {
    const fx = makeLoadedEditor("Keep me.\n\n> quote text\n");
    const original = fx.editor.markdown.serialize;
    fx.editor.markdown.serialize = (json) =>
      json.content?.[0]?.type === "blockquote" ? "" : original(json);
    fx.edit((doc) => replaceWord(doc, "quote", "cite"));
    expect(() => fx.save()).toThrow();
  });
});
