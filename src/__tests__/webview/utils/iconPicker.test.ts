/**
 * Spec 121 C4 / FR-001..FR-010 — the multi-set icon picker in jsdom.
 *
 * Regression coverage for the old codicon picker's defects: no keyboard nav,
 * no ARIA, no focus return, no recents, no current highlight, no remove,
 * a second anchor only closed the picker, every button re-rendered per
 * keystroke.
 */
import { MessageType } from "../../../shared/messageTypes";
import {
  closeIconPicker,
  showIconPicker,
  type IconPickerOptions,
} from "../../../webview/utils/iconPicker";
import {
  resetIconSetsForTests,
  type IconIndex,
} from "../../../webview/core/iconSets";
import {
  ensureIconPickerStateRequested,
  resetIconPickerStateForTests,
} from "../../../webview/core/iconPickerState";
import {
  FIXTURE_INDEX,
  ICON_BASE,
  flushPromises,
  installIconFetchMock,
  type FetchMock,
} from "../../helpers/iconFixtures";

const win = window as unknown as {
  vscode?: { postMessage(msg: Record<string, unknown>): void };
};

let mock: FetchMock;
let posted: Record<string, unknown>[];
let anchor: HTMLButtonElement;

function picker(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".icon-picker");
}
function grid(): HTMLElement {
  return document.querySelector<HTMLElement>(".icon-picker-grid")!;
}
function search(): HTMLInputElement {
  return document.querySelector<HTMLInputElement>(".icon-picker-search")!;
}
function cells(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(".icon-picker-cell"),
  );
}
function activeCell(): HTMLElement | null {
  const id = grid().getAttribute("aria-activedescendant");
  return id ? document.getElementById(id) : null;
}
function key(target: HTMLElement, k: string): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }),
  );
}
function tabLabels(): string[] {
  return Array.from(document.querySelectorAll(".icon-picker-tab")).map(
    (t) => t.textContent ?? "",
  );
}
function selectedTab(): string | null {
  return (
    document.querySelector('.icon-picker-tab[aria-selected="true"]')
      ?.textContent ?? null
  );
}
function pressedWeight(): string | null {
  return (
    document.querySelector<HTMLElement>(
      '.icon-picker-weight[aria-pressed="true"]',
    )?.dataset.weight ?? null
  );
}
function clickTab(label: string): void {
  Array.from(document.querySelectorAll<HTMLButtonElement>(".icon-picker-tab"))
    .find((t) => t.textContent === label)!
    .click();
}
function clickWeight(weight: string): void {
  document
    .querySelector<HTMLButtonElement>(
      `.icon-picker-weight[data-weight="${weight}"]`,
    )!
    .click();
}
function hostState(ids: string[], views: unknown): void {
  ensureIconPickerStateRequested(); // starts listening for host replies
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { type: MessageType.ICON_PICKER_STATE, ids, views },
    }),
  );
}
function makeAnchor(): HTMLButtonElement {
  const btn = document.createElement("button");
  document.body.appendChild(btn);
  return btn;
}

async function open(options: Partial<IconPickerOptions> = {}, at = anchor) {
  const onSelect = jest.fn();
  showIconPicker(at, { onSelect, ...options });
  await flushPromises();
  return onSelect;
}

beforeEach(() => {
  jest.useFakeTimers();
  document.body.innerHTML = "";
  resetIconSetsForTests();
  resetIconPickerStateForTests();
  mock = installIconFetchMock();
  posted = [];
  win.vscode = { postMessage: (m) => posted.push(m) };
  anchor = makeAnchor();
});

afterEach(() => {
  closeIconPicker();
  jest.useRealTimers();
  delete win.vscode;
});

describe("opening", () => {
  it("FR-005: is a labelled dialog containing a labelled grid, search focused", async () => {
    await open();
    expect(picker()?.getAttribute("role")).toBe("dialog");
    expect(picker()?.getAttribute("aria-label")).toBeTruthy();
    expect(grid().getAttribute("role")).toBe("grid");
    expect(document.activeElement).toBe(search());
  });

  it("shows a loading state until the index arrives", () => {
    showIconPicker(anchor, { onSelect: jest.fn() });
    expect(
      document.querySelector(".icon-picker-status .ui-spinner"),
    ).not.toBeNull();
  });

  it("codicon-only callers fetch the index but no SVG set file", async () => {
    await open();
    expect(mock.urls).toEqual([`${ICON_BASE}/index.json`]);
    expect(cells().map((c) => c.getAttribute("aria-label"))).toContain(
      "rocket, Codicons",
    );
  });

  it("requests the picker state (recents + remembered views) from the host", async () => {
    await open();
    expect(posted).toContainEqual({ type: MessageType.GET_ICON_PICKER_STATE });
  });

  it("FR-007: highlights the current icon and makes it the active cell", async () => {
    await open({ current: "debug" });
    const current = document.querySelector(".icon-picker-cell-current");
    expect(current?.getAttribute("aria-label")).toBe("debug, Codicons");
    expect(current?.getAttribute("aria-selected")).toBe("true");
    expect(activeCell()).toBe(current);
  });

  it("FR-006: footer shows the active icon id and set label", async () => {
    await open({ current: "add" });
    expect(document.querySelector(".icon-picker-footer-id")?.textContent).toBe(
      "add",
    );
    expect(document.querySelector(".icon-picker-footer-set")?.textContent).toBe(
      "Codicons",
    );
  });
});

