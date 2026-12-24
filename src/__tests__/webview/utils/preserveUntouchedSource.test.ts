/** @jest-environment jsdom */

/**
 * Spec 146 AC 1, 2, 3, 10 (webview side), 15, 16: the save path writes
 * untouched top-level blocks back as their original source slice, so a
 * one-word edit changes only that word. Everything runs through the REAL
 * `getEditorMarkdownForSync`, with the document loaded through the production
 * load path (see helpers/sourceMapEditor.ts).
 */

import fs from "fs";
import path from "path";
import { makeLoadedEditor, replaceWord } from "../../helpers/sourceMapEditor";
import { hashString } from "../../../webview/core/editorUtils";

const FIXTURE = fs.readFileSync(
  path.join(
    __dirname,
    "../../fixtures/preserve-untouched-source/mixed-large.md",
  ),
  "utf8",
);

function editedSave(source: string, from: string, to: string): string {
  const fx = makeLoadedEditor(source);
  fx.edit((doc) => replaceWord(doc, from, to));
  return fx.save();
}

/** Count of lines that differ position by position, plus the length delta. */
function changedLineCount(a: string, b: string): number {
  const x = a.split("\n");
  const y = b.split("\n");
  let n = Math.abs(x.length - y.length);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) n++;
  return n;
}

describe("fixture sanity", () => {
  it("is a mixed document with the styles the serializer normalises", () => {
    expect(FIXTURE).toContain("* star bullet one");
    expect(FIXTURE).toContain("_underscore emphasis_");
    expect(FIXTURE).toContain("=====");
    expect(FIXTURE).toContain("~~~python");
    expect(FIXTURE.endsWith("\n")).toBe(true);
  });

  it("a one-word edit reaches the saved text (the edit helper works)", () => {
    expect(editedSave(FIXTURE, "quick", "slow")).toContain(
      "The slow brown fox",
    );
  });
});

describe("AC3: no edit, no change", () => {
  it("saves the large mixed fixture exactly as loaded", () => {
    expect(makeLoadedEditor(FIXTURE).save()).toBe(FIXTURE);
  });

  it.each([
    ["star bullets", "* one\n* two\n"],
    ["underscore emphasis", "An _emph_ and a *star* word\n"],
    ["setext heading", "Heading\n=======\n\nBody\n"],
    ["ATX heading with closing hashes", "## Heading ##\n\nBody\n"],
    ["odd spacing", "A  paragraph   with   gaps\n"],
    ["no trailing newline", "last line without newline"],
    ["extra trailing newlines", "text\n\n\n"],
    ["three blank lines between blocks", "one\n\n\n\ntwo\n"],
  ])("keeps %s as written", (_name, md) => {
    expect(makeLoadedEditor(md).save()).toBe(md);
  });
});

