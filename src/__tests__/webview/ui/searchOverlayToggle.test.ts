/**
 * Tests for the find bar layered over TipTap FindAndReplace.
 */

import type { Editor } from "@tiptap/core";

type SearchOverlayModule =
  typeof import("../../../webview/features/searchOverlay");

type FindStorage = {
  searchTerm: string;
  replaceTerm: string;
  caseSensitive: boolean;
  useRegex: boolean;
  wholeWord: boolean;
  results: Array<{ from: number; to: number }>;
  currentIndex: number | null;
};

function freshModule(): SearchOverlayModule {
  let mod!: SearchOverlayModule;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require("../../../webview/features/searchOverlay");
  });
  return mod;
}

const DOC_TEXT = "alpha needle beta needle gamma needle";

function makeEditor(storage: Partial<FindStorage> = {}): Editor {
  const state: FindStorage = {
    searchTerm: "",
    replaceTerm: "",
    caseSensitive: false,
    useRegex: false,
    wholeWord: false,
    results: [],
    currentIndex: null,
    ...storage,
  };
  const next = jest.fn(() => {
    if (state.results.length === 0) return;
    state.currentIndex =
      ((state.currentIndex ?? -1) + 1) % state.results.length;
  });
  const prev = jest.fn(() => {
    if (state.results.length === 0) return;
    state.currentIndex =
      ((state.currentIndex ?? 0) - 1 + state.results.length) %
      state.results.length;
  });
  const commands = {
    setSearchTerm: jest.fn((term: string) => {
      state.searchTerm = term;
    }),
    setReplaceTerm: jest.fn(),
    setCaseSensitive: jest.fn((v: boolean) => {
      state.caseSensitive = v;
    }),
    setUseRegex: jest.fn((v: boolean) => {
      state.useRegex = v;
    }),
    setWholeWord: jest.fn((v: boolean) => {
      state.wholeWord = v;
    }),
    goToNextResult: next,
    goToPreviousResult: prev,
    replace: jest.fn(),
    replaceAll: jest.fn(),
    clearSearch: jest.fn(),
    setTextSelection: jest.fn(),
    focus: jest.fn(),
  };
  return {
    commands,
    storage: { findAndReplace: state },
    state: {
      selection: { from: 1, to: 1, empty: true },
      doc: {
        content: { size: DOC_TEXT.length },
        textBetween: jest.fn((from: number, to: number) =>
          DOC_TEXT.slice(from, to),
        ),
      },
    },
  } as unknown as Editor;
}

function threeMatches(): Partial<FindStorage> {
  return {
    searchTerm: "needle",
    results: [
      { from: 6, to: 12 },
      { from: 18, to: 24 },
      { from: 31, to: 37 },
    ],
    currentIndex: 0,
  };
}

const query = <T extends Element = HTMLElement>(selector: string): T =>
  document.querySelector(selector) as T;

