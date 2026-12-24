/** @jest-environment jsdom */
/**
 * Block properties card rules (blockPropertiesModel.ts) against the
 * production schema, and Markdown round trips of every edit the card makes:
 * a code block's info string and a callout's `> [!TYPE]` must serialize
 * exactly as before.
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
  CALLOUT_TYPE_OPTIONS,
  INITIAL_CARD_STATE,
  findBlockPropertiesTarget,
  findCardTarget,
  isCardVisible,
  nextCardState,
  selectionBarCovers,
  setCalloutType,
  setCodeBlockLanguage,
  type BlockPropertiesCardState,
} from "../../../webview/extensions/blockPropertiesModel";

const { schema, markdown } = productionMarkdownPipeline();

function stateFor(md: string): EditorState {
  const doc = PMNode.fromJSON(schema, markdown.parse(md));
  return EditorState.create({ schema, doc });
}

function serialize(state: EditorState): string {
  return markdown.serialize(state.doc.toJSON()).trim();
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

const CODE = "Intro\n\n```js\nconst a = 1;\n```\n\nOutro";
const CALLOUT = "Intro\n\n> [!NOTE]\n> Remember this.\n\nOutro";

describe("findBlockPropertiesTarget", () => {
  it("finds the code block holding the cursor", () => {
    const state = stateFor(CODE);
    const sel = TextSelection.create(state.doc, posOfText(state, "const") + 2);
    const target = findBlockPropertiesTarget(sel);
    expect(target?.kind).toBe("codeBlock");
    expect(target?.pos).toBe(posOfType(state, "codeBlock"));
  });

  it("finds a callout from a cursor in its paragraph", () => {
    const state = stateFor(CALLOUT);
    const sel = TextSelection.create(state.doc, posOfText(state, "Remember"));
    const target = findBlockPropertiesTarget(sel);
    expect(target?.kind).toBe("callout");
    expect(target?.node.attrs.alertType).toBe("NOTE");
  });

  it("finds a node-selected code block", () => {
    const state = stateFor(CODE);
    const sel = NodeSelection.create(state.doc, posOfType(state, "codeBlock"));
    expect(findBlockPropertiesTarget(sel)?.kind).toBe("codeBlock");
  });

  it("prefers the innermost block: a code block inside a callout", () => {
    const state = stateFor("> [!TIP]\n> Run:\n>\n> ```sh\n> npm test\n> ```");
    const sel = TextSelection.create(state.doc, posOfText(state, "npm") + 1);
    expect(findBlockPropertiesTarget(sel)?.kind).toBe("codeBlock");
  });

  it("ignores plain paragraphs, plain blockquotes and selections leaving the block", () => {
    const state = stateFor(`${CODE}\n\n> just a quote`);
    const para = TextSelection.create(state.doc, posOfText(state, "Intro") + 1);
    expect(findBlockPropertiesTarget(para)).toBeNull();
    const quote = TextSelection.create(state.doc, posOfText(state, "just") + 1);
    expect(findBlockPropertiesTarget(quote)).toBeNull();
    const across = TextSelection.create(
      state.doc,
      posOfText(state, "const"),
      posOfText(state, "Outro") + 2,
    );
    expect(findBlockPropertiesTarget(across)).toBeNull();
  });
});

describe("findCardTarget (the floating card is for callouts only)", () => {
  it("returns a callout from a cursor in its paragraph", () => {
    const state = stateFor(CALLOUT);
    const sel = TextSelection.create(state.doc, posOfText(state, "Remember"));
    expect(findCardTarget(sel)?.kind).toBe("callout");
  });

  it("returns null for a code block, so it never has a second panel", () => {
    const state = stateFor(CODE);
    const sel = TextSelection.create(state.doc, posOfText(state, "const") + 2);
    expect(findBlockPropertiesTarget(sel)?.kind).toBe("codeBlock");
    expect(findCardTarget(sel)).toBeNull();
    const node = NodeSelection.create(state.doc, posOfType(state, "codeBlock"));
    expect(findCardTarget(node)).toBeNull();
  });

  it("returns null for a code block inside a callout", () => {
    const state = stateFor("> [!TIP]\n> Run:\n>\n> ```sh\n> npm test\n> ```");
    const sel = TextSelection.create(state.doc, posOfText(state, "npm") + 1);
    expect(findCardTarget(sel)).toBeNull();
    const prose = TextSelection.create(state.doc, posOfText(state, "Run") + 1);
    expect(findCardTarget(prose)?.kind).toBe("callout");
  });
});

describe("card visibility", () => {
  const shown: BlockPropertiesCardState = {
    targetPos: 7,
    suppressed: false,
    dismissed: false,
  };
  const state = stateFor(CODE);
  const caret = TextSelection.create(state.doc, posOfText(state, "const") + 1);
  const opts = { editable: true, focused: true };

  it("shows for a target with a caret in a focused, editable editor", () => {
    expect(isCardVisible(shown, caret, opts)).toBe(true);
  });

  it("hides with no target, while typing, after Escape, read-only or unfocused", () => {
    expect(isCardVisible({ ...shown, targetPos: null }, caret, opts)).toBe(
      false,
    );
    expect(isCardVisible({ ...shown, suppressed: true }, caret, opts)).toBe(
      false,
    );
    expect(isCardVisible({ ...shown, dismissed: true }, caret, opts)).toBe(
      false,
    );
    expect(isCardVisible(shown, caret, { ...opts, editable: false })).toBe(
      false,
    );
    expect(isCardVisible(shown, caret, { ...opts, focused: false })).toBe(
      false,
    );
  });

  it("hides while the selection bar is up (a text range)", () => {
    const from = posOfText(state, "const");
    const range = TextSelection.create(state.doc, from, from + 5);
    expect(selectionBarCovers(range)).toBe(true);
    expect(isCardVisible(shown, range, opts)).toBe(false);
    const node = NodeSelection.create(state.doc, posOfType(state, "codeBlock"));
    expect(selectionBarCovers(node)).toBe(false);
  });
});

describe("nextCardState", () => {
  const base = { docChanged: false, selectionSet: true, meta: undefined };

  it("typing suppresses; moving the cursor in the block shows it again", () => {
    let s = nextCardState(INITIAL_CARD_STATE, { ...base, targetPos: 7 });
    expect(s).toEqual({ targetPos: 7, suppressed: false, dismissed: false });
    s = nextCardState(s, { ...base, docChanged: true, targetPos: 7 });
    expect(s.suppressed).toBe(true);
    s = nextCardState(s, { ...base, targetPos: 7 });
    expect(s.suppressed).toBe(false);
  });

  it("an edit from a card control keeps it up", () => {
    const s = nextCardState(
      { targetPos: 7, suppressed: false, dismissed: false },
      {
        docChanged: true,
        selectionSet: false,
        meta: { action: "keep" },
        targetPos: 7,
      },
    );
    expect(s.suppressed).toBe(false);
  });

  it("Escape dismisses until the cursor leaves the block or it is reopened", () => {
    let s = nextCardState(
      { targetPos: 7, suppressed: false, dismissed: false },
      { ...base, selectionSet: false, meta: { action: "close" }, targetPos: 7 },
    );
    expect(s.dismissed).toBe(true);
    s = nextCardState(s, { ...base, targetPos: 7 });
    expect(s.dismissed).toBe(true);
    s = nextCardState(s, { ...base, docChanged: true, targetPos: 7 });
    expect(s.dismissed).toBe(true);
    const reopened = nextCardState(s, {
      ...base,
      meta: { action: "open" },
      targetPos: 7,
    });
    expect(reopened).toEqual({
      targetPos: 7,
      suppressed: false,
      dismissed: false,
    });
    s = nextCardState(s, { ...base, targetPos: null });
    s = nextCardState(s, { ...base, targetPos: 7 });
    expect(s.dismissed).toBe(false);
  });
});

describe("edits and Markdown round trips", () => {
  it("parses and serializes code blocks and callouts unchanged", () => {
    expect(serialize(stateFor(CODE))).toBe(CODE);
    expect(serialize(stateFor(CALLOUT))).toBe(CALLOUT);
  });

  it("changing the language rewrites only the info string", () => {
    const start = stateFor(CODE);
    const pos = posOfType(start, "codeBlock");
    const { state, changed } = edit(start, (tr) =>
      setCodeBlockLanguage(tr, pos, "python"),
    );
    expect(changed).toBe(true);
    const md = serialize(state);
    expect(md).toBe("Intro\n\n```python\nconst a = 1;\n```\n\nOutro");
    expect(serialize(stateFor(md))).toBe(md);
  });

  it("None clears the info string; setting the same language is a no-op", () => {
    const start = stateFor(CODE);
    const pos = posOfType(start, "codeBlock");
    const cleared = edit(start, (tr) => setCodeBlockLanguage(tr, pos, ""));
    expect(serialize(cleared.state)).toBe(
      "Intro\n\n```\nconst a = 1;\n```\n\nOutro",
    );
    expect(cleared.state.doc.nodeAt(pos)?.attrs.language).toBeNull();
    const same = edit(start, (tr) => setCodeBlockLanguage(tr, pos, "js"));
    expect(same.changed).toBe(false);
  });

  it.each(CALLOUT_TYPE_OPTIONS.map((o) => o.value))(
    "changing the callout type writes > [!%s]",
    (type) => {
      const start = stateFor(CALLOUT);
      const pos = posOfType(start, "githubAlert");
      const { state } = edit(start, (tr) => setCalloutType(tr, pos, type));
      const md = serialize(state);
      expect(md).toBe(`Intro\n\n> [!${type}]\n> Remember this.\n\nOutro`);
      expect(serialize(stateFor(md))).toBe(md);
    },
  );

  it("edits refuse the wrong node type", () => {
    const start = stateFor(CODE);
    const para = 0;
    expect(
      edit(start, (tr) => setCodeBlockLanguage(tr, para, "go")).changed,
    ).toBe(false);
    expect(edit(start, (tr) => setCalloutType(tr, para, "TIP")).changed).toBe(
      false,
    );
  });
});
