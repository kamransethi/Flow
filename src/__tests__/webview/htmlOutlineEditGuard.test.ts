/**
 * Spec 163: the pure helpers the slide-typing bridge is handed: what to do
 * with an `InputEvent`, and how a run splits into its spaces and its text.
 */
import {
  htmlOutlineEditGuard as guard,
  htmlOutlineRunParts as parts,
} from "../../shared/htmlOutlinePreviewEdit";

describe("htmlOutlineEditGuard", () => {
  it.each([
    "insertText",
    "insertReplacementText",
    "insertCompositionText",
    "deleteContentBackward",
    "deleteContentForward",
    "deleteWordBackward",
    "deleteWordForward",
    "deleteSoftLineBackward",
    "deleteByCut",
  ])("lets the browser do %s (the box holds one text only)", (type) => {
    expect(guard(type, false)).toBe("allow");
  });

  it("rewrites paste as plain text", () => {
    expect(guard("insertFromPaste", false)).toBe("plain");
    expect(guard("insertFromPaste", true)).toBe("plain");
  });

  it("turns Enter into a newline only in multiline text", () => {
    expect(guard("insertParagraph", true)).toBe("newline");
    expect(guard("insertLineBreak", true)).toBe("newline");
    expect(guard("insertParagraph", false)).toBe("block");
    expect(guard("insertLineBreak", false)).toBe("block");
  });

  it.each([
    "formatBold",
    "formatItalic",
    "insertFromDrop",
    "deleteByDrag",
    "historyUndo",
    "historyRedo",
    "insertOrderedList",
  ])("blocks %s", (type) => {
    expect(guard(type, true)).toBe("block");
  });
});

describe("htmlOutlineRunParts", () => {
  it("keeps the spaces around a run out of its text", () => {
    expect(parts(" Drag the ", false)).toEqual([" ", "Drag the", " "]);
    expect(parts("\n    Hello\n  ", false)).toEqual([
      "\n    ",
      "Hello",
      "\n  ",
    ]);
    expect(parts("width", false)).toEqual(["", "width", ""]);
  });

  it("keeps inner spacing as written", () => {
    expect(parts("  a  b ", false)).toEqual(["  ", "a  b", " "]);
  });

  it("does not split preformatted text", () => {
    expect(parts("  a\nb  ", true)).toEqual(["", "  a\nb  ", ""]);
  });

  it("puts a blank run in the text, not the spaces", () => {
    expect(parts("   ", false)).toEqual(["", "   ", ""]);
  });
});