describe("keyboard (FR-005)", () => {
  it("ArrowDown from search enters the grid; arrows move; Enter picks and returns focus", async () => {
    const onSelect = await open();
    key(search(), "ArrowDown");
    expect(document.activeElement).toBe(grid());
    expect(activeCell()?.getAttribute("aria-label")).toBe("rocket, Codicons");
    key(grid(), "ArrowRight");
    expect(activeCell()?.getAttribute("aria-label")).toBe("add, Codicons");
    key(grid(), "End");
    expect(activeCell()?.getAttribute("aria-label")).toBe(
      "rocket-launch-x, Codicons",
    );
    key(grid(), "Home");
    key(grid(), "ArrowRight");
    key(grid(), "Enter");
    expect(onSelect).toHaveBeenCalledWith("add");
    expect(picker()).toBeNull();
    expect(document.activeElement).toBe(anchor);
    // Codicon-only picker: no tab strip, so no view is remembered.
    expect(posted).toContainEqual({
      type: MessageType.RECORD_ICON_PICK,
      id: "add",
      context: "default",
      view: null,
    });
  });

  it("Enter in the search box picks the first result", async () => {
    const onSelect = await open();
    search().value = "debug";
    search().dispatchEvent(new Event("input", { bubbles: true }));
    jest.advanceTimersByTime(200);
    key(search(), "Enter");
    expect(onSelect).toHaveBeenCalledWith("debug");
  });

  it("Escape closes and returns focus to the anchor", async () => {
    await open();
    key(search(), "Escape");
    expect(picker()).toBeNull();
    expect(document.activeElement).toBe(anchor);
  });
});

describe("mouse", () => {
  it("one delegated click handler picks the clicked icon", async () => {
    const onSelect = await open();
    const cell = cells().find(
      (c) => c.getAttribute("aria-label") === "x, Codicons",
    )!;
    cell.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onSelect).toHaveBeenCalledWith("x");
  });

  it("hover updates the footer", async () => {
    await open();
    const cell = cells().find(
      (c) => c.getAttribute("aria-label") === "x, Codicons",
    )!;
    cell.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    expect(document.querySelector(".icon-picker-footer-id")?.textContent).toBe(
      "x",
    );
  });
});

describe("anchors (FR-008)", () => {
  it("same anchor toggles the picker closed", async () => {
    await open();
    showIconPicker(anchor, { onSelect: jest.fn() });
    expect(picker()).toBeNull();
  });

  it("a different anchor moves the picker instead of just closing it", async () => {
    await open();
    const other = makeAnchor();
    const onSelect = await open({}, other);
    expect(document.querySelectorAll(".icon-picker")).toHaveLength(1);
    cells()[0].dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onSelect).toHaveBeenCalledWith("rocket");
  });

  it("an outside mousedown closes without stealing focus", async () => {
    await open();
    const outside = document.createElement("div");
    document.body.appendChild(outside);
    outside.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(picker()).toBeNull();
  });
});

describe("remove (FR-007)", () => {
  it("shows Remove icon only when allowRemove, and calls onRemove", async () => {
    await open();
    expect(document.querySelector(".icon-picker-remove")).toBeNull();
    closeIconPicker();
    const onRemove = jest.fn();
    await open({ allowRemove: true, onRemove });
    const btn = document.querySelector<HTMLButtonElement>(
      ".icon-picker-remove",
    )!;
    expect(btn.textContent).toBe("Remove icon");
    btn.click();
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(picker()).toBeNull();
    expect(document.activeElement).toBe(anchor);
  });
});

