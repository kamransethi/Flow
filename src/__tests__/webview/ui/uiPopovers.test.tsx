/** @jest-environment jsdom */

import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  HoverCard,
  Popover,
  Tooltip,
} from "../../../webview/components/Popover";
import {
  attachHoverCard,
  attachTooltip,
  createPopover,
  positionFloating,
} from "../../../webview/core/uiDomOverlays";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const key = (target: Element, k: string) =>
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }),
  );
const fire = (el: Element, type: string) =>
  el.dispatchEvent(new MouseEvent(type, { bubbles: false }));

beforeEach(() => {
  document.body.innerHTML = "";
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

describe("positionFloating", () => {
  it("flips to the opposite side when the preferred side overflows and clamps to the viewport", () => {
    const anchor = document.createElement("button");
    anchor.getBoundingClientRect = () =>
      ({
        top: 700,
        bottom: 720,
        left: 10,
        right: 90,
        width: 80,
        height: 20,
      }) as DOMRect;
    const el = document.createElement("div");
    Object.defineProperty(el, "offsetWidth", { value: 200 });
    Object.defineProperty(el, "offsetHeight", { value: 300 });
    document.body.append(anchor, el);
    const used = positionFloating(el, anchor, { placement: "bottom-start" });
    expect(used).toBe("top-start");
    expect(el.dataset.placement).toBe("top-start");
    expect(el.style.top).toBe("396px");
    expect(el.style.left).toBe("10px");
  });
});

describe("createPopover (DOM)", () => {
  it("opens, closes and toggles with aria-expanded on the anchor", () => {
    const anchor = document.createElement("button");
    document.body.append(anchor);
    const onClose = jest.fn();
    const p = createPopover({ anchor, label: "Details", onClose });
    expect(p.isOpen).toBe(false);
    p.open();
    expect(p.isOpen).toBe(true);
    expect(p.el.getAttribute("popover")).toBe("manual");
    expect(p.el.getAttribute("role")).toBe("dialog");
    expect(p.el.getAttribute("aria-label")).toBe("Details");
    expect(p.el.dataset.open).toBe("true");
    expect(anchor.getAttribute("aria-expanded")).toBe("true");
    p.toggle();
    expect(p.isOpen).toBe(false);
    expect(p.el.dataset.open).toBeUndefined();
    expect(anchor.getAttribute("aria-expanded")).toBe("false");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape and on an outside press, not an inside or anchor press", () => {
    const anchor = document.createElement("button");
    document.body.append(anchor);
    const p = createPopover({ anchor });
    p.open();
    p.el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    anchor.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(p.isOpen).toBe(true);
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(p.isOpen).toBe(false);
    p.open();
    key(document.body, "Escape");
    expect(p.isOpen).toBe(false);
  });

  it("destroy removes the element", () => {
    const anchor = document.createElement("button");
    document.body.append(anchor);
    const p = createPopover({ anchor });
    p.open();
    p.destroy();
    expect(document.body.contains(p.el)).toBe(false);
  });

  it("closes an earlier popover when another opens", () => {
    // Bug: opening another dropdown left the previous one on screen.
    const firstAnchor = document.createElement("button");
    const secondAnchor = document.createElement("button");
    document.body.append(firstAnchor, secondAnchor);
    const first = createPopover({ anchor: firstAnchor });
    const second = createPopover({ anchor: secondAnchor });
    first.open();
    second.open();
    expect(first.isOpen).toBe(false);
    expect(firstAnchor.getAttribute("aria-expanded")).toBe("false");
    expect(second.isOpen).toBe(true);
    expect(secondAnchor.getAttribute("aria-expanded")).toBe("true");
    second.close();
  });
});

describe("attachHoverCard (DOM)", () => {
  it("opens after the delay, stays open while hovered and closes after the close delay", () => {
    const trigger = document.createElement("a");
    document.body.append(trigger);
    const render = jest.fn((card: HTMLElement) => {
      card.textContent = "preview";
    });
    const h = attachHoverCard(trigger, {
      render,
      openDelay: 100,
      closeDelay: 50,
    });
    fire(trigger, "mouseenter");
    jest.advanceTimersByTime(99);
    expect(document.querySelector(".ui-hovercard")).toBeNull();
    jest.advanceTimersByTime(1);
    const card = document.querySelector(".ui-hovercard") as HTMLElement;
    expect(card.classList.contains("ui-popover")).toBe(true);
    expect(card.textContent).toBe("preview");
    fire(trigger, "mouseleave");
    jest.advanceTimersByTime(30);
    fire(card, "mouseenter");
    jest.advanceTimersByTime(100);
    expect(card.dataset.open).toBe("true");
    fire(card, "mouseleave");
    jest.advanceTimersByTime(50);
    expect(card.dataset.open).toBeUndefined();
    h.destroy();
    expect(document.querySelector(".ui-hovercard")).toBeNull();
  });

  it("does not open when the pointer leaves before the delay", () => {
    const trigger = document.createElement("a");
    document.body.append(trigger);
    const render = jest.fn();
    attachHoverCard(trigger, { render, openDelay: 100 });
    fire(trigger, "mouseenter");
    jest.advanceTimersByTime(50);
    fire(trigger, "mouseleave");
    jest.advanceTimersByTime(500);
    expect(render).not.toHaveBeenCalled();
  });
});

describe("attachTooltip (DOM)", () => {
  it("shows on hover after the delay with aria-describedby, hides on leave", () => {
    const btn = document.createElement("button");
    document.body.append(btn);
    attachTooltip(btn, "Bold", { delay: 200 });
    fire(btn, "mouseenter");
    expect(document.querySelector(".ui-tooltip")).toBeNull();
    jest.advanceTimersByTime(200);
    const tip = document.querySelector(".ui-tooltip") as HTMLElement;
    expect(tip.textContent).toBe("Bold");
    expect(tip.getAttribute("role")).toBe("tooltip");
    expect(btn.getAttribute("aria-describedby")).toBe(tip.id);
    fire(btn, "mouseleave");
    expect(document.querySelector(".ui-tooltip")).toBeNull();
    expect(btn.hasAttribute("aria-describedby")).toBe(false);
  });

  it("shows on keyboard focus, hides on Escape and reflects setText", () => {
    const btn = document.createElement("button");
    document.body.append(btn);
    const t = attachTooltip(btn, "Italic", { delay: 0 });
    btn.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    jest.advanceTimersByTime(0);
    t.setText("Italic (Ctrl+I)");
    expect(document.querySelector(".ui-tooltip")?.textContent).toBe(
      "Italic (Ctrl+I)",
    );
    key(btn, "Escape");
    expect(document.querySelector(".ui-tooltip")).toBeNull();
  });

  it("detach removes the listeners and any open tooltip", () => {
    const btn = document.createElement("button");
    document.body.append(btn);
    const t = attachTooltip(btn, "Gone", { delay: 0 });
    fire(btn, "mouseenter");
    jest.advanceTimersByTime(0);
    expect(document.querySelector(".ui-tooltip")).not.toBeNull();
    t.detach();
    expect(document.querySelector(".ui-tooltip")).toBeNull();
    fire(btn, "mouseenter");
    jest.advanceTimersByTime(10);
    expect(document.querySelector(".ui-tooltip")).toBeNull();
  });

  it("shows one tooltip at a time", () => {
    const a = document.createElement("button");
    const b = document.createElement("button");
    document.body.append(a, b);
    attachTooltip(a, "A", { delay: 0 });
    attachTooltip(b, "B", { delay: 0 });
    fire(a, "mouseenter");
    jest.advanceTimersByTime(0);
    fire(b, "mouseenter");
    jest.advanceTimersByTime(0);
    const tips = document.querySelectorAll(".ui-tooltip");
    expect(tips).toHaveLength(1);
    expect(tips[0].textContent).toBe("B");
    expect(a.hasAttribute("aria-describedby")).toBe(false);
  });
});

describe("Popover, HoverCard, Tooltip (React)", () => {
  let container: HTMLElement;
  let root: Root;
  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(() => act(() => root.unmount()));

  it("Popover renders only while open and closes on Escape and outside press", () => {
    const onClose = jest.fn();
    const ref = createRef<HTMLButtonElement>();
    const render = (open: boolean) =>
      act(() =>
        root.render(
          <>
            <button ref={ref}>a</button>
            <Popover open={open} anchorRef={ref} onClose={onClose} label="Info">
              body
            </Popover>
          </>,
        ),
      );
    render(false);
    expect(document.querySelector(".ui-popover")).toBeNull();
    render(true);
    const el = document.querySelector(".ui-popover") as HTMLElement;
    expect(el.getAttribute("popover")).toBe("manual");
    expect(el.dataset.open).toBe("true");
    act(() => {
      key(document.body, "Escape");
    });
    act(() => {
      document.body.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("Popover has the same class list as the DOM builder", () => {
    const ref = createRef<HTMLButtonElement>();
    act(() =>
      root.render(
        <>
          <button ref={ref}>a</button>
          <Popover open anchorRef={ref} onClose={() => {}}>
            x
          </Popover>
        </>,
      ),
    );
    const anchor = document.createElement("button");
    document.body.append(anchor);
    const dom = createPopover({ anchor });
    expect(
      (document.querySelector(".ui-popover") as HTMLElement).className,
    ).toBe(dom.el.className);
  });

  it("HoverCard opens after hovering the trigger", () => {
    act(() =>
      root.render(
        <HoverCard content="preview" openDelay={100}>
          <a href="#x">link</a>
        </HoverCard>,
      ),
    );
    const trigger = container.querySelector(
      ".ui-hovercard-trigger",
    ) as HTMLElement;
    act(() => {
      trigger.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
    act(() => {
      jest.advanceTimersByTime(100);
    });
    const card = document.querySelector(".ui-hovercard") as HTMLElement;
    expect(card.textContent).toBe("preview");
    expect(card.classList.contains("ui-popover")).toBe(true);
  });

  it("Tooltip attaches on mount and detaches on unmount", () => {
    act(() =>
      root.render(
        <Tooltip text="Save" delay={0}>
          <button aria-label="Save">s</button>
        </Tooltip>,
      ),
    );
    const anchor = container.querySelector(".ui-tooltip-anchor") as HTMLElement;
    fire(anchor, "mouseenter");
    jest.advanceTimersByTime(0);
    expect(document.querySelector(".ui-tooltip")?.textContent).toBe("Save");
    act(() => root.render(<span />));
    expect(document.querySelector(".ui-tooltip")).toBeNull();
  });
});
