/** @jest-environment jsdom */

import {
  SuggestionList,
  type SuggestionItem,
} from "../../webview/components/SuggestionList";

const item = (over: Partial<SuggestionItem> = {}): SuggestionItem => ({
  title: "Heading 1",
  description: "Large section heading",
  icon: "heading",
  ...over,
});

const key = (list: SuggestionList, k: string) =>
  list.handleKeyDown(new KeyboardEvent("keydown", { key: k }));

let list: SuggestionList;
let onSelect: jest.Mock;

beforeEach(() => {
  // jsdom does not implement scrollIntoView.
  Element.prototype.scrollIntoView = jest.fn();
  onSelect = jest.fn();
  list = new SuggestionList(onSelect);
});

afterEach(() => {
  list.destroy();
  document.body.innerHTML = "";
});

const menu = () => document.querySelector<HTMLElement>(".slash-command-menu")!;
const rows = () =>
  Array.from(document.querySelectorAll<HTMLElement>(".slash-command-item"));

describe("SuggestionList", () => {
  it("renders block menu rows and keeps the legacy hook classes", () => {
    list.mount({
      items: [item({ shortcut: "⌘⌥1", badge: "H1" })],
    });

    expect(menu().classList.contains("ui-block-menu")).toBe(true);
    expect(menu().getAttribute("role")).toBe("listbox");
    const row = rows()[0];
    expect(row.classList.contains("ui-block-menu-item")).toBe(true);
    expect(row.querySelector(".ui-block-menu-label")?.textContent).toBe(
      "Heading 1",
    );
    expect(row.querySelector(".ui-block-menu-description")?.textContent).toBe(
      "Large section heading",
    );
    expect(row.querySelector(".ui-block-menu-shortcut")?.textContent).toBe(
      "⌘⌥1",
    );
    expect(row.querySelector(".ui-block-menu-badge")?.textContent).toBe("H1");
    expect(
      row.querySelector(".ui-block-menu-icon svg, .ui-block-menu-icon i"),
    ).not.toBeNull();
  });

  it("renders titles as text, never as markup", () => {
    list.mount({
      items: [
        item({ title: '<img src=x onerror="boom()">', icon: "<b>x</b>" }),
      ],
    });

    expect(menu().querySelector("img")).toBeNull();
    expect(menu().querySelector("b")).toBeNull();
    expect(rows()[0].textContent).toContain("<img");
  });

  it("shows a path right-aligned", () => {
    list.mount({ items: [item({ path: "docs/a/b.md", description: "" })] });

    expect(rows()[0].querySelector(".ui-block-menu-path")?.textContent).toBe(
      "docs/a/b.md",
    );
  });

  it("renders group headers and loading rows without making them selectable", () => {
    list.mount({
      items: [
        item({ title: "Text", isGroupHeader: true }),
        item(),
        item({ title: "Searching…", loading: true }),
      ],
    });

    expect(menu().querySelector(".ui-block-menu-group")?.textContent).toBe(
      "Text",
    );
    expect(menu().querySelector(".slash-command-loading")).not.toBeNull();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].classList.contains("is-selected")).toBe(true);
  });

  it("shows the shared empty state when there are no items", () => {
    list.mount({ items: [] });

    expect(menu().querySelector(".ui-empty-state")).not.toBeNull();
    expect(menu().querySelector(".slash-command-empty")).not.toBeNull();
  });

  it("moves the selection with arrows, skipping headers, and selects on Enter", () => {
    list.mount({
      items: [
        item({ title: "Text", isGroupHeader: true }),
        item({ title: "A" }),
        item({ title: "Lists", isGroupHeader: true }),
        item({ title: "B" }),
      ],
    });

    expect(key(list, "ArrowDown")).toBe(true);
    expect(
      document.querySelector(".is-selected .ui-block-menu-label")?.textContent,
    ).toBe("B");
    key(list, "Enter");
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ title: "B" }),
    );

    key(list, "ArrowUp");
    expect(
      document.querySelector(".is-selected .ui-block-menu-label")?.textContent,
    ).toBe("A");
  });

  it("wraps around with arrows, skipping headers and loading rows", () => {
    list.mount({
      items: [
        item({ title: "Text", isGroupHeader: true }),
        item({ title: "A" }),
        item({ title: "B" }),
        item({ title: "Loading", loading: true }),
      ],
    });
    const selected = () =>
      document.querySelector(".is-selected .ui-block-menu-label")?.textContent;

    expect(selected()).toBe("A");
    expect(key(list, "ArrowUp")).toBe(true);
    expect(selected()).toBe("B");
    expect(key(list, "ArrowDown")).toBe(true);
    expect(selected()).toBe("A");
  });

  it("selects the highlighted item on Tab like Enter", () => {
    list.mount({ items: [item({ title: "A" }), item({ title: "B" })] });
    key(list, "ArrowDown");
    expect(key(list, "Tab")).toBe(true);
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ title: "B" }),
    );
  });

  it("selects on click and removes itself on Escape", () => {
    list.mount({ items: [item({ title: "A" }), item({ title: "B" })] });

    rows()[1].click();
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ title: "B" }),
    );

    expect(key(list, "Escape")).toBe(true);
    expect(document.querySelector(".slash-command-menu")).toBeNull();
  });

  it("does not take focus from the editor on mouse down", () => {
    list.mount({ items: [item()] });
    const down = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });

    rows()[0].dispatchEvent(down);

    expect(down.defaultPrevented).toBe(true);
  });

  it("re-renders on update and keeps the selection in range", () => {
    list.mount({ items: [item({ title: "A" }), item({ title: "B" })] });
    key(list, "ArrowDown");

    list.update({ items: [item({ title: "C" })] });

    expect(rows()).toHaveLength(1);
    expect(rows()[0].classList.contains("is-selected")).toBe(true);
  });
});