describe("search (FR-001, FR-004)", () => {
  it("is debounced, then shows results grouped by set", async () => {
    await open({ sets: ["codicon", "ph", "fa6-solid"] });
    search().value = "rocket";
    search().dispatchEvent(new Event("input", { bubbles: true }));
    expect(document.querySelectorAll(".icon-picker-header")).toHaveLength(3); // unchanged yet
    jest.advanceTimersByTime(200);
    const headers = Array.from(
      document.querySelectorAll(".icon-picker-header"),
    ).map((h) => h.textContent);
    // Display order, not caller order: Phosphor, Font Awesome, Codicons.
    expect(headers).toEqual(["Phosphor", "Font Awesome Solid", "Codicons"]);
    expect(cells()[0].getAttribute("aria-label")).toBe("ph:rocket, Phosphor");
  });

  it("shows an empty state", async () => {
    await open();
    search().value = "zzzzzz";
    search().dispatchEvent(new Event("input", { bubbles: true }));
    jest.advanceTimersByTime(200);
    expect(document.querySelector(".icon-picker-status")?.textContent).toMatch(
      /no icons/i,
    );
  });

  it("renders only visible rows of a large set", async () => {
    const big: IconIndex = {
      ...FIXTURE_INDEX,
      icons: Array.from({ length: 11000 }, (_, i) => [
        "codicon",
        `icon-${i}`,
        "",
        "",
        0,
      ]),
    };
    mock.fn.mockImplementationOnce(async () => ({
      ok: true,
      status: 200,
      json: async () => big,
    }));
    await open();
    expect(cells().length).toBeGreaterThan(0);
    expect(cells().length).toBeLessThan(400);
  });
});

describe("Phosphor weight + tabs (FR-002)", () => {
  it("weight switch is shown with Phosphor and swaps the variant ids", async () => {
    await open({ sets: ["codicon", "ph"] });
    const bold = document.querySelector<HTMLButtonElement>(
      '.icon-picker-weight[data-weight="bold"]',
    )!;
    expect(bold).not.toBeNull();
    bold.click();
    const labels = cells().map((c) => c.getAttribute("aria-label"));
    expect(labels).toContain("ph:rocket-bold, Phosphor");
    expect(labels).not.toContain("ph:rocket, Phosphor");
  });

  it("codicon-only pickers have no weight switch and no tab strip", async () => {
    await open();
    expect(document.querySelector(".icon-picker-weights")).toBeNull();
    expect(document.querySelector(".icon-picker-tabs")).toBeNull();
  });

  it("a set tab limits the grid and offers its categories", async () => {
    await open({ sets: ["codicon", "ph"] });
    const tab = Array.from(
      document.querySelectorAll<HTMLButtonElement>(".icon-picker-tab"),
    ).find((t) => t.textContent === "Phosphor")!;
    tab.click();
    expect(tab.getAttribute("aria-selected")).toBe("true");
    expect(
      cells().every((c) => c.getAttribute("aria-label")?.endsWith("Phosphor")),
    ).toBe(true);
    const select = document.querySelector<HTMLSelectElement>(
      ".icon-picker-category",
    )!;
    expect(Array.from(select.options).map((o) => o.value)).toEqual([
      "",
      "finance",
      "objects",
    ]);
    select.value = "finance";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(cells().map((c) => c.getAttribute("aria-label"))).toEqual([
      "ph:currency-dollar, Phosphor",
    ]);
  });
});

describe("failures (FR-010)", () => {
  it("a failed set shows an inline error with Retry; other sets keep working", async () => {
    mock.fail("ph.json");
    await open({ sets: ["codicon", "ph"] });
    await flushPromises();
    const status = document.querySelector(".icon-picker-status");
    expect(status?.textContent).toMatch(/Phosphor/);
    expect(
      cells().some((c) => c.getAttribute("aria-label") === "rocket, Codicons"),
    ).toBe(true);
    mock.succeed("ph.json");
    document.querySelector<HTMLButtonElement>(".icon-picker-retry")!.click();
    await flushPromises();
    expect(
      cells().some(
        (c) => c.getAttribute("aria-label") === "ph:rocket, Phosphor",
      ),
    ).toBe(true);
  });

  it("a failed index shows an error with Retry", async () => {
    mock.fail("index.json");
    await open();
    expect(document.querySelector(".icon-picker-retry")).not.toBeNull();
    mock.succeed("index.json");
    document.querySelector<HTMLButtonElement>(".icon-picker-retry")!.click();
    await flushPromises();
    expect(cells().length).toBeGreaterThan(0);
  });
});

describe("recents (FR-003)", () => {
  it("shows a Recent row from the host reply when the search is empty", async () => {
    await open();
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.ICON_PICKER_STATE,
          ids: ["x", "ph:rocket"],
          views: {},
        },
      }),
    );
    const headers = Array.from(
      document.querySelectorAll(".icon-picker-header"),
    ).map((h) => h.textContent);
    expect(headers[0]).toBe("Recent");
    // codicon-only picker: the Phosphor recent is filtered out
    expect(cells()[0].getAttribute("aria-label")).toBe("x, Codicons");
    expect(cells()[1].getAttribute("aria-label")).toBe("rocket, Codicons");
  });
});

