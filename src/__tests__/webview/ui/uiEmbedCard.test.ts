/** @jest-environment jsdom */

import {
  EMBED_SAVE_LABEL,
  EMBED_SAVED_HOLD_MS,
  createEmbedCard,
  disposeEmbedCards,
  type EmbedCardOptions,
} from "../../../webview/core/uiDomEmbedCard";

function makeCard(overrides: Partial<EmbedCardOptions> = {}) {
  const copyText = jest.fn().mockResolvedValue(true);
  const card = createEmbedCard({
    type: "drawing",
    label: "Drawing",
    copyText,
    ...overrides,
  });
  document.body.appendChild(card.root);
  return { card, copyText };
}

const toolbarButton = (root: HTMLElement, action: string) =>
  root.querySelector<HTMLButtonElement>(
    `.ui-embed-card-toolbar [data-action="${action}"]`,
  );

const flush = async () => {
  for (let i = 0; i < 3; i++) await Promise.resolve();
};

beforeEach(() => {
  document.body.innerHTML = "";
  jest.useRealTimers();
});

describe("createEmbedCard — structure", () => {
  it("renders one card root with type, accessible name, toolbar and body", () => {
    const { card } = makeCard({ type: "bpmn", label: "BPMN process" });
    expect(card.root.classList.contains("ui-embed-card")).toBe(true);
    expect(card.root.dataset.embedType).toBe("bpmn");
    expect(card.root.getAttribute("role")).toBe("group");
    expect(card.root.getAttribute("aria-label")).toBe("BPMN process");
    const toolbar = card.root.querySelector(".ui-embed-card-toolbar");
    expect(toolbar?.getAttribute("role")).toBe("toolbar");
    expect(card.root.querySelector(".ui-embed-card-body")).toBe(card.body);
  });

  it("hides toolbar actions that were not supplied", () => {
    const { card } = makeCard();
    expect(toolbarButton(card.root, "open")).toBeNull();
    expect(toolbarButton(card.root, "copy")).toBeNull();
    expect(toolbarButton(card.root, "export")).toBeNull();
    expect(toolbarButton(card.root, "more")).toBeNull();
  });

  it("orders the toolbar Open editor, Copy, Export, More", () => {
    const { card } = makeCard({
      openEditor: { label: "Open in drawing editor", onSelect: jest.fn() },
      copy: { label: "Copy source", getText: () => "x" },
      exportActions: () => [
        { id: "svg", label: "Copy as SVG", onSelect: jest.fn() },
      ],
      moreActions: () => [{ id: "a", label: "Thing", onSelect: jest.fn() }],
    });
    const actions = Array.from(
      card.root.querySelectorAll<HTMLElement>(
        ".ui-embed-card-toolbar [data-action]",
      ),
    ).map((b) => b.dataset.action);
    expect(actions).toEqual(["open", "copy", "export", "more"]);
    // Icon-only buttons are the shared IconButton and carry their label.
    const open = toolbarButton(card.root, "open")!;
    expect(open.classList.contains("ui-icon-button")).toBe(true);
    expect(open.getAttribute("aria-label")).toBe("Open in drawing editor");
  });
});

