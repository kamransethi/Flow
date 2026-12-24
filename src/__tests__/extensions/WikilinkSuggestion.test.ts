/**
 * Tests for WikilinkSuggestion.ts
 *
 * Covers:
 *   - setWikilinkSuggestionNotes  (populates the module-level noteCache)
 *   - filterNotes / buildItems     (accessed via the items() function captured
 *                                   from the Suggestion call)
 *   - noteToSuggestionItem         (shape of SuggestionItem returned from items)
 *   - command callback             (insert wikilink node)
 *
 * Strategy: mock @tiptap/core to immediately call addProseMirrorPlugins, which
 * triggers the Suggestion() call.  The Suggestion mock (from moduleNameMapper)
 * is jest.fn(() => []) so we can read .mock.calls[0][0] to get the config.
 */

// ── Mocks ─────────────────────────────────────────────────────────────────────

jest.mock("@tiptap/core", () => ({
  Extension: {
    create: jest.fn((config: Record<string, any>) => {
      // Immediately invoke addProseMirrorPlugins so Suggestion() is called at
      // module import time, making its config inspectable in tests.
      config.addProseMirrorPlugins?.call({ editor: {} });
      return { name: config.name as string, _config: config };
    }),
  },
}));

jest.mock("../../webview/extensions/WikilinkNode", () => ({
  getIsBroken: jest.fn(() => false),
}));

// SuggestionList is only exercised inside render() callbacks which need a live
// DOM pointer; rendering is covered by Playwright.
jest.mock("../../webview/components/SuggestionList", () => ({
  SuggestionList: jest.fn().mockImplementation(() => ({
    mount: jest.fn(),
    update: jest.fn(),
    handleKeyDown: jest.fn(() => false),
    destroy: jest.fn(),
  })),
}));

// foam-integration only provides the WikilinkNote type — no runtime behaviour
jest.mock("../../features/flow/foamIntegration", () => ({}));

// ── Imports (after mocks) ─────────────────────────────────────────────────────

import { Suggestion } from "@tiptap/suggestion";
import {
  WikilinkSuggestion,
  setWikilinkSuggestionNotes,
} from "../../webview/extensions/WikilinkSuggestion";

// ── Helpers ───────────────────────────────────────────────────────────────────

interface WikilinkNote {
  identifier: string;
  title: string;
  fsPath: string;
  aliases: string[];
  blocks?: string[];
  label?: string;
  sections: Array<{ label: string; level: number }>;
}

function note(
  identifier: string,
  title: string,
  opts: Partial<WikilinkNote> = {},
): WikilinkNote {
  return {
    identifier,
    title,
    fsPath: `/vault/${identifier}.md`,
    aliases: [],
    sections: [],
    ...opts,
  };
}

// Retrieve the config object passed to Suggestion() when the module was loaded

const suggestionConfig = (Suggestion as jest.Mock).mock.calls[0][0] as Record<
  string,
  any
>;
const itemsFn = suggestionConfig.items as (args: {
  query: string;
}) => WikilinkNote[];

// ── Extension identity ────────────────────────────────────────────────────────

describe("WikilinkSuggestion — identity", () => {
  it("has the correct name", () => {
    expect((WikilinkSuggestion as any).name).toBe("wikilinkSuggestion");
  });

  it("Suggestion was configured at module load time", () => {
    // suggestionConfig is captured from mock.calls[0][0] at import time,
    // before jest.clearAllMocks() runs in beforeEach.
    expect(suggestionConfig).toBeDefined();
  });

  it("Suggestion config has char [[ with allowSpaces", () => {
    expect(suggestionConfig.char).toBe("[[");
    expect(suggestionConfig.allowSpaces).toBe(true);
  });
});

// ── setWikilinkSuggestionNotes ────────────────────────────────────────────────

describe("setWikilinkSuggestionNotes", () => {
  afterEach(() => {
    setWikilinkSuggestionNotes([]); // reset cache
  });

  it("populates cache — empty query returns up to 15 notes", () => {
    const notes = Array.from({ length: 20 }, (_, i) =>
      note(`note-${i}`, `Note ${i}`),
    );
    setWikilinkSuggestionNotes(notes);
    const items = itemsFn({ query: "" });
    expect(items).toHaveLength(15);
  });

  it("clears cache when called with empty array", () => {
    setWikilinkSuggestionNotes([note("a", "Alpha")]);
    setWikilinkSuggestionNotes([]);
    const items = itemsFn({ query: "" });
    expect(items).toHaveLength(0);
  });
});