describe("set display order", () => {
  it("tabs are All, Phosphor, Font Awesome, Codicons whatever the caller order", async () => {
    await open({ sets: ["codicon", "fa6-solid", "ph"] });
    expect(tabLabels()).toEqual([
      "All",
      "Phosphor",
      "Font Awesome",
      "Codicons",
    ]);
    const headers = Array.from(
      document.querySelectorAll(".icon-picker-header"),
    ).map((h) => h.textContent);
    expect(headers).toEqual(["Phosphor", "Font Awesome Solid", "Codicons"]);
  });
});

describe("remembered view per caller context", () => {
  const SETS = ["codicon", "ph", "fa6-solid"] as const;

  async function pickPhosphorDuotone(context?: IconPickerOptions["context"]) {
    const onSelect = await open({ sets: SETS, context });
    clickTab("Phosphor");
    clickWeight("duotone");
    cells()[0].dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return onSelect;
  }

  it("a pick records the tab + weight for the caller's context", async () => {
    const onSelect = await pickPhosphorDuotone("panels");
    expect(onSelect).toHaveBeenCalledWith("ph:rocket-duotone");
    expect(posted).toContainEqual({
      type: MessageType.RECORD_ICON_PICK,
      id: "ph:rocket-duotone",
      context: "panels",
      view: { tab: "ph", weight: "duotone" },
    });
  });

  it("no context means the 'default' context", async () => {
    await pickPhosphorDuotone();
    expect(posted).toContainEqual(
      expect.objectContaining({
        type: MessageType.RECORD_ICON_PICK,
        context: "default",
      }),
    );
  });

  it("reopening the same context restores tab + weight; category and search reset", async () => {
    await open({ sets: SETS, context: "panels" });
    clickTab("Phosphor");
    clickWeight("duotone");
    const select = document.querySelector<HTMLSelectElement>(
      ".icon-picker-category",
    )!;
    select.value = "objects";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    cells()[0].dispatchEvent(new MouseEvent("click", { bubbles: true }));

    await open({ sets: SETS, context: "panels" });
    expect(selectedTab()).toBe("Phosphor");
    expect(pressedWeight()).toBe("duotone");
    expect(
      document.querySelector<HTMLSelectElement>(".icon-picker-category")!.value,
    ).toBe("");
    expect(search().value).toBe("");
  });

  it("other contexts keep their own view", async () => {
    await pickPhosphorDuotone("panels");
    await open({ sets: SETS, context: "frontmatter" });
    expect(selectedTab()).toBe("All");
    expect(pressedWeight()).toBe("regular");
  });

  it("current icon wins over the remembered view", async () => {
    await pickPhosphorDuotone("panels");
    await open({ sets: SETS, context: "panels", current: "debug" });
    expect(selectedTab()).toBe("Codicons");
    expect(
      document
        .querySelector(".icon-picker-cell-current")
        ?.getAttribute("aria-label"),
    ).toBe("debug, Codicons");
    closeIconPicker();
    await open({ sets: SETS, context: "panels", current: "ph:rocket-bold" });
    expect(selectedTab()).toBe("Phosphor");
    expect(pressedWeight()).toBe("bold");
  });

  it("restores a view stored by the host; an unoffered tab falls back to All keeping the weight", async () => {
    hostState([], { quickPrompts: { tab: "fa6", weight: "thin" } });
    await open({ sets: ["codicon", "ph"], context: "quickPrompts" });
    expect(selectedTab()).toBe("All");
    expect(pressedWeight()).toBe("thin");
  });

  it("applies a host reply that arrives after opening, unless the user already changed the view", async () => {
    await open({ sets: SETS, context: "panels" });
    expect(selectedTab()).toBe("All");
    hostState([], { panels: { tab: "ph", weight: "fill" } });
    expect(selectedTab()).toBe("Phosphor");
    expect(pressedWeight()).toBe("fill");
    closeIconPicker();

    resetIconPickerStateForTests();
    await open({ sets: SETS, context: "panels" });
    clickTab("Codicons");
    hostState([], { panels: { tab: "ph", weight: "fill" } });
    expect(selectedTab()).toBe("Codicons");
  });

  it("codicon-only pickers ignore the remembered view", async () => {
    hostState([], { default: { tab: "ph", weight: "bold" } });
    await open();
    expect(document.querySelector(".icon-picker-tabs")).toBeNull();
    expect(cells()[0].getAttribute("aria-label")).toBe("rocket, Codicons");
  });
});
