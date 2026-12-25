/** @jest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SearchField } from "../../../webview/components/SearchField";
import {
  SideNav,
  type SideNavGroup,
} from "../../../webview/components/SideNav";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const GROUPS: SideNavGroup[] = [
  { items: [{ id: "", label: "All", icon: "library", count: 3 }] },
  {
    heading: "Categories",
    items: [
      { id: "a", label: "Alpha", count: 2, ariaLabel: "Alpha, 2" },
      { id: "b", label: "Beta", count: 0, muted: true },
    ],
  },
];

describe("SideNav", () => {
  const onSelect = jest.fn();
  function render(activeId: string): void {
    const nav = (
      <SideNav
        label="Sections"
        className="extra"
        activeId={activeId}
        onSelect={onSelect}
        groups={GROUPS}
      />
    );
    act(() => root.render(nav));
  }

  it("renders the tinted rail with one button per item", () => {
    render("a");
    const rail = host.querySelector(".ui-side-nav.extra")!;
    expect(rail.querySelector("nav")!.getAttribute("aria-label")).toBe(
      "Sections",
    );
    const items = Array.from(rail.querySelectorAll("button.ui-side-nav-item"));
    expect(
      items.map((b) => b.querySelector(".ui-side-nav-label")!.textContent),
    ).toEqual(["All", "Alpha", "Beta"]);
    expect(items[0].querySelector(".ui-side-nav-icon")).not.toBeNull();
    expect(items[1].querySelector(".ui-side-nav-icon")).toBeNull();
    expect(items[1].getAttribute("aria-label")).toBe("Alpha, 2");
    expect(items[2].querySelector(".ui-side-nav-count")!.textContent).toBe("0");
    expect(items[2].classList.contains("is-muted")).toBe(true);
    expect(items[1].classList.contains("is-muted")).toBe(false);
  });

  it("marks the active item and labels headed groups", () => {
    render("a");
    const current = host.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain("Alpha");
    const group = host.querySelector('[role="group"]')!;
    const heading = host.querySelector(".ui-side-nav-heading")!;
    expect(heading.textContent).toBe("Categories");
    expect(group.getAttribute("aria-labelledby")).toBe(heading.id);
  });

  it("calls onSelect with the item id", () => {
    render("a");
    const beta = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Beta"),
    )!;
    act(() => beta.click());
    expect(onSelect).toHaveBeenCalledWith("b");
  });
});

describe("SearchField", () => {
  it("shows the icon, clears with the button and with Escape", () => {
    const onChange = jest.fn();
    const outer = jest.fn();
    document.addEventListener("keydown", outer);
    act(() =>
      root.render(
        <SearchField
          value="tracker"
          onChange={onChange}
          placeholder="Search skills"
        />,
      ),
    );
    const field = host.querySelector('.ui-search-field[role="search"]')!;
    expect(field.querySelector(".ui-search-field-icon")).not.toBeNull();
    const input = field.querySelector("input")!;
    expect(input.getAttribute("aria-label")).toBe("Search skills");
    act(() =>
      (
        field.querySelector('button[aria-label="Clear search"]') as HTMLElement
      ).click(),
    );
    expect(onChange).toHaveBeenLastCalledWith("");
    onChange.mockClear();
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(outer).not.toHaveBeenCalled();
    document.removeEventListener("keydown", outer);
  });

  it("hides the clear button when empty and lets Escape through", () => {
    const outer = jest.fn();
    document.addEventListener("keydown", outer);
    act(() =>
      root.render(
        <SearchField value="" onChange={jest.fn()} placeholder="Search" />,
      ),
    );
    expect(host.querySelector('button[aria-label="Clear search"]')).toBeNull();
    act(() => {
      host
        .querySelector("input")!
        .dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
    });
    expect(outer).toHaveBeenCalled();
    document.removeEventListener("keydown", outer);
  });
});
