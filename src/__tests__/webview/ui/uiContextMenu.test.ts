/** @jest-environment jsdom */

import {
  openContextMenu,
  orderContextMenuEntries,
  type ContextMenuEntry,
  type ContextMenuHandle,
} from "../../../webview/core/uiDomContextMenu";

const key = (target: Element, k: string) =>
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }),
  );

const items = (root: ParentNode = document) =>
  Array.from(root.querySelectorAll<HTMLElement>(".ui-menu-item"));

const labels = (menu: HTMLElement) =>
  Array.from(menu.children).map((c) =>
    c.classList.contains("ui-menu-separator")
      ? "|"
      : (c.querySelector(".ui-menu-text")?.textContent ?? c.textContent),
  );

describe("openContextMenu", () => {
  let handle: ContextMenuHandle | null = null;

  const open = (
    entries: ContextMenuEntry[],
    opts: Partial<Parameters<typeof openContextMenu>[2]> = {},
  ) => {
    handle = openContextMenu({ x: 20, y: 30 }, entries, {
      label: "Test menu",
      ...opts,
    });
    return handle.el;
  };

  afterEach(() => {
    handle?.close();
    handle = null;
    document.body.innerHTML = "";
  });

  it("renders the shared ui-menu look with icons, shortcuts and separators", () => {
    const menu = open([
      {
        type: "item",
        label: "Copy",
        icon: "copy",
        shortcut: "Ctrl+C",
      },
      { type: "separator" },
      { type: "item", label: "Emoji", icon: "emoji" },
    ]);

    expect(menu.classList.contains("ui-menu")).toBe(true);
    expect(menu.getAttribute("role")).toBe("menu");
    expect(menu.getAttribute("aria-label")).toBe("Test menu");
    const [copy, , emoji] = Array.from(menu.children) as HTMLElement[];
    expect(copy.querySelector(".codicon-copy")).not.toBeNull();
    expect(copy.querySelector(".ui-menu-shortcut")?.textContent).toBe("Ctrl+C");
    // Gap icons render as drawn SVG, not as a missing codicon.
    expect(emoji.querySelector("svg.ui-menu-icon")).not.toBeNull();
    expect(menu.querySelector('[role="separator"]')).not.toBeNull();
  });

  it("puts danger items last behind one separator", () => {
    const menu = open([
      { type: "item", label: "Delete", danger: true },
      { type: "item", label: "Rename" },
      { type: "separator" },
      { type: "item", label: "Copy" },
    ]);

    expect(labels(menu)).toEqual(["Rename", "|", "Copy", "|", "Delete"]);
    const last = items(menu).at(-1)!;
    expect(last.classList.contains("ui-menu-item-danger")).toBe(true);
  });

  it("orders submenu triggers like ordinary items", () => {
    const ordered = orderContextMenuEntries([
      { type: "item", label: "Delete", danger: true },
      { type: "submenu", label: "More", items: [] },
    ]);
    expect(ordered.map((e) => e.type)).toEqual([
      "submenu",
      "separator",
      "item",
    ]);
  });

  it("shows the reason on a disabled item and does not run it", () => {
    const onSelect = jest.fn();
    const menu = open([
      {
        type: "item",
        label: "Cut",
        disabled: true,
        disabledReason: "Select some text first",
        onSelect,
      },
    ]);
    const cut = items(menu)[0];

    expect(cut.getAttribute("aria-disabled")).toBe("true");
    expect(cut.title).toBe("Select some text first");
    cut.click();
    expect(onSelect).not.toHaveBeenCalled();
    expect(handle?.isOpen()).toBe(true);
  });

  it("restores focus, then closes, then runs the action", () => {
    const calls: string[] = [];
    const menu = open(
      [
        {
          type: "item",
          label: "Run",
          onSelect: () => calls.push(`select:${menu.isConnected}`),
        },
      ],
      {
        restoreFocus: () => calls.push(`restore:${menu.isConnected}`),
        onClose: () => calls.push("close"),
      },
    );

    items(menu)[0].click();

    expect(calls).toEqual(["restore:true", "close", "select:false"]);
    expect(document.querySelector(".ui-menu")).toBeNull();
  });

  it("stops item clicks from reaching document click handlers", () => {
    const onDocClick = jest.fn();
    document.addEventListener("click", onDocClick);
    const menu = open([{ type: "item", label: "Run" }]);

    items(menu)[0].click();

    document.removeEventListener("click", onDocClick);
    expect(onDocClick).not.toHaveBeenCalled();
  });

  it("focuses the first enabled item and moves with arrows, Home and End", () => {
    const menu = open([
      { type: "item", label: "Off", disabled: true },
      { type: "item", label: "One" },
      { type: "item", label: "Two" },
      { type: "item", label: "Three" },
    ]);
    const [, one, two, three] = items(menu);

    expect(document.activeElement).toBe(one);
    key(one, "ArrowDown");
    expect(document.activeElement).toBe(two);
    key(two, "End");
    expect(document.activeElement).toBe(three);
    key(three, "ArrowDown");
    expect(document.activeElement).toBe(one);
    key(one, "ArrowUp");
    expect(document.activeElement).toBe(three);
    key(three, "Home");
    expect(document.activeElement).toBe(one);
  });

  it("closes on Escape and restores the editor focus", () => {
    const restoreFocus = jest.fn();
    const onClose = jest.fn();
    const menu = open([{ type: "item", label: "One" }], {
      restoreFocus,
      onClose,
    });

    key(items(menu)[0], "Escape");

    expect(restoreFocus).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(handle?.isOpen()).toBe(false);
    expect(menu.isConnected).toBe(false);
  });

  it("closes on Tab", () => {
    const menu = open([{ type: "item", label: "One" }]);
    key(items(menu)[0], "Tab");
    expect(handle?.isOpen()).toBe(false);
  });

  it("closes on an outside press but not on a press inside", () => {
    const menu = open([{ type: "item", label: "One" }]);
    const press = (target: Element) =>
      target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

    press(items(menu)[0]);
    expect(handle?.isOpen()).toBe(true);
    press(document.body);
    expect(handle?.isOpen()).toBe(false);
  });

  it("keeps the editor selection by preventing the default mousedown", () => {
    const menu = open([{ type: "item", label: "One" }]);
    const event = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });
    items(menu)[0].dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("removes its document listeners on close", () => {
    const add = jest.spyOn(document, "addEventListener");
    const remove = jest.spyOn(document, "removeEventListener");
    open([{ type: "item", label: "One" }]);
    handle?.close();
    handle?.close();

    const added = add.mock.calls.map((c) => c[0]).sort();
    const removed = remove.mock.calls.map((c) => c[0]).sort();
    expect(removed).toEqual(added);
    add.mockRestore();
    remove.mockRestore();
  });

  it("copies its origin's theme scope onto the menu", () => {
    document.documentElement.setAttribute("data-theme", "dark");
    document.documentElement.setAttribute("data-theme-preset", "flow");
    const paper = document.createElement("div");
    paper.setAttribute("data-theme", "light");
    paper.setAttribute("data-theme-preset", "nordic-paper");
    const origin = document.createElement("span");
    paper.appendChild(origin);
    document.body.appendChild(paper);
    try {
      const menu = open([{ type: "item", label: "Copy" }], { origin });
      expect(menu.getAttribute("data-theme")).toBe("light");
      expect(menu.getAttribute("data-theme-preset")).toBe("nordic-paper");

      handle?.close();
      const chromeMenu = open([{ type: "item", label: "Copy" }], {
        origin: document.body,
      });
      expect(chromeMenu.getAttribute("data-theme")).toBe("dark");
      expect(chromeMenu.getAttribute("data-theme-preset")).toBe("flow");
    } finally {
      document.documentElement.removeAttribute("data-theme");
      document.documentElement.removeAttribute("data-theme-preset");
    }
  });

  describe("submenus", () => {
    const entries = (onSelect = jest.fn()): ContextMenuEntry[] => [
      {
        type: "submenu",
        label: "Ask AI",
        icon: "sparkle",
        items: [
          { type: "item", label: "Rephrase", onSelect },
          { type: "item", label: "Shorten" },
        ],
      },
      { type: "item", label: "Plain" },
    ];

    it("opens on hover and closes when another root item is hovered, after the hover delay (spec 138)", () => {
      jest.useFakeTimers();
      try {
        const menu = open(entries());
        const [trigger, plain] = items(menu);

        expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
        trigger.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        jest.advanceTimersByTime(300);
        expect(trigger.getAttribute("aria-expanded")).toBe("true");
        expect(document.querySelectorAll(".ui-menu")).toHaveLength(2);

        plain.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        jest.advanceTimersByTime(300);
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        expect(document.querySelectorAll(".ui-menu")).toHaveLength(1);
      } finally {
        jest.useRealTimers();
      }
    });

    it("swaps to another parent the pointer stops on inside the aim cone, after the delay (spec 138)", () => {
      jest.useFakeTimers();
      try {
        const menu = open([
          {
            type: "submenu",
            label: "Column",
            items: [{ type: "item", label: "Move left" }],
          },
          {
            type: "submenu",
            label: "Table",
            items: [{ type: "item", label: "Sort" }],
          },
        ]);
        const [column, table] = items(menu);
        column.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        jest.advanceTimersByTime(300);
        expect(column.getAttribute("aria-expanded")).toBe("true");

        const sub = document.querySelectorAll<HTMLElement>(".ui-menu")[1];
        sub.getBoundingClientRect = () =>
          ({
            left: 100,
            right: 200,
            top: 0,
            bottom: 100,
            width: 100,
            height: 100,
          }) as DOMRect;
        menu.dispatchEvent(
          new MouseEvent("mousemove", {
            bubbles: true,
            clientX: 10,
            clientY: 10,
          }),
        );
        table.dispatchEvent(
          new MouseEvent("mouseover", {
            bubbles: true,
            clientX: 50,
            clientY: 50,
          }),
        );
        // Still heading for the submenu: not swapped yet.
        expect(table.getAttribute("aria-expanded")).toBe("false");
        // The pointer rests on Table: it wins once the delay passes.
        jest.advanceTimersByTime(100);
        expect(table.getAttribute("aria-expanded")).toBe("false");
        jest.advanceTimersByTime(400);
        expect(table.getAttribute("aria-expanded")).toBe("true");
        expect(column.getAttribute("aria-expanded")).toBe("false");
      } finally {
        jest.useRealTimers();
      }
    });

    it("opens with ArrowRight, closes with ArrowLeft and Escape one level at a time", () => {
      const menu = open(entries());
      const trigger = items(menu)[0];

      key(trigger, "ArrowRight");
      const sub = document.querySelectorAll<HTMLElement>(".ui-menu")[1];
      expect(document.activeElement).toBe(items(sub)[0]);

      key(items(sub)[0], "ArrowLeft");
      expect(document.querySelectorAll(".ui-menu")).toHaveLength(1);
      expect(document.activeElement).toBe(trigger);

      key(trigger, "ArrowRight");
      key(document.activeElement!, "Escape");
      expect(handle?.isOpen()).toBe(true);
      expect(document.querySelectorAll(".ui-menu")).toHaveLength(1);
      key(trigger, "Escape");
      expect(handle?.isOpen()).toBe(false);
    });

    it("runs a submenu item and closes every level", () => {
      const onSelect = jest.fn();
      const menu = open(entries(onSelect));

      items(menu)[0].click();
      const sub = document.querySelectorAll<HTMLElement>(".ui-menu")[1];
      items(sub)[0].click();

      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(document.querySelectorAll(".ui-menu")).toHaveLength(0);
    });

    it("keeps the menu open when a press lands inside the submenu", () => {
      const menu = open(entries());
      items(menu)[0].click();
      const sub = document.querySelectorAll<HTMLElement>(".ui-menu")[1];

      items(sub)[1].dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true }),
      );

      expect(handle?.isOpen()).toBe(true);
    });

    it("does not open a disabled submenu", () => {
      const menu = open([
        {
          type: "submenu",
          label: "Ask AI",
          disabled: true,
          disabledReason: "Select some text first",
          items: [{ type: "item", label: "Rephrase" }],
        },
      ]);
      items(menu)[0].click();
      expect(document.querySelectorAll(".ui-menu")).toHaveLength(1);
      expect(items(menu)[0].title).toBe("Select some text first");
    });
  });

  describe("strip arrow keys (spec 153 E1)", () => {
    const withStrip = () =>
      open([
        { type: "item", label: "Cut" },
        { type: "item", label: "Paste" },
        {
          type: "strip",
          label: "Insert and delete",
          groups: [
            [
              { type: "item", label: "Insert row above", icon: "copy" },
              { type: "item", label: "Insert row below", icon: "copy" },
            ],
          ],
        },
        { type: "item", label: "Row" },
        { type: "item", label: "Table" },
      ]);

    it("Up from a strip button focuses the item above the strip", () => {
      const menu = withStrip();
      const button = menu.querySelector<HTMLElement>(".ui-menu-strip-item")!;
      button.focus();
      key(button, "ArrowUp");
      expect(document.activeElement?.textContent).toContain("Paste");
    });

    it("Down from a strip button focuses the item below the strip", () => {
      const menu = withStrip();
      const button = menu.querySelector<HTMLElement>(".ui-menu-strip-item")!;
      button.focus();
      key(button, "ArrowDown");
      expect(document.activeElement?.textContent).toContain("Row");
    });

    it("Up from a strip that comes first wraps to the last item", () => {
      const menu = open([
        {
          type: "strip",
          label: "Insert and delete",
          groups: [[{ type: "item", label: "Insert row", icon: "copy" }]],
        },
        { type: "item", label: "Row" },
        { type: "item", label: "Table" },
      ]);
      const button = menu.querySelector<HTMLElement>(".ui-menu-strip-item")!;
      button.focus();
      key(button, "ArrowUp");
      expect(document.activeElement?.textContent).toContain("Table");
    });
  });
});
