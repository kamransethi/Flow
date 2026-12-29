/** @jest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { FloatingBar } from "../../../webview/components/FloatingBar";
import { PanelShell } from "../../../webview/components/PanelShell";
import { SidePanel } from "../../../webview/components/SidePanel";
import {
  PANEL_SHELL_HEADER_SLOTS,
  createFloatingBar,
  createPanelShell,
  createSidePanel,
} from "../../../webview/core/uiDomPanels";
import type { MenuEntry } from "../../../webview/core/uiDomOverlays";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const key = (target: Element, k: string) =>
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }),
  );

function classTree(el: Element): string {
  return `${el.tagName.toLowerCase()}.${Array.from(el.classList).sort().join(".")}${
    el.getAttribute("data-slot") ? `@${el.getAttribute("data-slot")}` : ""
  }${el.hasAttribute("hidden") ? "!hidden" : ""}(${Array.from(el.children).map(classTree).join(",")})`;
}

const overflow: MenuEntry[] = [
  { type: "item", label: "Export", id: "x" },
  { type: "item", label: "Reset", danger: true },
];

describe("createPanelShell (DOM)", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("renders every header slot in the documented order", () => {
    const { el } = createPanelShell({ title: "PDF", fileName: "a.pdf" });
    const slots = Array.from(
      el.querySelectorAll(".ui-panel-shell-header > [data-slot]"),
    ).map((n) => n.getAttribute("data-slot"));
    expect(slots).toEqual([...PANEL_SHELL_HEADER_SLOTS]);
    expect(el.children[0].tagName).toBe("HEADER");
    expect(el.children[1].getAttribute("data-slot")).toBe("body");
    expect(el.children[2].getAttribute("data-slot")).toBe("status");
  });

  it("places supplied content in its slot and hides empty ones", () => {
    const mk = (t: string) => {
      const b = document.createElement("button");
      b.textContent = t;
      return b;
    };
    const { el, slots } = createPanelShell({
      title: "Graph",
      zoom: [mk("-"), mk("+")],
      fit: mk("fit"),
      help: mk("?"),
      actions: mk("Apply"),
      body: document.createElement("canvas"),
    });
    expect(slots.zoom.querySelectorAll("button")).toHaveLength(2);
    expect(slots.fit.textContent).toBe("fit");
    expect(slots.help.textContent).toBe("?");
    expect(slots.actions.textContent).toBe("Apply");
    expect(slots.body.querySelector("canvas")).not.toBeNull();
    expect(slots.primary.hidden).toBe(true);
    expect(slots.export.hidden).toBe(true);
    expect(slots.overflow.hidden).toBe(true);
    expect(slots.status.hidden).toBe(true);
    expect(el.dataset.status).toBe("false");
  });

  it("shows the title and a muted file name, and updates them", () => {
    const { slots, setTitle } = createPanelShell({
      title: "BPMN",
      fileName: "flow.bpmn",
    });
    expect(slots.title.querySelector(".ui-panel-shell-name")?.textContent).toBe(
      "BPMN",
    );
    expect(slots.title.querySelector(".ui-panel-shell-file")?.textContent).toBe(
      "flow.bpmn",
    );
    setTitle("Drawing");
    expect(slots.title.querySelector(".ui-panel-shell-name")?.textContent).toBe(
      "Drawing",
    );
    expect(
      (slots.title.querySelector(".ui-panel-shell-file") as HTMLElement).hidden,
    ).toBe(true);
  });

  it("shows a non-duplicate filename as truncated decorative info that drops first", () => {
    const { slots } = createPanelShell({
      title: "Quarterly Website Redesign",
      fileName: "Quarterly-Website-Redesign-Launch-Checklist-Final-Review.docx",
    });
    const name = slots.title.querySelector<HTMLElement>(
      ".ui-panel-shell-name",
    )!;
    const file = slots.title.querySelector<HTMLElement>(
      ".ui-panel-shell-file",
    )!;
    const wrapper = file.closest<HTMLElement>("[data-overflow-item]")!;
    expect(file.hidden).toBe(false);
    expect(file.textContent).toBe(
      "Quarterly-Website-Redesign-Launch-Checklist-Final-Review.docx",
    );
    expect(file.title).toBe(
      "Quarterly-Website-Redesign-Launch-Checklist-Final-Review.docx",
    );
    expect(name.title).toBe(
      "Quarterly Website Redesign — Quarterly-Website-Redesign-Launch-Checklist-Final-Review.docx",
    );
    expect(wrapper.dataset.overflowItem).toBe("__file");
  });

  it("renders and updates the mark and status tag", () => {
    const { slots, setMark, setTag } = createPanelShell({
      title: "PDF",
      mark: "file-pdf",
      tag: "Offline",
    });
    const mark = slots.title.querySelector(
      ".ui-panel-shell-mark",
    ) as HTMLElement;
    const tag = slots.title.querySelector(".ui-panel-shell-tag") as HTMLElement;
    expect(mark.hidden).toBe(false);
    expect(mark.querySelector("svg")).not.toBeNull();
    expect(tag.hidden).toBe(false);
    expect(tag.textContent).toBe("Offline");
    setMark(undefined);
    setTag(undefined);
    expect(mark.hidden).toBe(true);
    expect(tag.hidden).toBe(true);
  });

  it("toggles the status overlay", () => {
    const { el, slots, setStatus } = createPanelShell({ title: "T" });
    const msg = document.createElement("p");
    msg.textContent = "Loading";
    setStatus(msg);
    expect(slots.status.hidden).toBe(false);
    expect(el.dataset.status).toBe("true");
    setStatus(null);
    expect(slots.status.hidden).toBe(true);
    expect(el.dataset.status).toBe("false");
  });

  it("opens the overflow menu from the trigger, danger item last, and toggles it shut", () => {
    const { el, slots } = createPanelShell({ title: "T", overflow });
    document.body.append(el);
    const trigger = slots.overflow.querySelector("button") as HTMLElement;
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    trigger.click();
    const menu = document.querySelector(".ui-menu") as HTMLElement;
    const labels = Array.from(menu.querySelectorAll(".ui-menu-item")).map(
      (n) => n.textContent,
    );
    expect(labels).toEqual(["Export", "Reset"]);
    expect(menu.querySelector(".ui-menu-item-danger")?.textContent).toBe(
      "Reset",
    );
    trigger.click();
    expect(document.querySelector(".ui-menu")).toBeNull();
  });

  it("hides the trigger for a file-only header with no menu-capable actions", () => {
    const { slots } = createPanelShell({
      title: "OpenFlowKit",
      fileName: "Quarterly-Website-Redesign-Launch-Checklist-Final-Review.ofk",
      items: [],
    });
    expect(slots.overflow.hidden).toBe(true);
    expect(slots.overflow.querySelector<HTMLElement>("button")?.hidden).toBe(
      true,
    );
  });

  it("opens a non-empty menu from the trigger when foldable actions are all visible", () => {
    const button = document.createElement("button");
    button.textContent = "Beta";
    const { el, slots } = createPanelShell({
      title: "Tools",
      items: [
        {
          id: "beta",
          slot: "actions",
          node: button,
          tier: "standard",
          label: "Beta action",
        },
      ],
    });
    document.body.append(el);
    expect(slots.overflow.hidden).toBe(false);
    const trigger = slots.overflow.querySelector("button") as HTMLElement;
    trigger.click();
    const menu = document.querySelector(".ui-menu");
    expect(menu).not.toBeNull();
    expect(menu?.querySelectorAll(".ui-menu-item").length).toBeGreaterThan(0);
    expect(menu?.textContent).toContain("Beta action");
    trigger.click();
  });

  it("setOverflow adds and removes the trigger", () => {
    const { slots, setOverflow } = createPanelShell({ title: "T" });
    expect(slots.overflow.hidden).toBe(true);
    setOverflow(overflow);
    expect(slots.overflow.hidden).toBe(false);
    setOverflow([]);
    expect(slots.overflow.hidden).toBe(true);
  });
});

describe("React/DOM class parity", () => {
  let container: HTMLElement;
  let root: Root;
  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(() => act(() => root.unmount()));

  it("PanelShell matches createPanelShell with the same content", () => {
    const btn = (t: string) => {
      const b = document.createElement("button");
      b.textContent = t;
      return b;
    };
    act(() =>
      root.render(
        <PanelShell
          title="PDF"
          fileName="a.pdf"
          zoom={<button>z</button>}
          help={<button>?</button>}
          actions={<button>Apply</button>}
          overflow={overflow}
        >
          <canvas />
        </PanelShell>,
      ),
    );
    const dom = createPanelShell({
      title: "PDF",
      fileName: "a.pdf",
      zoom: btn("z"),
      help: btn("?"),
      actions: btn("Apply"),
      overflow,
      body: document.createElement("canvas"),
    }).el;
    const react = container.querySelector(".ui-panel-shell") as Element;
    const strip = (s: string) => s.replace(/\bbutton\.[^(]*\(/g, "button(");
    expect(strip(classTree(react))).toBe(strip(classTree(dom)));
    expect(react.getAttribute("role")).toBe(dom.getAttribute("role"));
    expect(react.getAttribute("aria-label")).toBe("PDF");
  });

  it("PanelShell renders a status overlay and opens its overflow menu", () => {
    act(() =>
      root.render(
        <PanelShell title="Sheet" overflow={overflow} status={<p>Loading</p>}>
          x
        </PanelShell>,
      ),
    );
    const shell = container.querySelector(".ui-panel-shell") as HTMLElement;
    expect(shell.dataset.status).toBe("true");
    expect(shell.querySelector("[data-slot=status]")?.textContent).toBe(
      "Loading",
    );
    act(() => (shell.querySelector(".ui-menu-trigger") as HTMLElement).click());
    expect(document.querySelectorAll(".ui-menu-item")).toHaveLength(2);
  });

  it("PanelShell hides the trigger for a file-only header", () => {
    act(() =>
      root.render(
        <PanelShell
          title="OpenFlowKit"
          fileName="Quarterly-Website-Redesign-Launch-Checklist-Final-Review.ofk"
          items={[]}
        />,
      ),
    );
    const shell = container.querySelector(".ui-panel-shell") as HTMLElement;
    expect(
      shell.querySelector<HTMLElement>('[data-slot="overflow"]')?.hidden,
    ).toBe(true);
    expect(shell.querySelector<HTMLElement>(".ui-menu-trigger")?.hidden).toBe(
      true,
    );
  });

  it("FloatingBar matches createFloatingBar and navigates with arrows", () => {
    act(() =>
      root.render(
        <FloatingBar label="Selection" position="bottom">
          <button>a</button>
          <button>b</button>
        </FloatingBar>,
      ),
    );
    const bar = container.querySelector(".ui-floating-bar") as HTMLElement;
    const dom = createFloatingBar({ label: "Selection", position: "bottom" });
    expect(bar.className).toBe(dom.className);
    expect(bar.getAttribute("role")).toBe("toolbar");
    const [a, b] = Array.from(bar.querySelectorAll("button"));
    a.focus();
    act(() => {
      key(a, "ArrowRight");
    });
    expect(document.activeElement).toBe(b);
    act(() => {
      key(b, "Home");
    });
    expect(document.activeElement).toBe(a);
  });

  it("SidePanel matches createSidePanel, closes via button and Escape", () => {
    const onClose = jest.fn();
    act(() =>
      root.render(
        <SidePanel
          title="Outline"
          onClose={onClose}
          resizable
          footer={<span>f</span>}
        >
          body
        </SidePanel>,
      ),
    );
    const panel = container.querySelector(".ui-side-panel") as HTMLElement;
    const dom = createSidePanel({
      title: "Outline",
      resizable: true,
      footer: document.createElement("span"),
    }).el;
    expect(classTree(panel)).toBe(classTree(dom));
    act(() =>
      (panel.querySelector(".ui-side-panel-close") as HTMLElement).click(),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => {
      key(panel.querySelector(".ui-side-panel-body") ?? panel, "Escape");
    });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("SidePanel resizing", () => {
  it("resizes by keyboard within the bounds, mirrored for the left side", () => {
    const right = createSidePanel({
      title: "R",
      resizable: true,
      side: "right",
    });
    const left = createSidePanel({ title: "L", resizable: true, side: "left" });
    const rh = right.el.querySelector(".ui-side-panel-resizer") as HTMLElement;
    const lh = left.el.querySelector(".ui-side-panel-resizer") as HTMLElement;
    key(rh, "ArrowLeft");
    expect(rh.getAttribute("aria-valuenow")).toBe("336");
    expect(right.el.style.getPropertyValue("--ui-side-panel-width")).toBe(
      "336px",
    );
    key(lh, "ArrowRight");
    expect(lh.getAttribute("aria-valuenow")).toBe("336");
    for (let i = 0; i < 50; i++) key(lh, "ArrowRight");
    expect(lh.getAttribute("aria-valuenow")).toBe("640");
  });

  it("resizes by dragging", () => {
    const p = createSidePanel({ title: "R", resizable: true });
    document.body.append(p.el);
    const h = p.el.querySelector(".ui-side-panel-resizer") as HTMLElement;
    h.dispatchEvent(
      new MouseEvent("mousedown", {
        bubbles: true,
        clientX: 500,
        cancelable: true,
      }),
    );
    document.dispatchEvent(
      new MouseEvent("mousemove", { bubbles: true, clientX: 450 }),
    );
    expect(h.getAttribute("aria-valuenow")).toBe("370");
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    document.dispatchEvent(
      new MouseEvent("mousemove", { bubbles: true, clientX: 100 }),
    );
    expect(h.getAttribute("aria-valuenow")).toBe("370");
  });
});
