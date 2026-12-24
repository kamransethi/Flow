/**
 * Regression coverage for the spell-check extension's decoration delivery.
 *
 * Spell-check results arrive asynchronously from the extension host. The
 * decoration manager must rebuild when that result transaction is dispatched.
 */

const mockInline = jest.fn(() => ({}));
let extensionConfig: Record<string, unknown> = {};
let pluginSpec: Record<string, unknown> = {};

jest.mock("@tiptap/core", () => ({
  Decoration: { Inline: mockInline },
  Extension: {
    create: jest.fn((config: Record<string, unknown>) => {
      extensionConfig = config;
      const addPlugins = config.addProseMirrorPlugins as
        (() => Array<{ spec: Record<string, unknown> }>) | undefined;
      pluginSpec = addPlugins?.call({})[0]?.spec ?? {};
      return { name: config.name, _config: config };
    }),
  },
}));

jest.mock("@tiptap/pm/state", () => ({
  Plugin: class {
    constructor(public spec: Record<string, unknown>) {}
  },
}));

jest.mock("@shared/messageTypes", () => ({
  MessageType: { SPELL_CHECK_REQUEST: "SPELL_CHECK_REQUEST" },
  postTypedMessage: jest.fn(),
}));

jest.mock("../../webview/utils/debounce", () => ({
  debounce: jest.fn((fn: () => void) =>
    Object.assign(() => fn(), { cancel: jest.fn() }),
  ),
}));

import { Decoration } from "@tiptap/core";
import { postTypedMessage } from "@shared/messageTypes";
import {
  SpellCheck,
  getSpellSuggestions,
  handleSpellCheckResults,
  scheduleSpellCheck,
  setSpellCheckEnabled,
} from "../../webview/extensions/spellCheck";

type NodeStub = {
  text?: string;
  marks?: Array<{ type: { name: string } }>;
  type?: { name: string };
};

function makeDoc(nodes: NodeStub[]) {
  return {
    descendants: (
      callback: (node: Record<string, unknown>, pos: number) => void,
    ) => {
      let pos = 1;
      for (const node of nodes) {
        callback(
          {
            isText: node.text !== undefined,
            text: node.text ?? "",
            marks: node.marks ?? [],
            type: node.type ?? { name: "paragraph" },
          },
          pos,
        );
        pos += (node.text?.length ?? 0) + 2;
      }
    },
  };
}

describe("SpellCheck", () => {
  afterEach(() => {
    setSpellCheckEnabled(true);
    jest.clearAllMocks();
  });

  it("registers a decoration specification instead of a decoration-state plugin", () => {
    expect(SpellCheck.name).toBe("spellCheck");
    expect(extensionConfig.addDecorations).toEqual(expect.any(Function));
    expect(pluginSpec.state).toBeUndefined();
  });

  it("rebuilds decorations from asynchronously delivered spell-check results", () => {
    handleSpellCheckResults([
      { from: 10, to: 16, word: "teh", suggestions: ["the"] },
    ]);
    const addDecorations = extensionConfig.addDecorations as () => {
      create: (props: { state: { doc: unknown } }) => unknown[];
    };

    const decorations = addDecorations().create({ state: { doc: {} } });

    expect(decorations).toHaveLength(1);
    expect(Decoration.Inline).toHaveBeenCalledWith(
      10,
      16,
      expect.objectContaining({ "data-spell-word": "teh" }),
    );
  });

  it("recomputes only after content changes or spell-check result delivery", () => {
    const addDecorations = extensionConfig.addDecorations as () => {
      shouldUpdate: (props: {
        tr: { docChanged: boolean; getMeta: (name: string) => unknown };
      }) => boolean;
    };
    const shouldUpdate = addDecorations().shouldUpdate;

    expect(
      shouldUpdate({ tr: { docChanged: false, getMeta: () => undefined } }),
    ).toBe(false);
    expect(
      shouldUpdate({ tr: { docChanged: true, getMeta: () => undefined } }),
    ).toBe(true);
    expect(
      shouldUpdate({
        tr: {
          docChanged: false,
          getMeta: (name) => name === "spellcheck:apply",
        },
      }),
    ).toBe(true);
  });

  it("updates suggestions when results arrive", () => {
    handleSpellCheckResults([
      { from: 1, to: 4, word: "teh", suggestions: ["the"] },
    ]);

    expect(getSpellSuggestions("teh")).toEqual(["the"]);
  });

  it("sends only eligible text segments to the spell-check host", () => {
    setSpellCheckEnabled(false);
    const onCreate = extensionConfig.onCreate as () => void;
    onCreate.call({
      editor: {
        state: {
          doc: makeDoc([
            { text: "ordinary text" },
            { text: "const x = 1", marks: [{ type: { name: "code" } }] },
          ]),
        },
      },
    });
    setSpellCheckEnabled(true);

    expect(postTypedMessage).toHaveBeenCalledWith(
      "SPELL_CHECK_REQUEST",
      expect.objectContaining({
        segments: [expect.objectContaining({ text: "ordinary text" })],
      }),
    );
  });

  it("can schedule a check before the editor is initialized", () => {
    expect(() => scheduleSpellCheck()).not.toThrow();
  });
});