describe("find bar", () => {
  afterEach(() => {
    document.body.replaceChildren();
    jest.restoreAllMocks();
  });

  it("is hidden until a FindAndReplace editor opens it", () => {
    const { isSearchOverlayVisible } = freshModule();

    expect(isSearchOverlayVisible()).toBe(false);
  });

  it("opens a bar backed by FindAndReplace storage", () => {
    const { showSearchOverlay, isSearchOverlayVisible } = freshModule();

    showSearchOverlay(makeEditor());

    expect(isSearchOverlayVisible()).toBe(true);
    expect(query(".ui-find-bar")).not.toBeNull();
    expect(query('[data-role="search"]')).not.toBeNull();
  });

  it("focuses the query input and seeds it from a text selection", () => {
    const { showSearchOverlay } = freshModule();
    const editor = makeEditor();
    (editor.state as unknown as { selection: object }).selection = {
      from: 6,
      to: 12,
      empty: false,
    };

    showSearchOverlay(editor);

    const input = query<HTMLInputElement>('[data-role="search"]');
    expect(input.value).toBe("needle");
    expect(document.activeElement).toBe(input);
    expect(editor.commands.setSearchTerm).toHaveBeenCalledWith("needle");
  });

  it("updates the official search command from the query input", () => {
    const { showSearchOverlay } = freshModule();
    const editor = makeEditor();
    showSearchOverlay(editor);
    const input = query<HTMLInputElement>('[data-role="search"]');

    input.value = "needle";
    input.dispatchEvent(new Event("input"));

    expect(editor.commands.setSearchTerm).toHaveBeenCalledWith("needle");
  });

  describe("match counter", () => {
    it("shows the current position and total", () => {
      const { showSearchOverlay } = freshModule();
      const editor = makeEditor({ ...threeMatches(), currentIndex: 2 });

      showSearchOverlay(editor);

      expect(query(".ui-find-bar-counter").textContent).toBe("3 of 3");
    });

    it("says No results when a term has no match", () => {
      const { showSearchOverlay } = freshModule();

      showSearchOverlay(makeEditor({ searchTerm: "zzz" }));

      expect(query(".ui-find-bar-counter").textContent).toBe("No results");
    });

    it("stays empty before anything is typed", () => {
      const { showSearchOverlay } = freshModule();

      showSearchOverlay(makeEditor());

      expect(query(".ui-find-bar-counter").textContent).toBe("");
    });

    it("explains zero matches and clears the search from the empty state", () => {
      const { showSearchOverlay } = freshModule();
      const editor = makeEditor({ searchTerm: "zzz" });

      showSearchOverlay(editor);

      const empty = query(".ui-find-bar-empty");
      expect(empty.hidden).toBe(false);
      expect(empty.textContent).toContain("No matches for \u201czzz\u201d");
      const input = query<HTMLInputElement>('[data-role="search"]');
      input.value = "zzz";

      query<HTMLButtonElement>('[data-action="clearSearch"]').click();

      expect(input.value).toBe("");
      expect(editor.commands.setSearchTerm).toHaveBeenLastCalledWith("");
      expect(empty.hidden).toBe(true);
      expect(document.activeElement).toBe(input);
    });

    it("hides the empty state when matches exist", () => {
      const { showSearchOverlay } = freshModule();
      showSearchOverlay(makeEditor(threeMatches()));
      expect(query(".ui-find-bar-empty").hidden).toBe(true);
    });
  });

  describe("toggles", () => {
    it.each([
      ["case", "setCaseSensitive", "caseSensitive"],
      ["word", "setWholeWord", "wholeWord"],
      ["regex", "setUseRegex", "useRegex"],
    ] as const)(
      "%s toggles through the extension and reflects pressed",
      (action, command, key) => {
        const { showSearchOverlay } = freshModule();
        const editor = makeEditor();
        showSearchOverlay(editor);
        const button = query<HTMLButtonElement>(`[data-action="${action}"]`);
        expect(button.getAttribute("aria-pressed")).toBe("false");

        button.click();

        expect(editor.commands[command]).toHaveBeenCalledWith(true);
        expect(editor.storage.findAndReplace[key]).toBe(true);
        expect(button.getAttribute("aria-pressed")).toBe("true");
      },
    );

    it("disables whole word while regex mode is on", () => {
      const { showSearchOverlay } = freshModule();
      showSearchOverlay(makeEditor({ useRegex: true, wholeWord: true }));
      const word = query<HTMLButtonElement>('[data-action="word"]');

      expect(word.disabled).toBe(true);
      expect(word.getAttribute("aria-pressed")).toBe("false");
    });
  });

  describe("navigation", () => {
    it("Enter goes to the next match and Shift+Enter to the previous", () => {
      const { showSearchOverlay } = freshModule();
      const editor = makeEditor(threeMatches());
      showSearchOverlay(editor);
      const input = query<HTMLInputElement>('[data-role="search"]');

      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          shiftKey: true,
          bubbles: true,
        }),
      );

      expect(editor.commands.goToNextResult).toHaveBeenCalledTimes(1);
      expect(editor.commands.goToPreviousResult).toHaveBeenCalledTimes(1);
    });

    it("scrolls the current match into view after navigating with Enter", () => {
      const { showSearchOverlay } = freshModule();
      const editor = makeEditor(threeMatches());
      showSearchOverlay(editor);
      const currentMatch = document.createElement("span");
      currentMatch.className = "find-and-replace-result-current";
      document.body.appendChild(currentMatch);
      const scrollIntoView = jest.fn();
      currentMatch.scrollIntoView = scrollIntoView;

      query('[data-role="search"]').dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );

      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it("scrolls the current match into view after clicking next", () => {
      const { showSearchOverlay } = freshModule();
      const editor = makeEditor(threeMatches());
      showSearchOverlay(editor);
      const currentMatch = document.createElement("span");
      currentMatch.className = "find-and-replace-result-current";
      document.body.appendChild(currentMatch);
      const scrollIntoView = jest.fn();
      currentMatch.scrollIntoView = scrollIntoView;

      query<HTMLButtonElement>('[data-action="next"]').click();

      expect(editor.commands.goToNextResult).toHaveBeenCalledTimes(1);
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });
  });

  describe("replace row", () => {
    it("is collapsed until toggled", () => {
      const { showSearchOverlay } = freshModule();
      showSearchOverlay(makeEditor());
      const toggle = query<HTMLButtonElement>('[data-action="toggleReplace"]');

      expect(query(".ui-find-bar-replace").hidden).toBe(true);
      expect(toggle.getAttribute("aria-expanded")).toBe("false");

      toggle.click();

      expect(query(".ui-find-bar-replace").hidden).toBe(false);
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      // The swapped chevron keeps the small button's 14px glyph.
      expect(
        toggle.querySelector(".codicon-chevron-down")?.classList,
      ).toContain("ui-icon-14");
    });

    it("opens expanded when asked to (replace shortcut)", () => {
      const { showSearchOverlay } = freshModule();
      showSearchOverlay(makeEditor(), { replace: true });

      expect(query(".ui-find-bar-replace").hidden).toBe(false);
    });

    it("Mod+H inside the bar expands the replace row and focuses it", () => {
      const { showSearchOverlay } = freshModule();
      showSearchOverlay(makeEditor());

      query('[data-role="search"]').dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "h",
          ctrlKey: true,
          bubbles: true,
        }),
      );

      expect(query(".ui-find-bar-replace").hidden).toBe(false);
      expect(document.activeElement).toBe(query('[data-role="replace"]'));
    });

    it("replaces the current match and all matches", () => {
      const { showSearchOverlay } = freshModule();
      const editor = makeEditor(threeMatches());
      showSearchOverlay(editor, { replace: true });
      const replaceInput = query<HTMLInputElement>('[data-role="replace"]');

      replaceInput.value = "pin";
      replaceInput.dispatchEvent(new Event("input"));
      query<HTMLButtonElement>('[data-action="replace"]').click();
      query<HTMLButtonElement>('[data-action="replaceAll"]').click();
      replaceInput.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );

      expect(editor.commands.setReplaceTerm).toHaveBeenCalledWith("pin");
      expect(editor.commands.replace).toHaveBeenCalledTimes(2);
      expect(editor.commands.replaceAll).toHaveBeenCalledTimes(1);
    });
  });

  describe("results list", () => {
    it("is collapsed until expanded, then lists every match with context", () => {
      const { showSearchOverlay } = freshModule();
      showSearchOverlay(makeEditor(threeMatches()));
      const toggle = query<HTMLButtonElement>('[data-action="toggleResults"]');
      expect(query(".ui-find-bar-results").hidden).toBe(true);

      toggle.click();

      const rows = document.querySelectorAll(
        ".ui-find-bar-results .ui-list-row",
      );
      expect(rows).toHaveLength(3);
      expect(rows[0].textContent).toContain("needle");
      expect(rows[0].querySelector("mark")?.textContent).toBe("needle");
      expect(rows[0].getAttribute("aria-current")).toBe("true");
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
    });

    it("jumps to the clicked match by stepping the shortest way", () => {
      const { showSearchOverlay } = freshModule();
      const editor = makeEditor(threeMatches());
      showSearchOverlay(editor);
      query<HTMLButtonElement>('[data-action="toggleResults"]').click();
      const rows = document.querySelectorAll<HTMLButtonElement>(
        ".ui-find-bar-results .ui-list-row",
      );

      rows[2].click();

      // From index 0 to index 2 in a list of 3, one step back is shorter.
      expect(editor.commands.goToPreviousResult).toHaveBeenCalledTimes(1);
      expect(editor.commands.goToNextResult).not.toHaveBeenCalled();
      expect(editor.storage.findAndReplace.currentIndex).toBe(2);
      expect(query(".ui-find-bar-counter").textContent).toBe("3 of 3");
    });

    it("keeps the query input focused when a row is pressed", () => {
      const { showSearchOverlay } = freshModule();
      showSearchOverlay(makeEditor(threeMatches()));
      query<HTMLButtonElement>('[data-action="toggleResults"]').click();
      const row = query(".ui-find-bar-results .ui-list-row");

      const event = new MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
      });
      row.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });
  });

  describe("closing", () => {
    it("clears the search, selects the current match and focuses the editor on Escape", () => {
      const { showSearchOverlay, isSearchOverlayVisible } = freshModule();
      const editor = makeEditor({ ...threeMatches(), currentIndex: 1 });
      showSearchOverlay(editor);

      query('[data-role="search"]').dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );

      expect(isSearchOverlayVisible()).toBe(false);
      expect(editor.commands.clearSearch).toHaveBeenCalledTimes(1);
      expect(editor.commands.setTextSelection).toHaveBeenCalledWith({
        from: 18,
        to: 24,
      });
      expect(editor.commands.focus).toHaveBeenCalledTimes(1);
    });

    it("closes from the close button", () => {
      const { showSearchOverlay, isSearchOverlayVisible } = freshModule();
      const editor = makeEditor();
      showSearchOverlay(editor);

      query<HTMLButtonElement>('[data-action="close"]').click();

      expect(isSearchOverlayVisible()).toBe(false);
      expect(editor.commands.clearSearch).toHaveBeenCalledTimes(1);
      expect(editor.commands.setTextSelection).not.toHaveBeenCalled();
      expect(editor.commands.focus).toHaveBeenCalledTimes(1);
    });

    it("hides through hideSearchOverlay", () => {
      const { showSearchOverlay, hideSearchOverlay, isSearchOverlayVisible } =
        freshModule();
      const editor = makeEditor();
      showSearchOverlay(editor);

      hideSearchOverlay();

      expect(isSearchOverlayVisible()).toBe(false);
      expect(query<HTMLElement>(".ui-find-bar").hidden).toBe(true);
    });
  });
});