describe("createEmbedCard — toolbar actions", () => {
  it("Open editor runs its callback without bubbling to the block", () => {
    const onSelect = jest.fn();
    const outer = jest.fn();
    const { card } = makeCard({ openEditor: { label: "Open", onSelect } });
    document.body.addEventListener("click", outer);
    toolbarButton(card.root, "open")!.click();
    document.body.removeEventListener("click", outer);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
  });

  it("Copy writes the current text and confirms with a check icon", async () => {
    let text = "first";
    const { card, copyText } = makeCard({
      copy: { label: "Copy source", getText: () => text },
    });
    text = "second";
    const btn = toolbarButton(card.root, "copy")!;
    btn.click();
    await flush();
    expect(copyText).toHaveBeenCalledWith("second");
    expect(btn.getAttribute("aria-label")).toBe("Copied");
    expect(btn.querySelector(".codicon-check")).not.toBeNull();
  });

  it("Copy reports a failure on the button itself", async () => {
    const copyText = jest.fn().mockResolvedValue(false);
    const { card } = makeCard({
      copyText,
      copy: { label: "Copy source", getText: () => "x" },
    });
    const btn = toolbarButton(card.root, "copy")!;
    btn.click();
    await flush();
    expect(btn.getAttribute("aria-label")).toBe("Could not copy");
  });

  it("Copy is disabled with a reason when there is nothing to copy", () => {
    const { card } = makeCard({
      copy: {
        label: "Copy source",
        getText: () => null,
        disabledReason: "Nothing to copy yet",
      },
    });
    const btn = toolbarButton(card.root, "copy")!;
    expect(btn.disabled).toBe(true);
    expect(btn.title).toContain("Nothing to copy yet");
  });

  it("Export and More open a shared menu with the type-specific entries", () => {
    const svg = jest.fn();
    const convert = jest.fn();
    const { card } = makeCard({
      exportActions: () => [{ id: "svg", label: "Copy as SVG", onSelect: svg }],
      moreActions: () => [
        { id: "convert", label: "Convert", onSelect: convert },
        {
          id: "off",
          label: "Unavailable",
          disabled: true,
          disabledReason: "Not now",
          onSelect: jest.fn(),
        },
      ],
    });
    toolbarButton(card.root, "export")!.click();
    let menu = document.querySelector<HTMLElement>(".ui-menu");
    expect(menu).not.toBeNull();
    menu!.querySelector<HTMLElement>('[data-id="svg"]')!.click();
    expect(svg).toHaveBeenCalled();
    expect(document.querySelector(".ui-menu")).toBeNull();

    toolbarButton(card.root, "more")!.click();
    menu = document.querySelector<HTMLElement>(".ui-menu");
    const off = menu!.querySelector<HTMLElement>('[data-id="off"]')!;
    expect(off.getAttribute("aria-disabled")).toBe("true");
    expect(off.title).toBe("Not now");
    menu!.querySelector<HTMLElement>('[data-id="convert"]')!.click();
    expect(convert).toHaveBeenCalled();
  });

  it("hides Export / More when their entry list is empty", () => {
    const { card } = makeCard({
      exportActions: () => [],
      moreActions: () => [],
    });
    expect(toolbarButton(card.root, "export")!.hidden).toBe(true);
    expect(toolbarButton(card.root, "more")!.hidden).toBe(true);
  });

  it("hides Export when every export entry is disabled (no preview yet)", () => {
    const { card } = makeCard({
      exportActions: () => [
        {
          id: "svg",
          label: "Copy as SVG",
          disabled: true,
          disabledReason: "Nothing to export yet",
          onSelect: jest.fn(),
        },
      ],
    });
    expect(toolbarButton(card.root, "export")!.hidden).toBe(true);
  });

  it("refresh() re-evaluates entries and copy availability", () => {
    let entries = [] as { id: string; label: string; onSelect: () => void }[];
    let text: string | null = null;
    const { card } = makeCard({
      copy: { label: "Copy", getText: () => text },
      exportActions: () => entries,
    });
    expect(toolbarButton(card.root, "export")!.hidden).toBe(true);
    expect(toolbarButton(card.root, "copy")!.disabled).toBe(true);
    entries = [{ id: "svg", label: "Copy as SVG", onSelect: jest.fn() }];
    text = "graph";
    card.refresh();
    expect(toolbarButton(card.root, "export")!.hidden).toBe(false);
    expect(toolbarButton(card.root, "copy")!.disabled).toBe(false);
  });
});

describe("createEmbedCard — save-status badge", () => {
  it("is hidden until a status is set", () => {
    const { card } = makeCard();
    const badge = card.root.querySelector<HTMLElement>(
      ".ui-embed-card-status",
    )!;
    expect(badge.hidden).toBe(true);
    expect(card.getSaveStatus()).toBe("none");
  });

  it.each([
    ["unsaved", "warning"],
    ["saving", "info"],
    ["saved", "success"],
    ["error", "danger"],
  ] as const)("shows %s with the shared badge tone", (status, tone) => {
    const { card } = makeCard();
    card.setSaveStatus(status);
    const badge = card.root.querySelector<HTMLElement>(
      ".ui-embed-card-status",
    )!;
    expect(badge.hidden).toBe(false);
    expect(badge.dataset.status).toBe(status);
    expect(badge.classList.contains("ui-badge")).toBe(true);
    expect(badge.classList.contains(`ui-badge-${tone}`)).toBe(true);
    expect(badge.textContent).toContain(EMBED_SAVE_LABEL[status]);
    // Dense badge glyph: 12px through the shared icon size class.
    expect(badge.querySelector(".codicon")?.classList).toContain("ui-icon-12");
    expect(badge.getAttribute("role")).toBe(
      status === "error" ? "alert" : "status",
    );
  });

  it("uses the message as the error tooltip", () => {
    const { card } = makeCard();
    card.setSaveStatus("error", "Disk full");
    const badge = card.root.querySelector<HTMLElement>(
      ".ui-embed-card-status",
    )!;
    expect(badge.title).toBe("Disk full");
  });

  it("fades Saved after the hold time, but keeps other states", () => {
    jest.useFakeTimers();
    const { card } = makeCard();
    card.setSaveStatus("saved");
    jest.advanceTimersByTime(EMBED_SAVED_HOLD_MS + 1);
    const badge = card.root.querySelector<HTMLElement>(
      ".ui-embed-card-status",
    )!;
    expect(badge.hidden).toBe(true);
    card.setSaveStatus("unsaved");
    jest.advanceTimersByTime(EMBED_SAVED_HOLD_MS * 3);
    expect(badge.hidden).toBe(false);
  });
});

