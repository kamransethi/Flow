/**
 * Spec 158: the outline panel's pending-edit bookkeeping.
 */
import type { HtmlOutline } from "../../shared/htmlOutline";
import {
  normalizeFieldText,
  OutlineSync,
  type OutlineEditBatch,
} from "../../webview/html-outline-panel/outlineSync";

function outline(texts: string[], multiline = false): HtmlOutline {
  return {
    fieldCount: texts.length,
    groups: [
      {
        id: 0,
        kind: "page",
        title: "Page",
        anchor: -1,
        blocks: texts.map((text, id) => ({
          label: "Paragraph",
          fields: [{ id, text, multiline }],
        })),
      },
    ],
  };
}

function setup() {
  const sent: OutlineEditBatch[] = [];
  let t = 1000;
  const sync = new OutlineSync(
    (b) => sent.push(b),
    () => t,
  );
  return { sync, sent, advance: (ms: number) => (t += ms) };
}

describe("OutlineSync", () => {
  it("sends pending values against the file's text and waits for the answer", () => {
    const { sync, sent } = setup();
    sync.load(outline(["One", "Two"]), 3);
    sync.input(0, "Uno");
    expect(sync.flush()).toBe(true);
    expect(sent).toEqual([
      { version: 3, edits: [{ id: 0, before: "One", after: "Uno" }] },
    ]);
    sync.input(0, "Uno!");
    expect(sync.flush()).toBe(false);
    sync.load(outline(["Uno", "Two"]), 4);
    expect(sync.value(0)).toBe("Uno!");
    expect(sync.flush()).toBe(true);
    expect(sent[1]).toEqual({
      version: 4,
      edits: [{ id: 0, before: "Uno", after: "Uno!" }],
    });
  });

  it("keeps a trailing space the user just typed when the host echoes the trimmed text", () => {
    const { sync } = setup();
    sync.load(outline(["Hello"]), 1);
    sync.input(0, "Hello ");
    sync.flush();
    sync.load(outline(["Hello"]), 2);
    expect(sync.value(0)).toBe("Hello ");
    expect(sync.hasPending()).toBe(false);
    sync.input(0, "Hello w");
    expect(sync.hasPending()).toBe(true);
    sync.release(0);
    sync.flush();
    sync.load(outline(["Hello w"]), 3);
    expect(sync.value(0)).toBe("Hello w");
  });

  it("clears a pending value once the file matches it, whitespace normalised", () => {
    const { sync } = setup();
    sync.load(outline(["a"]), 1);
    sync.input(0, " b  c ");
    sync.flush();
    sync.release(0);
    sync.load(outline(["b c"]), 2);
    expect(sync.hasPending()).toBe(false);
    expect(sync.value(0)).toBe("b c");
  });

  it("never sends an emptied field; leaving it empty puts the file's text back", () => {
    const { sync, sent } = setup();
    sync.load(outline(["One"]), 1);
    sync.input(0, "  ");
    expect(sync.flush()).toBe(false);
    expect(sync.flush()).toBe(false);
    expect(sync.hasPending()).toBe(false);
    expect(sync.release(0)).toBe(true);
    expect(sync.value(0)).toBe("One");
    expect(sent).toHaveLength(0);
  });

  it("release reports no revert for a field that still has text", () => {
    const { sync } = setup();
    sync.load(outline(["One"]), 1);
    sync.input(0, "Two");
    expect(sync.release(0)).toBe(false);
    expect(sync.value(0)).toBe("Two");
  });

  it("drops pending values when the host refused the edit", () => {
    const { sync } = setup();
    sync.load(outline(["One"]), 1);
    sync.input(0, "Uno");
    sync.flush();
    sync.load(
      outline(["Changed elsewhere"]),
      2,
      "Your last change was not applied.",
    );
    expect(sync.value(0)).toBe("Changed elsewhere");
  });

  it("reports which file texts changed, skipping fields with pending values", () => {
    const { sync } = setup();
    sync.load(outline(["A", "B", "C"]), 1);
    sync.input(2, "typing");
    expect(sync.load(outline(["A", "B2", "C2"]), 2)).toEqual([
      { id: 1, text: "B2" },
    ]);
  });

  it("stops waiting for an answer that never comes", () => {
    const { sync, advance } = setup();
    sync.load(outline(["One"]), 1);
    sync.input(0, "Uno");
    sync.flush();
    sync.input(0, "Uno!");
    expect(sync.flush()).toBe(false);
    advance(5000);
    expect(sync.flush()).toBe(true);
  });

  it("normalises like the host", () => {
    expect(normalizeFieldText("  a \n b ", false)).toBe("a b");
    expect(normalizeFieldText("a\r\nb", true)).toBe("a\nb");
  });
});
