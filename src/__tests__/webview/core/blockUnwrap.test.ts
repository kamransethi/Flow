/** @jest-environment jsdom */
/**
 * Unwrapping a callout and turning a code block into paragraphs
 * (core/blockUnwrap.ts), shared by the `alert.remove` / `codeBlock.remove`
 * commands and the block properties card (spec 127 L3). Round trips use the
 * production schema and Markdown pipeline: the Markdown after the edit must
 * equal the Markdown of the same content written as plain blocks.
 */
import { Node as PMNode } from "@tiptap/pm/model";
import {
  EditorState,
  NodeSelection,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import { productionMarkdownPipeline } from "../../helpers/productionSchema";
import {
  codeBlockToParagraphsAt,
  findEnclosingBlock,
  unwrapCalloutAt,
} from "../../../webview/core/blockUnwrap";

const { schema, markdown } = productionMarkdownPipeline();

function stateFor(md: string): EditorState {
  const doc = PMNode.fromJSON(schema, markdown.parse(md));
  return EditorState.create({ schema, doc });
}

function serialize(state: EditorState): string {
  return markdown.serialize(state.doc.toJSON()).trim();
}

/** Markdown of `md` after one parse/serialize: the "plain content" baseline. */
function canonical(md: string): string {
  return serialize(stateFor(md));
}

function posOfType(state: EditorState, type: string): number {
  let found = -1;
  state.doc.descendants((node, pos) => {
    if (found === -1 && node.type.name === type) found = pos;
    return found === -1;
  });
  return found;
}

function posOfText(state: EditorState, text: string): number {
  let found = -1;
  state.doc.descendants((node, pos) => {
    if (found === -1 && node.isText && node.text?.includes(text)) {
      found = pos + node.text.indexOf(text);
    }
    return found === -1;
  });
  return found;
}

function edit(
  state: EditorState,
  change: (tr: Transaction) => boolean,
): { state: EditorState; changed: boolean } {
  const tr = state.tr;
  const changed = change(tr);
  return { state: state.apply(tr), changed };
}

describe("unwrapCalloutAt", () => {
  it.each([
    [
      "one paragraph",
      "Intro\n\n> [!NOTE]\n> Remember this.\n\nOutro",
      "Intro\n\nRemember this.\n\nOutro",
    ],
    [
      "paragraphs, a list and a code block",
      "Intro\n\n> [!WARNING]\n> First.\n>\n> - one\n> - two\n>\n> ```sh\n> npm test\n> ```\n\nOutro",
      "Intro\n\nFirst.\n\n- one\n- two\n\n```sh\nnpm test\n```\n\nOutro",
    ],
    [
      "inline formatting",
      "> [!TIP]\n> Use **bold** and `code`.",
      "Use **bold** and `code`.",
    ],
  ])("keeps the content as plain blocks: %s", (_name, md, plain) => {
    const start = stateFor(md);
    const { state, changed } = edit(start, (tr) =>
      unwrapCalloutAt(tr, posOfType(start, "githubAlert")),
    );
    expect(changed).toBe(true);
    expect(posOfType(state, "githubAlert")).toBe(-1);
    const out = serialize(state);
    expect(out).toBe(canonical(plain));
    expect(serialize(stateFor(out))).toBe(out);
  });

  it("keeps the cursor on the same text", () => {
    const start = stateFor("> [!NOTE]\n> Remember this.");
    const at = posOfText(start, "member");
    const withCaret = start.apply(
      start.tr.setSelection(TextSelection.create(start.doc, at)),
    );
    const { state } = edit(withCaret, (tr) => unwrapCalloutAt(tr, 0));
    const { $from } = state.selection;
    expect($from.parent.textContent).toBe("Remember this.");
    expect($from.parentOffset).toBe("Re".length);
  });

  it("refuses anything that is not a callout", () => {
    const start = stateFor("Intro\n\n> just a quote");
    expect(edit(start, (tr) => unwrapCalloutAt(tr, 0)).changed).toBe(false);
    expect(
      edit(start, (tr) => unwrapCalloutAt(tr, posOfType(start, "blockquote")))
        .changed,
    ).toBe(false);
  });
});

describe("codeBlockToParagraphsAt", () => {
  it.each([
    [
      "one line",
      "Intro\n\n```js\nconst a = 1;\n```\n\nOutro",
      "Intro\n\nconst a = 1;\n\nOutro",
    ],
    [
      "several lines, blank lines and indentation",
      "```\nfirst line\n\n  indented line   \nlast\n```",
      "first line\n\nindented line\n\nlast",
    ],
  ])("one paragraph per non-blank line: %s", (_name, md, plain) => {
    const start = stateFor(md);
    const { state, changed } = edit(start, (tr) =>
      codeBlockToParagraphsAt(tr, posOfType(start, "codeBlock")),
    );
    expect(changed).toBe(true);
    expect(posOfType(state, "codeBlock")).toBe(-1);
    const out = serialize(state);
    expect(out).toBe(canonical(plain));
    expect(serialize(stateFor(out))).toBe(out);
  });

  it("an empty code block becomes one empty paragraph", () => {
    const start = stateFor("Intro\n\n```\n```\n\nOutro");
    const { state } = edit(start, (tr) =>
      codeBlockToParagraphsAt(tr, posOfType(start, "codeBlock")),
    );
    expect(() => state.doc.check()).not.toThrow();
    expect(state.doc.childCount).toBe(3);
    expect(state.doc.child(1).type.name).toBe("paragraph");
    expect(state.doc.child(1).content.size).toBe(0);
  });

  it("works for a code block inside a callout", () => {
    const start = stateFor("> [!TIP]\n> Run:\n>\n> ```sh\n> npm test\n> ```");
    const { state } = edit(start, (tr) =>
      codeBlockToParagraphsAt(tr, posOfType(start, "codeBlock")),
    );
    expect(serialize(state)).toBe(canonical("> [!TIP]\n> Run:\n>\n> npm test"));
  });

  it("puts the cursor on the line it was on", () => {
    const start = stateFor("```\nalpha\nbeta\n```");
    const at = posOfText(start, "beta") + 2;
    const withCaret = start.apply(
      start.tr.setSelection(TextSelection.create(start.doc, at)),
    );
    const { state } = edit(withCaret, (tr) => codeBlockToParagraphsAt(tr, 0));
    expect(state.selection.$from.parent.textContent).toBe("beta");
    expect(state.selection.$from.parentOffset).toBe(2);
  });

  it("refuses anything that is not a code block", () => {
    const start = stateFor("Intro");
    expect(edit(start, (tr) => codeBlockToParagraphsAt(tr, 0)).changed).toBe(
      false,
    );
  });
});

describe("findEnclosingBlock", () => {
  it("finds the innermost block of a type around the selection or node-selected", () => {
    const state = stateFor("> [!TIP]\n> Run:\n>\n> ```sh\n> npm test\n> ```");
    const caret = TextSelection.create(state.doc, posOfText(state, "npm") + 1);
    expect(findEnclosingBlock(caret, "codeBlock")?.pos).toBe(
      posOfType(state, "codeBlock"),
    );
    expect(findEnclosingBlock(caret, "githubAlert")?.pos).toBe(0);
    const node = NodeSelection.create(state.doc, 0);
    expect(findEnclosingBlock(node, "githubAlert")?.pos).toBe(0);
    expect(findEnclosingBlock(node, "codeBlock")).toBeNull();
  });
});