describe("isReplaceShortcut", () => {
  const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);

  it("is ⌥⌘F on macOS", () => {
    const { isReplaceShortcut } = freshModule();
    expect(
      isReplaceShortcut(
        key({ key: "ƒ", code: "KeyF", metaKey: true, altKey: true }),
        true,
      ),
    ).toBe(true);
    expect(isReplaceShortcut(key({ key: "f", metaKey: true }), true)).toBe(
      false,
    );
    expect(isReplaceShortcut(key({ key: "h", metaKey: true }), true)).toBe(
      false,
    );
    expect(isReplaceShortcut(key({ key: "h", ctrlKey: true }), true)).toBe(
      false,
    );
  });

  it("is Ctrl+H on Windows and Linux", () => {
    const { isReplaceShortcut } = freshModule();
    expect(isReplaceShortcut(key({ key: "h", ctrlKey: true }), false)).toBe(
      true,
    );
    expect(isReplaceShortcut(key({ key: "H", ctrlKey: true }), false)).toBe(
      true,
    );
    expect(
      isReplaceShortcut(
        key({ key: "h", ctrlKey: true, shiftKey: true }),
        false,
      ),
    ).toBe(false);
    expect(
      isReplaceShortcut(
        key({ key: "f", code: "KeyF", ctrlKey: true, altKey: true }),
        false,
      ),
    ).toBe(false);
    expect(isReplaceShortcut(key({ key: "h", metaKey: true }), false)).toBe(
      false,
    );
  });
});