// ── filterNotes / buildItems — plain query ────────────────────────────────────

describe("buildItems — plain query", () => {
  beforeEach(() => {
    setWikilinkSuggestionNotes([
      note("meeting-notes", "Meeting Notes", { aliases: ["meetings"] }),
      note("project-alpha", "Project Alpha"),
      note("roadmap", "Roadmap"),
    ]);
  });
  afterEach(() => setWikilinkSuggestionNotes([]));

  it("returns all notes (≤15) for empty query", () => {
    const items = itemsFn({ query: "" });
    expect(items).toHaveLength(3);
  });

  const nonCreate = (items: WikilinkNote[]) =>
    items.filter((i) => !i.title.startsWith("Create:"));

  it("filters by title (case-insensitive)", () => {
    const items = nonCreate(itemsFn({ query: "meeting" }));
    expect(items).toHaveLength(1);
    expect(items[0].identifier).toBe("meeting-notes");
  });

  it("filters by identifier", () => {
    const items = nonCreate(itemsFn({ query: "alpha" }));
    expect(items).toHaveLength(1);
    expect(items[0].identifier).toBe("project-alpha");
  });

  it("filters by alias", () => {
    const items = nonCreate(itemsFn({ query: "meetings" }));
    expect(items).toHaveLength(1);
    expect(items[0].identifier).toBe("meeting-notes");
  });

  it("offers create alongside matches and when query has no matches", () => {
    const withMatch = itemsFn({ query: "meeting" });
    expect(withMatch[withMatch.length - 1].title).toContain("Create:");
    const none = itemsFn({ query: "nonexistent" });
    expect(none).toHaveLength(1);
    expect(none[0].title).toContain("Create:");
    expect(none[0].identifier).toBe("nonexistent");
  });

  it("keeps the typed label after | as the inserted alias", () => {
    const items = itemsFn({ query: "meeting|My meetings" });
    expect(items[0].identifier).toBe("meeting-notes");
    expect(items[0].label).toBe("My meetings");
  });

  it("does NOT return create option for empty query", () => {
    const items = itemsFn({ query: "" });
    expect(items.some((i) => i.title.startsWith("Create:"))).toBe(false);
  });

  it("returns a maximum of 15 results", () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      note(`note-${i}`, `Note ${i}`, { aliases: ["common"] }),
    );
    setWikilinkSuggestionNotes(many);
    const items = itemsFn({ query: "common" });
    expect(items.length).toBeLessThanOrEqual(15);
  });
});

// ── buildItems — heading mode (#) ─────────────────────────────────────────────

describe("buildItems — heading mode (query contains #)", () => {
  beforeEach(() => {
    setWikilinkSuggestionNotes([
      note("design-doc", "Design Doc", {
        sections: [
          { label: "Overview", level: 2 },
          { label: "Architecture", level: 2 },
          { label: "API", level: 3 },
        ],
      }),
      note("other", "Other"),
    ]);
  });
  afterEach(() => setWikilinkSuggestionNotes([]));

  it("returns sections from matched note", () => {
    const items = itemsFn({ query: "design-doc#" });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.identifier.includes("#"))).toBe(true);
  });

  it("filters sections by heading query", () => {
    const items = itemsFn({ query: "design-doc#arch" });
    expect(items).toHaveLength(1);
    expect(items[0].identifier).toContain("Architecture");
  });

  it("returns empty when no note matches the note-query part", () => {
    const items = itemsFn({ query: "nonexistent#overview" });
    expect(items).toHaveLength(0);
  });

  it("suggests block ids after #^", () => {
    setWikilinkSuggestionNotes([
      note("design-doc", "Design Doc", {
        blocks: ["api-key", "rollout-plan"],
      }),
    ]);
    const items = itemsFn({ query: "design-doc#^roll" });
    expect(items).toHaveLength(1);
    expect(items[0].identifier).toBe("design-doc#^rollout-plan");
  });

  it("limits results to 15", () => {
    const bigNote = note("big", "Big Doc", {
      sections: Array.from({ length: 20 }, (_, i) => ({
        label: `Section ${i}`,
        level: 2,
      })),
    });
    setWikilinkSuggestionNotes([bigNote]);
    const items = itemsFn({ query: "big#" });
    expect(items.length).toBeLessThanOrEqual(15);
  });
});

