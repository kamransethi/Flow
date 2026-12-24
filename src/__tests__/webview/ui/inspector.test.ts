/**
 * @jest-environment jsdom
 */

import {
  createInspector,
  type InspectorController,
} from "../../../webview/features/inspector/inspectorFeature";
import {
  isInspectorOpen,
  onInspectorChange,
  openInspector,
  toggleInspector,
} from "../../../webview/core/inspectorHost";
import {
  clearInspectorTabsForTest,
  registerInspectorTab,
  type InspectorTab,
} from "../../../webview/core/inspectorTabs";

const OPEN_KEY = "flowOutlinePaneVisible";
const TAB_KEY = "flow.inspector-active-tab";
const LEGACY_TAB_KEY = "flow.toc-active-tab";
const WIDTH_KEY = "flow.inspector-width";

let controllers: InspectorController[] = [];

function fakeTab(
  id: InspectorTab["id"],
  order: number,
  hooks: { mount?: jest.Mock; refresh?: jest.Mock; dispose?: jest.Mock } = {},
): InspectorTab {
  return {
    id,
    label: id[0]!.toUpperCase() + id.slice(1),
    icon: "circle-outline",
    order,
    mount: (container) => {
      hooks.mount?.(container);
      container.textContent = `${id} content`;
      return {
        refresh: hooks.refresh,
        dispose: () => hooks.dispose?.(),
      };
    },
  };
}

function create(): { mount: HTMLElement; pane: InspectorController } {
  const mount = document.createElement("div");
  document.body.appendChild(mount);
  const pane = createInspector({ mount, onNavigate: jest.fn() });
  controllers.push(pane);
  return { mount, pane };
}

function tabButton(mount: HTMLElement, id: string): HTMLButtonElement {
  const button = mount.querySelector<HTMLButtonElement>(
    `[role="tab"][data-tab="${id}"]`,
  );
  if (!button) throw new Error(`no tab ${id}`);
  return button;
}

function panelFor(mount: HTMLElement, id: string): HTMLElement {
  const panel = mount.querySelector<HTMLElement>(
    `.inspector-tab-panel[data-tab="${id}"]`,
  );
  if (!panel) throw new Error(`no panel ${id}`);
  return panel;
}

beforeEach(() => {
  document.body.innerHTML = "";
  localStorage.clear();
  clearInspectorTabsForTest();
  registerInspectorTab(fakeTab("outline", 10));
  registerInspectorTab(fakeTab("properties", 20));
  registerInspectorTab(fakeTab("links", 30));
});

afterEach(() => {
  controllers.forEach((pane) => pane.destroy());
  controllers = [];
});

