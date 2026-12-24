/** @jest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MessageType } from "../../../../shared/messageTypes";
import { SettingsPanel } from "../../../../webview/chrome/settings/SettingsPanel";
import { confirmDestructive } from "../../../../webview/chrome/settings/confirmDestructive";
import { installDialogPolyfill } from "../../../helpers/dialogPolyfill";

jest.mock("../../../../webview/chrome/settings/confirmDestructive", () => ({
  confirmDestructive: jest.fn(),
}));

jest.mock("../../../../webview/utils/vscodeApi", () => ({
  getVscodeApi: () =>
    (globalThis as { __settingsTestApi?: unknown }).__settingsTestApi ?? null,
}));

const confirmMock = confirmDestructive as jest.MockedFunction<
  typeof confirmDestructive
>;

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

interface FakeApi {
  postMessage: jest.Mock;
  getState: jest.Mock;
  setState: jest.Mock;
}

let host: HTMLDivElement;
let root: Root;
let api: FakeApi;
let scrollIntoView: jest.Mock;

function installApi(state?: unknown): void {
  api = {
    postMessage: jest.fn(),
    getState: jest.fn(() => state),
    setState: jest.fn(),
  };
  (globalThis as { __settingsTestApi?: unknown }).__settingsTestApi = api;
}

function posted(type: string): Array<Record<string, unknown>> {
  return api.postMessage.mock.calls
    .map((c) => c[0] as Record<string, unknown>)
    .filter((m) => m.type === type);
}

async function mount(
  props: Partial<React.ComponentProps<typeof SettingsPanel>> = {},
  overrides: Record<string, string> = {},
) {
  await act(async () => {
    root.render(<SettingsPanel onClose={jest.fn()} {...props} />);
  });
  await receive({
    type: MessageType.SETTINGS_ALL_DATA,
    settings: {},
    overrides,
  });
}

async function receive(data: unknown) {
  await act(async () => {
    window.dispatchEvent(new MessageEvent("message", { data }));
  });
}

function q<T extends Element = HTMLElement>(testId: string): T | null {
  return host.querySelector<T>(`[data-testid="${testId}"]`);
}

async function type(value: string) {
  const input = q<HTMLInputElement>("settings-search-input")!;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function click(el: Element | null) {
  await act(async () => {
    (el as HTMLElement).click();
  });
}

function buttonByText(text: string): HTMLButtonElement | undefined {
  return [...host.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === text,
  );
}

beforeAll(() => installDialogPolyfill());

beforeEach(() => {
  installApi({});
  scrollIntoView = jest.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  confirmMock.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  delete (globalThis as { __settingsTestApi?: unknown }).__settingsTestApi;
});

describe("SettingsPanel header and pages", () => {
  it("asks the host for settings and shows a loading state until they arrive", async () => {
    await act(async () => {
      root.render(<SettingsPanel onClose={jest.fn()} />);
    });
    expect(posted(MessageType.SETTINGS_GET_ALL)).toHaveLength(1);
    expect(host.textContent).toContain("Loading settings");
    await receive({ type: MessageType.SETTINGS_ALL_DATA, settings: {} });
    expect(host.textContent).not.toContain("Loading settings");
  });

  it("keeps the nine pages and renames Indexer to Index", async () => {
    await mount({ target: { page: "editor" } });
    const labels = [
      ...host.querySelectorAll(".settings-nav button, nav button"),
    ]
      .map((b) => b.textContent?.trim())
      .filter(Boolean);
    expect(labels).toEqual([
      "Editor",
      "AI (Beta)",
      "Media",
      "Export",
      "Import",
      "Index",
      "Doctor",
      "Quick prompts (Beta)",
    ]);
  });

  it("puts the title, search field and close button in one header row", async () => {
    await mount();
    const header = host.querySelector(".settings-header")!;
    expect(header.querySelector("h1")?.textContent).toBe("Settings");
    expect(header.querySelector('[role="search"]')).not.toBeNull();
    expect(
      header.querySelector('[aria-label="Close settings"]'),
    ).not.toBeNull();
  });

  it("labels sections in sentence case", async () => {
    await mount({ target: { page: "editor" } });
    expect(host.textContent).toContain("Compression");
    expect(host.textContent).not.toContain("COMPRESSION");
  });
});

describe("opening a page", () => {
  it("opens the target page", async () => {
    await mount({ target: { page: "export" } });
    expect(q("settings-page-export")).not.toBeNull();
  });

  it("opens the page that owns an anchor and reveals its row", async () => {
    await mount({ target: { anchor: "chromePath" } });
    expect(q("settings-page-export")).not.toBeNull();
    expect(scrollIntoView).toHaveBeenCalled();
    const row = host.querySelector('[data-setting-key="chromePath"]')!;
    expect(row.classList.contains("ui-setting-row-anchor-highlight")).toBe(
      true,
    );
  });

  it("opens the page visited last when given no target", async () => {
    installApi({ settingsLastPage: "media" });
    await mount();
    expect(q("settings-page-media")).not.toBeNull();
  });

  it("remembers the page the user moves to", async () => {
    await mount({ target: { page: "editor" } });
    await click(buttonByText("Media") ?? null);
    expect(api.setState).toHaveBeenLastCalledWith(
      expect.objectContaining({ settingsLastPage: "media" }),
    );
  });

  it("moves to the requested page when the host sends settings.navigate", async () => {
    await mount({ target: { page: "editor" } });
    await receive({
      type: MessageType.SETTINGS_NAVIGATE,
      page: "ai",
    });
    expect(q("settings-page-ai")).not.toBeNull();
  });

  it("ignores a navigate message with an unknown page", async () => {
    await mount({ target: { page: "editor" } });
    await receive({ type: MessageType.SETTINGS_NAVIGATE, page: "nope" });
    expect(q("settings-page-editor")).not.toBeNull();
  });

  it("asks for fresh values and follows the new target each time the overlay opens", async () => {
    await mount({ target: undefined, openId: 1 });
    const before = posted(MessageType.SETTINGS_GET_ALL).length;
    await act(async () => {
      root.render(
        <SettingsPanel
          onClose={jest.fn()}
          openId={2}
          target={{ page: "indexer" }}
        />,
      );
    });
    expect(posted(MessageType.SETTINGS_GET_ALL).length).toBeGreaterThan(before);
    expect(q("settings-page-indexer")).not.toBeNull();
  });

  it("keeps the current page when the overlay reopens without a target", async () => {
    await mount({ target: { page: "media" }, openId: 1 });
    await act(async () => {
      root.render(<SettingsPanel onClose={jest.fn()} openId={2} />);
    });
    expect(q("settings-page-media")).not.toBeNull();
  });

  it("refreshes after the editor reports a configuration change", async () => {
    jest.useFakeTimers();
    try {
      await mount();
      const before = posted(MessageType.SETTINGS_GET_ALL).length;
      await receive({ type: MessageType.SETTINGS_UPDATE, key: "theme" });
      await act(async () => {
        jest.advanceTimersByTime(500);
      });
      expect(posted(MessageType.SETTINGS_GET_ALL).length).toBe(before + 1);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("search", () => {
  it("lists matches grouped by page with section names and highlights", async () => {
    await mount({ target: { page: "editor" } });
    await type("chrome");
    const results = q("settings-search-results")!;
    expect(results).not.toBeNull();
    const group = results.querySelector('section[aria-label="Export results"]');
    expect(group).not.toBeNull();
    expect(q("search-result-export:chromePath")).not.toBeNull();
    expect(results.querySelector("mark")?.textContent?.toLowerCase()).toBe(
      "chrome",
    );
  });

  it("hides the page while searching without unmounting it", async () => {
    await mount({ target: { page: "editor" } });
    await type("chrome");
    const slot = host.querySelector(".settings-page-slot")!;
    expect(slot.hasAttribute("hidden")).toBe(true);
    expect(
      slot.querySelector('[data-testid="settings-page-editor"]'),
    ).not.toBeNull();
  });

  it("shows an empty state with a Clear search button when nothing matches", async () => {
    await mount({ target: { page: "editor" } });
    await type("zzzqqq");
    expect(host.textContent).toContain("No settings match \u201czzzqqq\u201d");
    await click(buttonByText("Clear search") ?? null);
    expect(q<HTMLInputElement>("settings-search-input")!.value).toBe("");
    expect(q("settings-search-empty")).toBeNull();
    expect(
      host.querySelector(".settings-page-slot")!.hasAttribute("hidden"),
    ).toBe(false);
  });

  it("clears the query from the field's clear button", async () => {
    await mount();
    await type("chrome");
    await click(host.querySelector('[aria-label="Clear search"]'));
    expect(q<HTMLInputElement>("settings-search-input")!.value).toBe("");
  });

  it("navigates to the page, clears the query and flashes the row on click", async () => {
    await mount({ target: { page: "editor" } });
    await type("chrome");
    await click(q("search-result-export:chromePath"));
    expect(q<HTMLInputElement>("settings-search-input")!.value).toBe("");
    expect(q("settings-page-export")).not.toBeNull();
    expect(scrollIntoView).toHaveBeenCalled();
    expect(
      host
        .querySelector('[data-setting-key="chromePath"]')!
        .classList.contains("ui-setting-row-anchor-highlight"),
    ).toBe(true);
  });

  it("includes native-only settings and sends them to their More settings row", async () => {
    await mount({ target: { page: "export" } });
    await type("presentationFontSize");
    const result = q("search-result-editor:presentationFontSize");
    expect(result).not.toBeNull();
    expect(result!.textContent).toContain("VS Code settings");
    await click(result);
    expect(q("settings-page-editor")).not.toBeNull();
    expect(
      host
        .querySelector('[data-setting-key="presentationFontSize"]')!
        .classList.contains("ui-setting-row-anchor-highlight"),
    ).toBe(true);
  });

  it("Enter opens the best match", async () => {
    await mount({ target: { page: "editor" } });
    await type("chrome path");
    const input = q<HTMLInputElement>("settings-search-input")!;
    await act(async () => {
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    expect(q("settings-page-export")).not.toBeNull();
  });

  it("focuses the search field on Ctrl+F, Cmd+F and /", async () => {
    await mount();
    const input = q<HTMLInputElement>("settings-search-input")!;
    for (const init of [
      { key: "f", ctrlKey: true },
      { key: "f", metaKey: true },
      { key: "/" },
    ]) {
      input.blur();
      await act(async () => {
        document.body.dispatchEvent(
          new KeyboardEvent("keydown", { ...init, bubbles: true }),
        );
      });
      expect(document.activeElement).toBe(input);
    }
  });

  it("does not steal / from a text field", async () => {
    await mount({ target: { page: "export" } });
    const other = host.querySelector<HTMLInputElement>(
      ".settings-page-slot input[type='text'], .settings-page-slot input:not([type])",
    );
    if (!other) return;
    other.focus();
    const event = new KeyboardEvent("keydown", { key: "/", bubbles: true });
    await act(async () => {
      other.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(other);
  });

  it("clears the query on the first Escape and closes on the next", async () => {
    const onClose = jest.fn();
    await mount({ onClose });
    await type("chrome");
    const input = q<HTMLInputElement>("settings-search-input")!;
    await act(async () => {
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(input.value).toBe("");
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("ignores its shortcuts while the overlay is hidden", async () => {
    await mount({ isOpen: false });
    const input = q<HTMLInputElement>("settings-search-input")!;
    await act(async () => {
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "f",
          ctrlKey: true,
          bubbles: true,
        }),
      );
    });
    expect(document.activeElement).not.toBe(input);
  });
});

describe("More settings", () => {
  it("lists native-only settings on their page with an Open in VS Code settings button", async () => {
    await mount({ target: { page: "editor" } });
    expect(host.textContent).toContain("More settings");
    const row = host.querySelector(
      '[data-setting-key="presentationFontSize"]',
    )!;
    const button = row.querySelector("button")!;
    expect(button.textContent).toContain("Open in VS Code settings");
    await click(button);
    expect(posted(MessageType.SETTINGS_OPEN_NATIVE)).toEqual([
      { type: MessageType.SETTINGS_OPEN_NATIVE, key: "presentationFontSize" },
    ]);
  });

  it("puts the link guardian settings on the Index page", async () => {
    await mount({ target: { page: "indexer" } });
    expect(
      host.querySelector('[data-setting-key="linkGuardian.autoFixOnRename"]'),
    ).not.toBeNull();
  });
});

describe("workspace overrides", () => {
  it("badges a row the workspace overrides, and only that row", async () => {
    await mount(
      { target: { page: "editor" } },
      { editorZoomLevel: "workspace" },
    );
    const row = host.querySelector('[data-setting-key="editorZoomLevel"]')!;
    expect(row.textContent).toContain("Modified in Workspace");
    const other = host.querySelector('[data-setting-key="theme"]')!;
    expect(other.textContent).not.toContain("Modified in Workspace");
  });

  it("confirms, then asks the host to remove the override", async () => {
    confirmMock.mockResolvedValue(true);
    await mount(
      { target: { page: "editor" } },
      { editorZoomLevel: "workspace" },
    );
    await click(
      host.querySelector(
        '[data-setting-key="editorZoomLevel"] .ui-setting-row-override button',
      ),
    );
    expect(confirmMock).toHaveBeenCalledWith(
      expect.objectContaining({ confirmLabel: "Reset override" }),
    );
    expect(posted(MessageType.SETTINGS_RESET_WORKSPACE_OVERRIDE)).toEqual([
      {
        type: MessageType.SETTINGS_RESET_WORKSPACE_OVERRIDE,
        key: "editorZoomLevel",
      },
    ]);
  });

  it("does nothing when the user cancels", async () => {
    confirmMock.mockResolvedValue(false);
    await mount(
      { target: { page: "editor" } },
      { editorZoomLevel: "workspace" },
    );
    await click(
      host.querySelector(
        '[data-setting-key="editorZoomLevel"] .ui-setting-row-override button',
      ),
    );
    expect(posted(MessageType.SETTINGS_RESET_WORKSPACE_OVERRIDE)).toEqual([]);
  });

  it("drops the badge when a fresh snapshot no longer lists the override", async () => {
    await mount(
      { target: { page: "editor" } },
      { editorZoomLevel: "workspace" },
    );
    await receive({
      type: MessageType.SETTINGS_ALL_DATA,
      settings: {},
      overrides: {},
    });
    expect(host.textContent).not.toContain("Modified in Workspace");
  });
});

describe("Index page", () => {
  it("is one page for indexing and graph, and no Graph page exists", async () => {
    await mount({ target: { page: "indexer" } });
    expect(buttonByText("Graph")).toBeUndefined();
    expect(host.querySelector("h2.ui-page-intro-title")?.textContent).toBe(
      "Index and graph",
    );
    expect(host.textContent).toContain("Enable knowledge graph");
  });

  const semButton = (text: string) =>
    [
      ...(host
        .querySelector("#settings-semantic-index")
        ?.querySelectorAll("button") ?? []),
    ].find((b) => b.textContent?.trim().startsWith(text));
  const semantic = (status: Record<string, unknown>) =>
    receive({
      type: MessageType.SETTINGS_SEMANTIC_STATUS,
      files: 0,
      chunks: 0,
      sizeBytes: 0,
      model: "Xenova/all-MiniLM-L6-v2",
      ...status,
    });

  it("splits into Knowledge graph and Semantic search, each followed by its section", async () => {
    await mount({ target: { page: "indexer" } });
    const order = [
      "Knowledge graph",
      "Index statistics",
      "Maintenance",
      "Semantic search",
      "Semantic index",
      "File types",
    ];
    const positions = order.map((t) => host.textContent!.indexOf(t));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(posted(MessageType.SETTINGS_SEMANTIC_GET_STATUS)).toHaveLength(1);
    expect(host.textContent).not.toContain("Embedding");
  });

  it("shows one line when semantic search is off, with Rebuild disabled", async () => {
    await mount({ target: { page: "indexer" } });
    await semantic({ phase: "off" });
    expect(host.textContent).toContain("Semantic search is off.");
    expect(host.textContent).not.toContain("Chunks");
    expect(semButton("Rebuild")?.disabled).toBe(true);
    expect(semButton("Rebuild")?.title).toBe(
      "Turn on semantic search to rebuild.",
    );
    expect(semButton("Delete index")).toBeUndefined();
    await semantic({ phase: "off", files: 3 });
    expect(semButton("Delete index")).toBeDefined();
  });

  it("shows download and indexing progress, and polls while busy", async () => {
    jest.useFakeTimers();
    try {
      await mount({ target: { page: "indexer" } });
      await semantic({
        phase: "downloading",
        downloadedBytes: 3355443,
        totalBytes: 25165824,
      });
      expect(host.textContent).toContain("Downloading model, 3.2 / 24.0 MB");
      await semantic({ phase: "indexing", indexDone: 40, indexTotal: 120 });
      expect(host.textContent).toContain("Indexing, 40 / 120 files");
      const before = posted(MessageType.SETTINGS_SEMANTIC_GET_STATUS).length;
      await act(async () => {
        jest.advanceTimersByTime(2100);
      });
      expect(posted(MessageType.SETTINGS_SEMANTIC_GET_STATUS).length).toBe(
        before + 2,
      );
      await semantic({ phase: "ready", files: 120 });
      await act(async () => {
        jest.advanceTimersByTime(3000);
      });
      expect(posted(MessageType.SETTINGS_SEMANTIC_GET_STATUS).length).toBe(
        before + 2,
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it("shows the ready stats with the model label", async () => {
    await mount({ target: { page: "indexer" } });
    await semantic({
      phase: "ready",
      files: 120,
      chunks: 940,
      sizeBytes: 3 * 1024 * 1024,
      updatedAt: "2026-11-14T10:00:00Z",
    });
    expect(host.textContent).toContain("Ready");
    expect(host.textContent).toContain("940");
    expect(host.textContent).toContain("all-MiniLM-L6-v2 (q8)");
    expect(host.textContent).toContain("3.0 MB");
    await act(async () => semButton("Rebuild")!.click());
    expect(posted(MessageType.SETTINGS_SEMANTIC_REBUILD)).toHaveLength(1);
    await act(async () => semButton("Open folder")!.click());
    expect(posted(MessageType.SETTINGS_SEMANTIC_OPEN_FOLDER)).toHaveLength(1);
  });

  it("shows an error with Retry, which rebuilds", async () => {
    await mount({ target: { page: "indexer" } });
    await semantic({ phase: "error", error: "Model download failed." });
    expect(host.textContent).toContain("Model download failed.");
    await act(async () => semButton("Retry")!.click());
    expect(posted(MessageType.SETTINGS_SEMANTIC_REBUILD)).toHaveLength(1);
  });

  it("deletes the index only after the destructive confirm", async () => {
    await mount({ target: { page: "indexer" } });
    await semantic({ phase: "ready", files: 5 });
    confirmMock.mockResolvedValue(false);
    await act(async () => semButton("Delete index")!.click());
    expect(confirmMock).toHaveBeenCalledWith({
      title: "Delete the semantic index?",
      message: "Agents lose semantic search until it is rebuilt.",
      confirmLabel: "Delete index",
    });
    expect(posted(MessageType.SETTINGS_SEMANTIC_DELETE)).toHaveLength(0);
    confirmMock.mockResolvedValue(true);
    await act(async () => semButton("Delete index")!.click());
    expect(posted(MessageType.SETTINGS_SEMANTIC_DELETE)).toHaveLength(1);
  });

  it("offers no index directory: the index always lives in the Flow folder (spec 165)", async () => {
    await mount({ target: { page: "indexer" } });
    expect(
      host.querySelector('input[aria-label="Index data directory"]'),
    ).toBeNull();
    expect(host.textContent).not.toContain("Index data directory");
  });

  it("lets the user clear the Chrome path", async () => {
    await mount({ target: { page: "export" } });
    await receive({
      type: MessageType.SETTINGS_ALL_DATA,
      settings: { chromePath: "/usr/bin/chrome" },
    });
    await click(host.querySelector('[aria-label="Clear Chrome path"]'));
    expect(posted(MessageType.UPDATE_SETTING)).toContainEqual({
      type: MessageType.UPDATE_SETTING,
      key: "chromePath",
      value: "",
    });
  });
});
