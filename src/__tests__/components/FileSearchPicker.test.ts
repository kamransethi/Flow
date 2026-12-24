import { FileSearchPicker } from "../../webview/components/FileSearchPicker";
import { MessageType } from "../../shared/messageTypes";

function createMockDataTransfer(
  types: string[],
  data: Record<string, string> = {},
): DataTransfer {
  return {
    types,
    getData: (type: string) => data[type] || "",
  } as unknown as DataTransfer;
}

function dispatchDrag(
  el: HTMLElement,
  type: "dragenter" | "dragover" | "dragleave" | "drop",
  dataTransfer?: DataTransfer,
) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
  el.dispatchEvent(event);
}

function postMessageToWindow(payload: unknown) {
  window.dispatchEvent(new MessageEvent("message", { data: payload }));
}

describe("FileSearchPicker", () => {
  let resultsHost: HTMLDivElement;
  let postMessage: jest.Mock;
  let onSelect: jest.Mock;
  let picker: FileSearchPicker;

  beforeAll(() => {
    // jsdom doesn't implement scrollIntoView; FileSearchPicker calls it
    // when highlighting the keyboard-selected row.
    Element.prototype.scrollIntoView = jest.fn();
  });

  beforeEach(() => {
    resultsHost = document.createElement("div");
    document.body.appendChild(resultsHost);
    postMessage = jest.fn();
    onSelect = jest.fn();
    // Sends go through postTypedMessage, which posts via window.vscode.
    (window as unknown as { vscode?: unknown }).vscode = { postMessage };
  });

  afterEach(() => {
    picker?.destroy();
    resultsHost.remove();
    delete (window as unknown as { vscode?: unknown }).vscode;
  });

  function createPicker(overrides: Record<string, unknown> = {}) {
    picker = new FileSearchPicker({
      resultsHost,
      mode: "fileLink",
      variant: "popup",
      onSelect,
      ...overrides,
    } as any);
    return picker;
  }

  // ── Search round-trip ─────────────────────────────────────────────

  it("sends SEARCH_FILES with an incrementing requestId and renders matching results", () => {
    createPicker();
    picker.search("readme");

    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.SEARCH_FILES,
        query: "readme",
      }),
    );
    const { requestId } = postMessage.mock.calls[0][0];

    postMessageToWindow({
      type: MessageType.FILE_SEARCH_RESULTS,
      results: [{ filename: "README.md", path: "README.md" }],
      requestId,
    });

    expect(resultsHost.textContent).toContain("README.md");
  });

  it("ignores stale FILE_SEARCH_RESULTS responses (requestId mismatch)", () => {
    createPicker();
    picker.search("a");
    picker.search("b"); // second search bumps the requestId; first is now stale

    postMessageToWindow({
      type: MessageType.FILE_SEARCH_RESULTS,
      results: [{ filename: "stale.md", path: "stale.md" }],
      requestId: 1, // first request's id
    });

    expect(resultsHost.textContent).not.toContain("stale.md");
  });

  it("sends the picker mode with SEARCH_FILES", () => {
    createPicker({ mode: "image" });
    picker.search(" cat ");
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.SEARCH_FILES,
        query: "cat",
        mode: "image",
      }),
    );
  });

  it("does not re-filter image results client-side (the host filters by mode)", () => {
    createPicker({ mode: "image" });
    picker.search("");
    const { requestId } = postMessage.mock.calls[0][0];

    postMessageToWindow({
      type: MessageType.FILE_SEARCH_RESULTS,
      results: [
        { filename: "photo.png", path: "photo.png" },
        { filename: "diagram.drawio", path: "diagram.drawio" },
      ],
      requestId,
    });

    expect(resultsHost.textContent).toContain("photo.png");
    expect(resultsHost.textContent).toContain("diagram.drawio");
  });

  it("selects a result via onSelect when its row is clicked", () => {
    createPicker();
    picker.search("");
    const { requestId } = postMessage.mock.calls[0][0];
    postMessageToWindow({
      type: MessageType.FILE_SEARCH_RESULTS,
      results: [{ filename: "a.md", path: "a.md" }],
      requestId,
    });

    resultsHost
      .querySelector("[data-index]")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(onSelect).toHaveBeenCalledWith({ filename: "a.md", path: "a.md" });
  });

  // ── VS Code Explorer drop target ────────────────────────────────────

  it("shows a 'Drop to link' overlay when dragging an Explorer-internal file over it", () => {
    createPicker();
    const dt = createMockDataTransfer(["resourceurls"]);
    dispatchDrag(resultsHost, "dragenter", dt);

    expect(resultsHost.classList.contains("file-search-picker-dropzone")).toBe(
      true,
    );
    expect(resultsHost.classList.contains("is-unsupported")).toBe(false);
    expect(resultsHost.textContent).toContain("Drop to link");
  });

  it("shows an unsupported hint when dragging a non-Explorer (Finder/OS) file over it", () => {
    createPicker();
    const dt = createMockDataTransfer(["Files", "text/uri-list"]);
    dispatchDrag(resultsHost, "dragenter", dt);

    expect(resultsHost.classList.contains("is-unsupported")).toBe(true);
    expect(resultsHost.textContent).toContain("Not supported");
  });

  it("resolves a dropped Explorer file and calls onSelect once resolved", () => {
    createPicker();
    const dt = createMockDataTransfer(["resourceurls"], {
      resourceurls: JSON.stringify(["file:///workspace/notes.md"]),
    });
    dispatchDrag(resultsHost, "dragenter", dt);
    dispatchDrag(resultsHost, "drop", dt);

    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.RESOLVE_DROPPED_FILE,
        sourcePath: "/workspace/notes.md",
        fileName: "notes.md",
      }),
    );
    const { requestId } = postMessage.mock.calls.find(
      (call) => call[0].type === MessageType.RESOLVE_DROPPED_FILE,
    )![0];

    postMessageToWindow({
      type: MessageType.DROPPED_FILE_RESOLVED,
      filename: "notes.md",
      path: "./notes.md",
      suggestedText: "Notes",
      requestId,
    });

    expect(onSelect).toHaveBeenCalledWith({
      filename: "notes.md",
      path: "./notes.md",
    });
  });

  it("does not resolve anything when a non-Explorer file is dropped", () => {
    createPicker();
    const dt = createMockDataTransfer(["Files", "text/uri-list"], {
      "text/uri-list": "file:///Users/test/from-finder.pdf",
    });
    dispatchDrag(resultsHost, "dragenter", dt);
    dispatchDrag(resultsHost, "drop", dt);

    expect(postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: MessageType.RESOLVE_DROPPED_FILE }),
    );
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("clears the overlay on dragleave without resolving anything", () => {
    createPicker();
    picker.search("");
    const { requestId } = postMessage.mock.calls[0][0];
    postMessageToWindow({
      type: MessageType.FILE_SEARCH_RESULTS,
      results: [{ filename: "a.md", path: "a.md" }],
      requestId,
    });

    const dt = createMockDataTransfer(["resourceurls"]);
    dispatchDrag(resultsHost, "dragenter", dt);
    expect(resultsHost.classList.contains("file-search-picker-dropzone")).toBe(
      true,
    );

    dispatchDrag(resultsHost, "dragleave", dt);
    expect(resultsHost.classList.contains("file-search-picker-dropzone")).toBe(
      false,
    );
    expect(resultsHost.textContent).toContain("a.md");
  });

  // ── Keyboard navigation ──────────────────────────────────────────────

  it("selects the highlighted result on Enter", () => {
    createPicker();
    picker.search("");
    const { requestId } = postMessage.mock.calls[0][0];
    postMessageToWindow({
      type: MessageType.FILE_SEARCH_RESULTS,
      results: [
        { filename: "a.md", path: "a.md" },
        { filename: "b.md", path: "b.md" },
      ],
      requestId,
    });

    const consumed = picker.handleKeyDown(
      new KeyboardEvent("keydown", { key: "ArrowDown" }),
    );
    expect(consumed).toBe(true);

    picker.handleKeyDown(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(onSelect).toHaveBeenCalledWith({ filename: "b.md", path: "b.md" });
  });

  // ── Groups, linked marker, recording picks (spec 173) ─────────────

  function deliverGrouped(variant: "popup" | "dropdown" = "popup") {
    createPicker({ variant });
    picker.search("");
    const { requestId } = postMessage.mock.calls[0][0];
    postMessageToWindow({
      type: MessageType.FILE_SEARCH_RESULTS,
      results: [
        { filename: "r.md", path: "r.md", group: "recent" },
        { filename: "n1.md", path: "dir/n1.md", group: "nearby", linked: true },
        { filename: "n2.md", path: "dir/n2.md", group: "nearby" },
      ],
      requestId,
    });
  }

  it.each(["popup", "dropdown"] as const)(
    "renders a presentation header before each new group (%s)",
    (variant) => {
      deliverGrouped(variant);
      const headers = Array.from(
        resultsHost.querySelectorAll('[role="presentation"]'),
      ).map((h) => h.textContent);
      expect(headers).toEqual(["Recent", "Nearby"]);
      expect(resultsHost.querySelectorAll('[role="option"]')).toHaveLength(3);
      expect(resultsHost.querySelectorAll("[data-index]")).toHaveLength(3);
    },
  );

  it("renders no headers for a flat (typed-query) list", () => {
    createPicker();
    picker.search("n");
    const { requestId } = postMessage.mock.calls[0][0];
    postMessageToWindow({
      type: MessageType.FILE_SEARCH_RESULTS,
      results: [
        { filename: "n1.md", path: "n1.md" },
        { filename: "n2.md", path: "n2.md" },
      ],
      requestId,
    });
    expect(resultsHost.querySelectorAll('[role="presentation"]')).toHaveLength(
      0,
    );
  });

  it("arrow keys skip headers and Enter picks the right file", () => {
    deliverGrouped();
    picker.handleKeyDown(new KeyboardEvent("keydown", { key: "ArrowDown" }));
    picker.handleKeyDown(new KeyboardEvent("keydown", { key: "ArrowDown" }));
    const selected = resultsHost.querySelector(".is-selected");
    expect(selected?.textContent).toContain("n2.md");
    picker.handleKeyDown(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(onSelect).toHaveBeenCalledWith({
      filename: "n2.md",
      path: "dir/n2.md",
    });
  });

  it.each(["popup", "dropdown"] as const)(
    "shows an accessible linked marker on linked rows (%s)",
    (variant) => {
      deliverGrouped(variant);
      const rows = resultsHost.querySelectorAll("[data-index]");
      const marker = rows[1].querySelector('[aria-label="Already linked"]');
      expect(marker?.textContent).toBe("linked");
      expect(rows[0].querySelector('[aria-label="Already linked"]')).toBeNull();
    },
  );

  it("records the pick before calling onSelect (click and Enter)", () => {
    deliverGrouped();
    resultsHost
      .querySelectorAll("[data-index]")[1]
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.RECORD_FILE_LINK_PICK,
      path: "dir/n1.md",
    });
    expect(onSelect).toHaveBeenCalledWith({
      filename: "n1.md",
      path: "dir/n1.md",
    });

    postMessage.mockClear();
    picker.handleKeyDown(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.RECORD_FILE_LINK_PICK,
      path: "r.md",
    });
  });

  it("records a resolved Explorer drop", () => {
    createPicker();
    const dt = createMockDataTransfer(["resourceurls"], {
      resourceurls: JSON.stringify(["file:///workspace/notes.md"]),
    });
    dispatchDrag(resultsHost, "dragenter", dt);
    dispatchDrag(resultsHost, "drop", dt);
    const { requestId } = postMessage.mock.calls.find(
      (call) => call[0].type === MessageType.RESOLVE_DROPPED_FILE,
    )![0];
    postMessageToWindow({
      type: MessageType.DROPPED_FILE_RESOLVED,
      filename: "notes.md",
      path: "./notes.md",
      suggestedText: "Notes",
      requestId,
    });
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.RECORD_FILE_LINK_PICK,
      path: "./notes.md",
    });
  });

  // ── Cleanup ──────────────────────────────────────────────────────────

  it("stops reacting to messages after destroy()", () => {
    createPicker();
    picker.search("");
    const { requestId } = postMessage.mock.calls[0][0];
    picker.destroy();

    postMessageToWindow({
      type: MessageType.FILE_SEARCH_RESULTS,
      results: [{ filename: "a.md", path: "a.md" }],
      requestId,
    });

    expect(resultsHost.textContent).not.toContain("a.md");
  });
});
