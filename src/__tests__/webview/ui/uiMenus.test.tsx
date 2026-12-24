/** @jest-environment jsdom */

import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  Menu,
  MenuButton,
  MenuItem,
  MenuSeparator,
} from "../../../webview/components/Menu";
import {
  createMenu,
  openMenu,
  orderMenuEntries,
  type MenuEntry,
} from "../../../webview/core/uiDomOverlays";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const key = (target: Element, k: string) =>
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }),
  );

const entries = (onSelect?: jest.Mock): MenuEntry[] => [
  {
    type: "item",
    id: "a",
    label: "Alpha",
    icon: "copy",
    shortcut: "Ctrl+A",
    onSelect,
  },
  {
    type: "item",
    id: "b",
    label: "Beta",
    disabled: true,
    disabledReason: "Not now",
  },
  { type: "checkbox", id: "c", label: "Gamma", checked: true },
  { type: "label", label: "Group" },
  { type: "item", id: "d", label: "Delete", danger: true },
  { type: "item", id: "e", label: "Echo" },
];

function sig(el: Element): string {
  const attrs = [
    "role",
    "aria-checked",
    "aria-disabled",
    "title",
    "tabindex",
    "type",
  ]
    .map((a) => (el.hasAttribute(a) ? `${a}=${el.getAttribute(a)}` : ""))
    .filter(Boolean)
    .join(",");
  const kids = Array.from(el.children).map(sig).join("");
  const text = el.children.length ? "" : (el.textContent ?? "");
  return `<${el.tagName.toLowerCase()}.${Array.from(el.classList).sort().join(".")}[${attrs}]${text}${kids}>`;
}

describe("orderMenuEntries", () => {
  it("moves danger items last behind a single separator", () => {
    const out = orderMenuEntries(entries());
    expect(
      out.map((e) =>
        e.type === "separator" ? "---" : e.type === "label" ? "L" : e.id,
      ),
    ).toEqual(["a", "b", "c", "L", "e", "---", "d"]);
  });

  it("drops leading, trailing and repeated separators", () => {
    const out = orderMenuEntries([
      { type: "separator" },
      { type: "item", label: "One" },
      { type: "separator" },
      { type: "separator" },
      { type: "item", label: "Two" },
      { type: "separator" },
    ]);
    expect(out.map((e) => e.type)).toEqual(["item", "separator", "item"]);
  });

  it("adds no separator when nothing is dangerous", () => {
    expect(orderMenuEntries([{ type: "item", label: "x" }])).toHaveLength(1);
  });
});

