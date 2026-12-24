/** The `[[` picker offers every indexed note and attachment. */
import { pickerNotes } from "../../../webview/extensions/WikilinkSuggestion";
import { buildNoteIndex, resolveNote } from "../../../shared/noteResolution";
import type { WikilinkNote } from "../../../shared/types/wikilink";

const note = (fsPath: string): WikilinkNote => ({
  identifier: fsPath,
  title: fsPath,
  fsPath,
  aliases: [],
  sections: [],
});

describe("wikilink picker note list", () => {
  it("includes attachments and images as well as Markdown notes", () => {
    const all = ["a.md", "B.MARKDOWN", "data.xlsx", "t.csv", "image.png"].map(
      note,
    );
    expect(pickerNotes(all).map((n) => n.fsPath)).toEqual([
      "a.md",
      "B.MARKDOWN",
      "data.xlsx",
      "t.csv",
      "image.png",
    ]);
  });

  it("a typed [[data.xlsx]] still resolves from the full index", () => {
    const index = buildNoteIndex([
      { path: "sheets/data.xlsx", title: "data" },
      { path: "a.md", title: "A" },
    ]);
    expect(resolveNote(index, "data.xlsx").path).toBe("sheets/data.xlsx");
  });
});