describe("Inspector shell", () => {
  it("is a labelled right-hand side panel named Properties", () => {
    const { mount } = create();
    const panel = mount.querySelector(".inspector");
    expect(panel?.classList.contains("ui-side-panel-right")).toBe(true);
    expect(panel?.getAttribute("aria-label")).toBe("Properties");
    expect(panel?.textContent).not.toContain("Inspector");
    expect(
      mount.querySelector('[aria-label="Close Properties"]'),
    ).not.toBeNull();
    expect(
      mount.querySelector('[role="tablist"]')?.getAttribute("aria-label"),
    ).toBe("Properties sections");
    expect(mount.querySelector(".ui-side-panel-resizer")).not.toBeNull();
  });

  it("renders one tab per registered tab, ordered, with no Search tab", () => {
    registerInspectorTab(fakeTab("ai", 50));
    registerInspectorTab(fakeTab("issues", 40));
    const { mount } = create();
    const ids = Array.from(mount.querySelectorAll('[role="tab"]')).map(
      (t) => (t as HTMLElement).dataset.tab,
    );
    expect(ids).toEqual(["outline", "properties", "links", "issues", "ai"]);
    expect(mount.querySelector('[data-tab="search"]')).toBeNull();
  });

  it("shows only the tabs that are registered", () => {
    clearInspectorTabsForTest();
    registerInspectorTab(fakeTab("outline", 10));
    const { mount } = create();
    expect(mount.querySelectorAll('[role="tab"]')).toHaveLength(1);
  });

  it("keeps every label while there are three tabs", () => {
    const { mount } = create();
    expect(
      mount.querySelector(".inspector-tabs")?.getAttribute("data-compact"),
    ).toBe("false");
    expect(tabButton(mount, "links").getAttribute("aria-label")).toBeNull();
  });

  it("names every tab for assistive tech once labels are collapsed", () => {
    registerInspectorTab(fakeTab("issues", 40));
    const { mount } = create();
    expect(
      mount.querySelector(".inspector-tabs")?.getAttribute("data-compact"),
    ).toBe("true");
    expect(tabButton(mount, "links").getAttribute("aria-label")).toBe("Links");
    expect(tabButton(mount, "links").title).toBe("Links");
  });

  it("mounts the active tab and defers the others until selected", () => {
    const propsMount = jest.fn();
    registerInspectorTab(fakeTab("properties", 20, { mount: propsMount }));
    const { mount } = create();
    expect(panelFor(mount, "outline").textContent).toBe("outline content");
    expect(propsMount).not.toHaveBeenCalled();

    tabButton(mount, "properties").click();
    expect(propsMount).toHaveBeenCalledTimes(1);
    expect(panelFor(mount, "properties").hidden).toBe(false);
    expect(panelFor(mount, "outline").hidden).toBe(true);
  });

  it("calls refresh each time a tab is shown", () => {
    const refresh = jest.fn();
    registerInspectorTab(fakeTab("properties", 20, { refresh }));
    const { mount } = create();
    tabButton(mount, "properties").click();
    expect(refresh).toHaveBeenCalledTimes(1);
    tabButton(mount, "outline").click();
    tabButton(mount, "properties").click();
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("disposes mounted tabs on destroy", () => {
    const dispose = jest.fn();
    registerInspectorTab(fakeTab("outline", 10, { dispose }));
    const { pane } = create();
    pane.destroy();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("shows an error with Retry when a tab fails to mount", () => {
    let attempts = 0;
    clearInspectorTabsForTest();
    registerInspectorTab({
      id: "outline",
      label: "Outline",
      icon: "list-tree",
      order: 10,
      mount: (container) => {
        attempts += 1;
        if (attempts === 1) throw new Error("boom");
        container.textContent = "recovered";
        return { dispose: () => {} };
      },
    });
    const { mount } = create();
    const error = mount.querySelector(".ui-inline-error");
    expect(error?.textContent).toContain("Could not load this tab");
    expect(error?.textContent).toContain("boom");

    mount
      .querySelector<HTMLButtonElement>(".ui-inline-error .ui-button")!
      .click();
    expect(panelFor(mount, "outline").textContent).toBe("recovered");
  });

  it("picks up tabs registered after it was created when it opens", () => {
    const { mount, pane } = create();
    expect(mount.querySelector('[data-tab="issues"][role="tab"]')).toBeNull();
    registerInspectorTab(fakeTab("issues", 40));
    pane.setVisible(true);
    expect(
      mount.querySelector('[data-tab="issues"][role="tab"]'),
    ).not.toBeNull();
  });

  it("shows and hides the status message", () => {
    const { mount, pane } = create();
    const status = mount.querySelector<HTMLElement>(".inspector-status")!;
    expect(status.hidden).toBe(true);
    pane.setStatusMessage("Reference not found");
    expect(status.hidden).toBe(false);
    expect(status.textContent).toBe("Reference not found");
    pane.setStatusMessage(null);
    expect(status.hidden).toBe(true);
  });

  it("keeps the retired search hooks harmless", () => {
    const { pane } = create();
    expect(() => pane.setSearchResults([])).not.toThrow();
    expect(pane.getFilterQuery()).toBe("");
  });
});

describe("Inspector open state", () => {
  it("starts closed and not focusable", () => {
    const { mount, pane } = create();
    const panel = mount.querySelector<HTMLElement>(".inspector")!;
    expect(pane.isVisible()).toBe(false);
    expect(panel.classList.contains("is-open")).toBe(false);
    expect(panel.inert).toBe(true);
  });

  it("toggles the panel, the mount flag and focusability", () => {
    const { mount, pane } = create();
    const panel = mount.querySelector<HTMLElement>(".inspector")!;
    pane.toggle();
    expect(pane.isVisible()).toBe(true);
    expect(panel.classList.contains("is-open")).toBe(true);
    expect(panel.inert).toBe(false);
    expect(mount.classList.contains("toc-pane-visible")).toBe(true);
    pane.toggle();
    expect(panel.classList.contains("is-open")).toBe(false);
    expect(mount.classList.contains("toc-pane-visible")).toBe(false);
  });

  it("remembers a user toggle but not a programmatic setVisible", () => {
    const { pane } = create();
    pane.setVisible(false);
    expect(localStorage.getItem(OPEN_KEY)).toBeNull();
    pane.toggle();
    expect(localStorage.getItem(OPEN_KEY)).toBe("true");
    pane.toggle();
    expect(localStorage.getItem(OPEN_KEY)).toBe("false");
  });

  it("closes from the header button and remembers it", () => {
    const { mount, pane } = create();
    pane.setVisible(true);
    mount.querySelector<HTMLButtonElement>(".ui-side-panel-close")!.click();
    expect(pane.isVisible()).toBe(false);
    expect(localStorage.getItem(OPEN_KEY)).toBe("false");
  });

  it("closes on Escape from inside the panel", () => {
    const { mount, pane } = create();
    pane.setVisible(true);
    tabButton(mount, "outline").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(pane.isVisible()).toBe(false);
  });
});

describe("Inspector host API", () => {
  it("does nothing and reports closed before an Inspector exists", () => {
    expect(isInspectorOpen()).toBe(false);
    expect(() => toggleInspector()).not.toThrow();
    expect(() => openInspector("links")).not.toThrow();
  });

  it("toggles through toggleInspector and reports isInspectorOpen", () => {
    const { pane } = create();
    expect(isInspectorOpen()).toBe(false);
    toggleInspector();
    expect(isInspectorOpen()).toBe(true);
    expect(pane.isVisible()).toBe(true);
    toggleInspector();
    expect(isInspectorOpen()).toBe(false);
  });

  it("opens on a given tab with openInspector", () => {
    const { mount } = create();
    openInspector("links");
    expect(isInspectorOpen()).toBe(true);
    expect(tabButton(mount, "links").getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(panelFor(mount, "links").hidden).toBe(false);
  });

  it("keeps the current tab when opened without one", () => {
    const { mount, pane } = create();
    pane.setActiveTab("properties");
    pane.setVisible(false);
    openInspector();
    expect(tabButton(mount, "properties").getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  it("ignores a tab that is not registered", () => {
    const { mount } = create();
    openInspector("issues");
    expect(isInspectorOpen()).toBe(true);
    expect(tabButton(mount, "outline").getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  it("notifies subscribers when it opens, closes and changes tab", () => {
    create();
    const listener = jest.fn();
    const off = onInspectorChange(listener);
    toggleInspector();
    expect(listener).toHaveBeenCalledTimes(1);
    openInspector("links");
    expect(listener).toHaveBeenCalledTimes(2);
    toggleInspector();
    expect(listener).toHaveBeenCalledTimes(3);
    off();
    toggleInspector();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("goes quiet again after destroy", () => {
    const { pane } = create();
    toggleInspector();
    pane.destroy();
    expect(isInspectorOpen()).toBe(false);
    expect(() => toggleInspector()).not.toThrow();
  });
});

describe("Inspector tab memory", () => {
  it("remembers the last tab and restores it", () => {
    const first = create();
    tabButton(first.mount, "links").click();
    expect(localStorage.getItem(TAB_KEY)).toBe("links");
    first.pane.destroy();

    const second = create();
    expect(second.pane.getActiveTab()).toBe("links");
    expect(tabButton(second.mount, "links").getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  it("maps the old Headings tab name to Outline", () => {
    localStorage.setItem(LEGACY_TAB_KEY, "headings");
    const { pane } = create();
    expect(pane.getActiveTab()).toBe("outline");
  });

  it("maps the retired Search tab to Outline", () => {
    localStorage.setItem(TAB_KEY, "search");
    const { pane } = create();
    expect(pane.getActiveTab()).toBe("outline");
  });

  it("falls back to the first tab when the remembered one is gone", () => {
    localStorage.setItem(TAB_KEY, "issues");
    const { pane } = create();
    expect(pane.getActiveTab()).toBe("outline");
  });

  it("accepts the old tab names in setActiveTab", () => {
    const { pane } = create();
    pane.setActiveTab("properties");
    pane.setActiveTab("headings");
    expect(pane.getActiveTab()).toBe("outline");
    pane.setActiveTab("search");
    expect(pane.getActiveTab()).toBe("outline");
  });

  it("moves between tabs with the arrow keys", () => {
    const { mount } = create();
    const outline = tabButton(mount, "outline");
    outline.focus();
    outline.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    expect(tabButton(mount, "properties").getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(localStorage.getItem(TAB_KEY)).toBe("properties");
  });
});

describe("Inspector width", () => {
  it("restores the remembered width, clamped to the allowed range", () => {
    localStorage.setItem(WIDTH_KEY, "9999");
    const { mount } = create();
    const panel = mount.querySelector<HTMLElement>(".inspector")!;
    expect(panel.style.getPropertyValue("--ui-side-panel-width")).toBe("640px");
  });

  it("falls back to the default width", () => {
    const { mount } = create();
    const panel = mount.querySelector<HTMLElement>(".inspector")!;
    expect(panel.style.getPropertyValue("--ui-side-panel-width")).toBe("320px");
  });

  it("saves the width after a keyboard resize", () => {
    const { mount } = create();
    const handle = mount.querySelector<HTMLElement>(".ui-side-panel-resizer")!;
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
    );
    handle.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowLeft" }));
    expect(localStorage.getItem(WIDTH_KEY)).toBe("336");
  });

  it("disables the open transition while dragging and saves on release", () => {
    const { mount } = create();
    const panel = mount.querySelector<HTMLElement>(".inspector")!;
    const handle = mount.querySelector<HTMLElement>(".ui-side-panel-resizer")!;
    handle.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, clientX: 500 }),
    );
    expect(panel.classList.contains("is-resizing")).toBe(true);
    document.dispatchEvent(
      new MouseEvent("mousemove", { bubbles: true, clientX: 450 }),
    );
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    expect(panel.classList.contains("is-resizing")).toBe(false);
    expect(localStorage.getItem(WIDTH_KEY)).toBe("370");
  });
});

describe("Registered tabs", () => {
  it("registers Outline, Front matter, Links and Local graph with the agreed orders", () => {
    let registered: InspectorTab[] = [];
    jest.isolateModules(() => {
      /* eslint-disable @typescript-eslint/no-require-imports */
      const registry = require("../../../webview/core/inspectorTabs");
      require("../../../webview/features/inspector/registerTabs");
      /* eslint-enable @typescript-eslint/no-require-imports */
      registered = registry.listInspectorTabs();
    });
    expect(
      registered.map(({ id, label, order }) => ({ id, label, order })),
    ).toEqual([
      { id: "outline", label: "Outline", order: 10 },
      { id: "properties", label: "Front matter", order: 20 },
      { id: "links", label: "Links", order: 30 },
      { id: "localGraph", label: "Local graph", order: 35 },
    ]);
  });
});