// ── noteToSuggestionItem shape (via render callback) ─────────────────────────
// items() returns WikilinkNote[]; noteToSuggestionItem runs inside render.onStart.
// We exercise it by calling the render factory and triggering onStart.

describe("noteToSuggestionItem — shape via render callback", () => {
  afterEach(() => setWikilinkSuggestionNotes([]));

  function mountAndCapture(notes: WikilinkNote[]): Record<string, unknown>[] {
    const SuggestionListCtor = jest.requireMock<any>(
      "../../webview/components/SuggestionList",
    ).SuggestionList;
    let captured: Record<string, unknown>[] = [];
    SuggestionListCtor.mockImplementationOnce(
      (_onSelect: unknown) =>
        ({
          mount: ({ items }: { items: Record<string, unknown>[] }) => {
            captured = items;
          },
          update: jest.fn(),
          handleKeyDown: jest.fn(() => false),
          destroy: jest.fn(),
        }) as unknown,
    );

    const renderer = suggestionConfig.render();
    renderer.onStart({
      items: notes,
      command: jest.fn(),
      clientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    });
    return captured;
  }

  it("regular note: title and identifier are passed through", () => {
    const items = mountAndCapture([note("meeting-notes", "Meeting Notes")]);
    expect(items[0].title).toBe("Meeting Notes");
  });

  it("regular note: description is the identifier when it differs from title", () => {
    const items = mountAndCapture([note("meeting-notes", "Meeting Notes")]);
    expect(items[0].description).toBe("meeting-notes");
  });

  it("regular note: description is empty when identifier equals title", () => {
    const items = mountAndCapture([note("Alpha", "Alpha")]);
    expect(items[0].description).toBe("");
  });

  it("create option: title starts with Create:", () => {
    // Build a create option by passing it directly (mimicking buildItems output)
    const createNote: WikilinkNote = {
      identifier: "new-note",
      title: "Create: [[new-note]]",
      fsPath: "",
      aliases: [],
      sections: [],
    };
    const items = mountAndCapture([createNote]);
    expect((items[0].title as string).startsWith("Create:")).toBe(true);
    expect(items[0].description).toBe("");
  });

  it("heading item: description contains #heading notation", () => {
    const headingNote: WikilinkNote = {
      identifier: "doc#Intro",
      title: "Intro",
      fsPath: "",
      aliases: [],
      sections: [],
    };
    const items = mountAndCapture([headingNote]);
    expect(items[0].description).toContain("[[doc]]");
  });

  it("long fsPath is truncated to ≤80 chars with ellipsis prefix", () => {
    const longPath = "/very/long/" + "x".repeat(100) + ".md";
    const items = mountAndCapture([note("n", "n", { fsPath: longPath })]);
    const path = items[0].path as string | undefined;
    expect(path).toBeDefined();
    expect(path!.startsWith("…")).toBe(true);
    expect(path!.length).toBeLessThanOrEqual(81);
  });

  it("short fsPath is used as-is", () => {
    const items = mountAndCapture([
      note("n", "n", { fsPath: "/short/path.md" }),
    ]);
    expect(items[0].path).toBe("/short/path.md");
  });
});

// ── render callback — onUpdate, onKeyDown, onExit, item selection ─────────────