describe("createMenu (DOM)", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("navigates with arrows, Home and End, skipping disabled items", () => {
    const { el } = createMenu(entries());
    document.body.append(el);
    key(el, "ArrowDown");
    expect(document.activeElement?.textContent).toContain("Alpha");
    key(document.activeElement as Element, "ArrowDown");
    expect(document.activeElement?.textContent).toContain("Gamma");
    key(document.activeElement as Element, "End");
    expect(document.activeElement?.textContent).toContain("Delete");
    key(document.activeElement as Element, "ArrowDown");
    expect(document.activeElement?.textContent).toContain("Alpha");
    key(document.activeElement as Element, "ArrowUp");
    expect(document.activeElement?.textContent).toContain("Delete");
    key(document.activeElement as Element, "Home");
    expect(document.activeElement?.textContent).toContain("Alpha");
  });

  it("jumps by typeahead", () => {
    const { el } = createMenu(entries());
    document.body.append(el);
    key(el, "e");
    expect(document.activeElement?.textContent).toContain("Echo");
  });

  it("renders roles, checked state, disabled reason, danger class and shortcut", () => {
    const { el } = createMenu(entries());
    const items = el.querySelectorAll(".ui-menu-item");
    expect(el.getAttribute("role")).toBe("menu");
    expect(items[1].getAttribute("aria-disabled")).toBe("true");
    expect(items[1].getAttribute("title")).toBe("Not now");
    expect(items[2].getAttribute("role")).toBe("menuitemcheckbox");
    expect(items[2].getAttribute("aria-checked")).toBe("true");
    expect(
      items[items.length - 1].classList.contains("ui-menu-item-danger"),
    ).toBe(true);
    expect(el.querySelector(".ui-menu-shortcut")?.textContent).toBe("Ctrl+A");
    expect(el.querySelector(".ui-menu-separator")).not.toBeNull();
  });

  it("selects enabled items, ignores disabled ones and toggles checkboxes", () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();
    const { el } = createMenu(entries(onSelect), { onClose });
    const items = el.querySelectorAll<HTMLElement>(".ui-menu-item");
    items[1].click();
    expect(onClose).not.toHaveBeenCalled();
    items[0].click();
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    items[2].click();
    expect(items[2].getAttribute("aria-checked")).toBe("false");
  });

  it("keeps the menu open for keepOpen items and unchecks radio siblings", () => {
    const onClose = jest.fn();
    const { el } = createMenu(
      [
        {
          type: "radio",
          label: "R1",
          group: "g",
          checked: true,
          keepOpen: true,
        },
        { type: "radio", label: "R2", group: "g", keepOpen: true },
      ],
      { onClose },
    );
    const [r1, r2] = Array.from(
      el.querySelectorAll<HTMLElement>(".ui-menu-item"),
    );
    r2.click();
    expect(r1.getAttribute("aria-checked")).toBe("false");
    expect(r2.getAttribute("aria-checked")).toBe("true");
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("openMenu (DOM)", () => {
  let anchor: HTMLButtonElement;
  beforeEach(() => {
    document.body.innerHTML = "";
    anchor = document.createElement("button");
    document.body.append(anchor);
  });

  it("opens, focuses the first item and closes on Escape with focus restored", () => {
    const onClose = jest.fn();
    const handle = openMenu(anchor, entries(), { onClose });
    expect(document.body.contains(handle.el)).toBe(true);
    expect(handle.el.getAttribute("popover")).toBe("manual");
    expect(anchor.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement?.textContent).toContain("Alpha");
    key(document.activeElement as Element, "Escape");
    expect(document.body.contains(handle.el)).toBe(false);
    expect(anchor.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(anchor);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on an outside press but not an inside one", () => {
    const handle = openMenu(anchor, entries());
    handle.el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(document.body.contains(handle.el)).toBe(true);
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(document.body.contains(handle.el)).toBe(false);
  });

  it("closes after selecting an item and accepts a viewport point anchor", () => {
    const onSelect = jest.fn();
    const handle = openMenu({ x: 10, y: 20 }, entries(onSelect));
    handle.el.querySelector<HTMLElement>(".ui-menu-item")?.click();
    expect(onSelect).toHaveBeenCalled();
    expect(document.body.contains(handle.el)).toBe(false);
  });

  it("toggles closed when the same trigger reopens the menu", () => {
    // Bug: clicking a status pill twice stacked two dropdown menus.
    const first = openMenu(anchor, entries());
    expect(document.querySelectorAll(".ui-menu")).toHaveLength(1);
    openMenu(anchor, entries());
    expect(document.querySelectorAll(".ui-menu")).toHaveLength(0);
    expect(first.el.isConnected).toBe(false);
    expect(anchor.getAttribute("aria-expanded")).toBe("false");
  });

  it("replaces a menu opened from another trigger", () => {
    // Bug: a second trigger left the first dropdown open behind it.
    const other = document.createElement("button");
    document.body.append(other);
    openMenu(anchor, entries());
    const second = openMenu(other, entries());
    expect(document.querySelectorAll(".ui-menu")).toHaveLength(1);
    expect(anchor.getAttribute("aria-expanded")).toBe("false");
    expect(other.getAttribute("aria-expanded")).toBe("true");
    second.close();
  });
});

describe("Menu (React)", () => {
  let container: HTMLElement;
  let root: Root;
  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(() => act(() => root.unmount()));

  it("has the same markup as the DOM builder", () => {
    act(() => root.render(<Menu items={entries()} label="Actions" />));
    const dom = createMenu(entries(), { label: "Actions" }).el;
    const react = container.querySelector(".ui-menu") as Element;
    expect(sig(react)).toBe(sig(dom));
  });

  it("supports hand-written children and keyboard navigation", () => {
    act(() =>
      root.render(
        <Menu label="m">
          <MenuItem>One</MenuItem>
          <MenuItem disabled disabledReason="why">
            Two
          </MenuItem>
          <MenuSeparator />
          <MenuItem danger>Three</MenuItem>
        </Menu>,
      ),
    );
    const menu = container.querySelector(".ui-menu") as HTMLElement;
    act(() => {
      key(menu, "ArrowDown");
    });
    expect(document.activeElement?.textContent).toBe("One");
    act(() => {
      key(document.activeElement as Element, "ArrowDown");
    });
    expect(document.activeElement?.textContent).toBe("Three");
  });

  it("selects through onSelect and calls onClose", () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();
    act(() =>
      root.render(
        <Menu onClose={onClose}>
          <MenuItem onSelect={onSelect}>One</MenuItem>
        </Menu>,
      ),
    );
    act(() => container.querySelector<HTMLElement>(".ui-menu-item")?.click());
    expect(onSelect).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("floats against an anchor and closes on Escape and outside press", () => {
    const onClose = jest.fn();
    const ref = createRef<HTMLButtonElement>();
    act(() =>
      root.render(
        <>
          <button ref={ref}>anchor</button>
          <Menu items={entries()} anchorRef={ref} onClose={onClose} />
        </>,
      ),
    );
    const menu = container.querySelector(".ui-menu") as HTMLElement;
    expect(menu.classList.contains("ui-menu-floating")).toBe(true);
    expect(menu.dataset.open).toBe("true");
    act(() => {
      key(document.body, "Escape");
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => {
      document.body.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("MenuButton toggles the menu and exposes aria-expanded", () => {
    act(() =>
      root.render(<MenuButton label="More actions" items={entries()} />),
    );
    const trigger = container.querySelector(".ui-menu-trigger") as HTMLElement;
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    act(() => trigger.click());
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector(".ui-menu")).not.toBeNull();
    act(() => {
      key(document.body, "Escape");
    });
    expect(container.querySelector(".ui-menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