describe("AC1 and AC2: a one-word edit changes only that word", () => {
  it("every byte outside the edited paragraph is identical", () => {
    const out = editedSave(FIXTURE, "quick", "slow");
    expect(out).toBe(FIXTURE.replace("quick", "slow"));
  });

  it("a line diff against the original shows exactly one changed line", () => {
    const out = editedSave(FIXTURE, "quick", "slow");
    expect(changedLineCount(FIXTURE, out)).toBe(1);
  });

  it("an edit in the last block leaves the head untouched", () => {
    const out = editedSave(FIXTURE, "Closing paragraph", "Final paragraph");
    expect(out).toBe(FIXTURE.replace("Closing paragraph", "Final paragraph"));
  });

  it("an edit in the first block (setext heading) leaves the tail untouched", () => {
    const out = editedSave(FIXTURE, "Title in", "Heading in");
    const tailStart = FIXTURE.indexOf("Intro with");
    expect(out.endsWith(FIXTURE.slice(tailStart))).toBe(true);
    expect(out).toContain("Heading in setext style");
  });

  it("an edit in a prose block keeps the following blocks and its own escapes intact", () => {
    const out = editedSave(FIXTURE, "double underscore", "double asterisk");
    const tailStart = FIXTURE.indexOf("The quick brown fox");
    expect(out.endsWith(FIXTURE.slice(tailStart))).toBe(true);
    expect(out).toContain("snake_case_word, a < b, AT&T");
    expect(out).toContain("[x] brackets");
  });

  it("an edit in a list item re-serializes only that list", () => {
    const out = editedSave(FIXTURE, "star bullet two", "star bullet 2");
    const before = FIXTURE.slice(0, FIXTURE.indexOf("* star bullet one"));
    const after = FIXTURE.slice(FIXTURE.indexOf("1. all ones"));
    expect(out.startsWith(before)).toBe(true);
    expect(out.endsWith(after)).toBe(true);
    expect(out).toContain("star bullet 2");
  });

  it("an edit in a blockquote does not touch the alert next to it", () => {
    const out = editedSave(FIXTURE, "quote line one", "quote line uno");
    const after = FIXTURE.slice(FIXTURE.indexOf("> [!NOTE]"));
    expect(out.endsWith(after)).toBe(true);
    expect(out.startsWith(FIXTURE.slice(0, FIXTURE.indexOf("> quote")))).toBe(
      true,
    );
  });

  it("untouched mermaid, raw HTML, image, wikilinks and rule survive an earlier edit", () => {
    const out = editedSave(FIXTURE, "quick", "slow");
    for (const slice of [
      "```mermaid\ngraph TD\n  A --> B\n```",
      '<div class="raw">\n  <b>raw   html</b>\n</div>',
      '![alt text](images/a.png "a title")',
      "See [[wiki-page]] and [[other-page|an alias]].",
      "\n\n***\n\n",
    ]) {
      expect(out).toContain(slice);
    }
  });
});

describe("AC10 (webview side): CRLF files", () => {
  const crlf = FIXTURE.replace(/\n/g, "\r\n");
  const lf = crlf.replace(/\r\n/g, "\n");

  it("the LF baseline of a CRLF file saves back unchanged", () => {
    expect(makeLoadedEditor(lf).save()).toBe(lf);
  });

  it("a one-word edit on the LF baseline equals the CRLF original plus that word once converted", () => {
    const out = editedSave(lf, "quick", "slow");
    expect(out.replace(/\n/g, "\r\n")).toBe(crlf.replace("quick", "slow"));
  });

  it("a CRLF baseline loaded as is changes nothing but the edit", () => {
    const out = editedSave(crlf, "quick", "slow");
    expect(out.replace(/\r\n/g, "\n")).toBe(FIXTURE.replace("quick", "slow"));
  });
});

describe("AC15: the round trip is stable", () => {
  it("open, edit one word, save, reopen, save: zero diff on the second save", () => {
    const first = editedSave(FIXTURE, "quick", "slow");
    expect(first).toBe(FIXTURE.replace("quick", "slow"));
    expect(makeLoadedEditor(first).save()).toBe(first);
  });

  it("an unedited save hashes the same as the loaded text, every time", () => {
    const fx = makeLoadedEditor(FIXTURE);
    expect(hashString(fx.save())).toBe(hashString(FIXTURE));
    expect(hashString(fx.save())).toBe(hashString(fx.save()));
  });
});

describe("AC16: a reload rebuilds the map", () => {
  it("loading new text into the same editor makes it the baseline", () => {
    const fx = makeLoadedEditor(FIXTURE);
    fx.edit((doc) => replaceWord(doc, "quick", "slow"));
    const external = "* changed on disk\n* second\n\nTail _para_\n";
    fx.reload(external);
    expect(fx.save()).toBe(external);
    fx.edit((doc) => replaceWord(doc, "Tail", "End"));
    expect(fx.save()).toBe(external.replace("Tail", "End"));
  });
});