describe("render callbacks — onUpdate, onKeyDown, onExit", () => {
  const SuggestionListCtor = (): any =>
    jest.requireMock<{ SuggestionList: jest.Mock }>(
      "../../webview/components/SuggestionList",
    ).SuggestionList;

  it("onUpdate calls suggestionList.update()", () => {
    const updateMock = jest.fn();
    SuggestionListCtor().mockImplementationOnce(() => ({
      mount: jest.fn(),
      update: updateMock,
      handleKeyDown: jest.fn(() => false),
      destroy: jest.fn(),
    }));
    const renderer = suggestionConfig.render();
    const mockProps = {
      items: [note("a", "A")],
      command: jest.fn(),
      clientRect: () => null,
    };
    renderer.onStart(mockProps);
    renderer.onUpdate({ ...mockProps, items: [note("b", "B")] });
    expect(updateMock).toHaveBeenCalledTimes(1);
  });

  it("onKeyDown delegates to suggestionList.handleKeyDown", () => {
    const handleKeyDownMock = jest.fn(() => true);
    SuggestionListCtor().mockImplementationOnce(() => ({
      mount: jest.fn(),
      update: jest.fn(),
      handleKeyDown: handleKeyDownMock,
      destroy: jest.fn(),
    }));
    const renderer = suggestionConfig.render();
    renderer.onStart({
      items: [note("a", "A")],
      command: jest.fn(),
      clientRect: () => null,
    });
    const fakeEvent = new KeyboardEvent("keydown", { key: "Enter" });
    const result = renderer.onKeyDown({ event: fakeEvent });
    expect(handleKeyDownMock).toHaveBeenCalledWith(fakeEvent);
    expect(result).toBe(true);
  });

  it("onKeyDown returns false when no list exists", () => {
    const renderer = suggestionConfig.render();
    // Don't call onStart → suggestionList remains null
    const result = renderer.onKeyDown({
      event: new KeyboardEvent("keydown"),
    });
    expect(result).toBe(false);
  });

  it("onExit calls suggestionList.destroy()", () => {
    const destroyMock = jest.fn();
    SuggestionListCtor().mockImplementationOnce(() => ({
      mount: jest.fn(),
      update: jest.fn(),
      handleKeyDown: jest.fn(() => false),
      destroy: destroyMock,
    }));
    const renderer = suggestionConfig.render();
    renderer.onStart({
      items: [note("a", "A")],
      command: jest.fn(),
      clientRect: () => null,
    });
    renderer.onExit();
    expect(destroyMock).toHaveBeenCalledTimes(1);
  });

  it("item selection callback calls the current command", () => {
    let capturedSelectCallback: ((item: any) => void) | undefined;
    SuggestionListCtor().mockImplementationOnce(
      (onSelect: (item: any) => void) => {
        capturedSelectCallback = onSelect;
        return {
          mount: jest.fn(),
          update: jest.fn(),
          handleKeyDown: jest.fn(() => false),
          destroy: jest.fn(),
        };
      },
    );
    const commandMock = jest.fn();
    const renderer = suggestionConfig.render();
    const targetNote = note("selected", "Selected");
    renderer.onStart({
      items: [targetNote],
      command: commandMock,
      clientRect: () => null,
    });
    // Simulate a selection by calling the captured callback
    capturedSelectCallback?.({ _note: targetNote });
    expect(commandMock).toHaveBeenCalledWith(targetNote);
  });
});

// ── command callback ──────────────────────────────────────────────────────────

describe("command callback", () => {
  it("calls editor chain to insert a wikilink node", () => {
    const run = jest.fn();
    const insertContent = jest.fn(() => ({ run }));
    const deleteRange = jest.fn(() => ({ insertContent }));
    const focus = jest.fn(() => ({ deleteRange }));
    const chain = jest.fn(() => ({ focus }));
    const mockEditor = { chain };

    const targetNote = note("target", "Target");
    suggestionConfig.command({
      editor: mockEditor,
      range: { from: 0, to: 2 },
      props: targetNote,
    });

    expect(chain).toHaveBeenCalled();
    expect(focus).toHaveBeenCalled();
    expect(deleteRange).toHaveBeenCalledWith({ from: 0, to: 2 });
    expect(insertContent).toHaveBeenCalledWith({
      type: "wikilink",
      attrs: {
        identifier: "target",
        alias: "",
        broken: false,
        embedded: false,
      },
    });
    expect(run).toHaveBeenCalled();
  });

  it("consumes the ! before an embedded suggestion and inserts an embedded node", () => {
    const run = jest.fn();
    const insertContent = jest.fn(() => ({ run }));
    const deleteRange = jest.fn(() => ({ insertContent }));
    const focus = jest.fn(() => ({ deleteRange }));
    const chain = jest.fn(() => ({ focus }));
    const mockEditor = {
      chain,
      state: { doc: { textBetween: jest.fn(() => "!") } },
    };

    const targetNote = note("target", "Target");
    suggestionConfig.command({
      editor: mockEditor,
      range: { from: 5, to: 7 },
      props: targetNote,
    });

    expect(deleteRange).toHaveBeenCalledWith({ from: 4, to: 7 });
    expect(insertContent).toHaveBeenCalledWith({
      type: "wikilink",
      attrs: {
        identifier: "target",
        alias: "",
        broken: false,
        embedded: true,
      },
    });
  });
});