describe("createEmbedCard — body states", () => {
  it("showLoading uses the shared spinner with a polite status", () => {
    const { card } = makeCard();
    card.showLoading("Loading drawing…");
    expect(card.root.dataset.state).toBe("loading");
    const status = card.body.querySelector("[role='status']")!;
    expect(status.textContent).toContain("Loading drawing…");
    expect(card.body.querySelector(".ui-spinner")).not.toBeNull();
  });

  it("showEmpty uses the shared EmptyState with an action", () => {
    const action = jest.fn();
    const { card } = makeCard();
    card.showEmpty({
      title: "Empty drawing",
      description: "Open the editor to start drawing.",
      action: { label: "Open editor", onClick: action },
    });
    expect(card.root.dataset.state).toBe("empty");
    const empty = card.body.querySelector(".ui-empty-state")!;
    expect(empty.textContent).toContain("Empty drawing");
    empty.querySelector<HTMLButtonElement>("button")!.click();
    expect(action).toHaveBeenCalled();
  });

  it("showError uses the shared InlineError and renders text, never markup", () => {
    const { card } = makeCard();
    card.showError({
      message: "Could not render",
      reason: 'Line 2: <img src="x" onerror="alert(1)">',
      detail: "<script>bad()</script>",
    });
    expect(card.root.dataset.state).toBe("error");
    const err = card.body.querySelector(".ui-inline-error")!;
    expect(err.getAttribute("role")).toBe("alert");
    expect(err.querySelector("img")).toBeNull();
    expect(err.querySelector("script")).toBeNull();
    expect(err.textContent).toContain('Line 2: <img src="x"');
    expect(
      card.body.querySelector(".ui-embed-card-error-detail")!.textContent,
    ).toBe("<script>bad()</script>");
  });

  it("showPreview swaps in the preview and marks the card ready", () => {
    const { card } = makeCard();
    card.showLoading("Loading");
    const svg = document.createElement("div");
    svg.className = "preview";
    card.showPreview(svg);
    expect(card.root.dataset.state).toBe("ready");
    expect(card.body.firstElementChild).toBe(svg);
  });
});

describe("disposeEmbedCards", () => {
  it("destroys every card inside an element and runs their cleanups", () => {
    const { card } = makeCard();
    const cleanup = jest.fn();
    card.onDestroy(cleanup);
    const host = document.createElement("div");
    host.appendChild(card.root);
    disposeEmbedCards(host);
    expect(cleanup).toHaveBeenCalledTimes(1);
    disposeEmbedCards(host);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
});

describe("createEmbedCard — type actions and missing state", () => {
  it("puts type actions first and re-reads their disabled state on refresh", () => {
    let busy = false;
    const onRefresh = jest.fn();
    const { card } = makeCard({
      type: "toc",
      label: "Table of contents",
      actions: () => [
        {
          id: "refresh",
          label: "Refresh",
          icon: "refresh",
          disabled: busy,
          disabledReason: "Refreshing",
          onSelect: onRefresh,
        },
      ],
      moreActions: () => [{ id: "edit", label: "Edit", onSelect: jest.fn() }],
    });
    const actions = [
      ...card.toolbar.querySelectorAll<HTMLElement>("[data-action]"),
    ].map((b) => b.dataset.action);
    expect(actions).toEqual(["refresh", "more"]);
    const refresh = toolbarButton(card.root, "refresh")!;
    expect(refresh.querySelector(".codicon-refresh")).not.toBeNull();
    refresh.click();
    expect(onRefresh).toHaveBeenCalledTimes(1);
    busy = true;
    card.refresh();
    expect(refresh.disabled).toBe(true);
    expect(refresh.title).toBe("Refreshing");
  });

  it("shows a missing-file warning row with the path as text", () => {
    const { card } = makeCard();
    const locate = jest.fn();
    card.showMissing({
      path: "<b>x</b>.excalidraw",
      actions: [{ id: "locate", label: "Locate file…", onSelect: locate }],
    });
    expect(card.getState()).toBe("missing");
    const row = card.root.querySelector(".ui-embed-card-missing")!;
    expect(row.getAttribute("role")).toBe("alert");
    expect(row.querySelector(".codicon-warning")).not.toBeNull();
    expect(row.querySelector("b")).toBeNull();
    expect(row.querySelector(".ui-embed-card-missing-path")?.textContent).toBe(
      "<b>x</b>.excalidraw",
    );
    row.querySelector<HTMLButtonElement>('[data-action="locate"]')!.click();
    expect(locate).toHaveBeenCalled();
  });
});
