import { describe, expect, it, jest, beforeEach } from "@jest/globals";
import * as vscode from "vscode";
import {
  __resetGraphPanelForTests,
  createGraphErrorMessage,
  createGraphInitMessage,
  createGraphUpdateMessage,
  exportGraphImage,
  GRAPH_GROUP_LOCK_STATE_KEY,
  GRAPH_SETTINGS_STATE_KEY,
  openGraphNode,
  openGraphPanel,
} from "../../../features/flow/graphPanel";
import { MessageType } from "../../../shared/messageTypes";
import { createProjectionContext } from "./graphTestUtils";
import { fireEditorFocused } from "../../../core/activeWebview";
import * as flowThemeBroadcaster from "../../../services/flowThemeBroadcaster";
import * as extensionConfig from "../../../config/extensionConfig";
import { normalizeCsp, parseCsp } from "../../helpers/csp";

describe("graph panel host contract", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetGraphPanelForTests();
    (vscode as unknown as { ViewColumn: { Beside: number } }).ViewColumn = {
      Beside: 2,
    };
    (vscode.Uri as unknown as { joinPath: jest.Mock }).joinPath = jest
      .fn()
      .mockReturnValue(vscode.Uri.file("/ext/dist"));
    // Mock tabGroups as empty by default
    (vscode.window as unknown as { tabGroups?: unknown }).tabGroups = {
      all: [],
    };
  });

  it("builds graph.init, graph.update, and graph.error contract messages", () => {
    const payload = {
      reason: "panel_opened" as const,
      graph: { nodes: [], edges: [] },
      activeUri: null,
      emptyState: null,
    };

    expect(createGraphInitMessage(payload).type).toBe("graph.init");
    expect(
      createGraphUpdateMessage({ ...payload, reason: "index_changed" }).type,
    ).toBe("graph.update");
    expect(createGraphErrorMessage("x").type).toBe("graph.error");
  });

  it("handles graph.openNote by dispatching vscode.openWith", async () => {
    const listeners: Array<(message: unknown) => Promise<void> | void> = [];
    const panel = {
      reveal: jest.fn(),
      onDidDispose: jest.fn(),
      viewColumn: 2,
      webview: {
        html: "",
        postMessage: jest.fn(),
        onDidReceiveMessage: jest.fn(
          (cb: (message: unknown) => Promise<void> | void) => {
            listeners.push(cb);
            return { dispose: jest.fn() };
          },
        ),
      },
    };

    (
      vscode.window as unknown as { createWebviewPanel: jest.Mock }
    ).createWebviewPanel = jest.fn().mockReturnValue(panel);

    // Mock visibleTextEditors
    (
      vscode.window as unknown as { visibleTextEditors: unknown }
    ).visibleTextEditors = [];

    openGraphPanel(
      {
        extensionUri: vscode.Uri.file("/ext"),
        subscriptions: [],
      } as unknown as vscode.ExtensionContext,
      () => [
        createProjectionContext("/vault", [{ path: "a.md", title: "A" }], {
          "a.md": [],
        }),
      ],
      () => ["/vault"],
    );

    await listeners[0]({
      type: "graph.openNote",
      payload: { uri: "file:///vault/a.md" },
    });

    // Should have called executeCommand twice: once for lock, once for openWith
    const calls = (vscode.commands.executeCommand as jest.Mock).mock.calls;
    expect(
      calls.some(
        (call) =>
          call[0] === "vscode.openWith" &&
          (call[1] as { scheme?: string })?.scheme === "file" &&
          call[2] === "flow.editor",
      ),
    ).toBe(true);
  });

  it("handles graph.refresh by pushing graph.update payload", async () => {
    const listeners: Array<(message: unknown) => Promise<void> | void> = [];
    const panel = {
      reveal: jest.fn(),
      onDidDispose: jest.fn(),
      webview: {
        html: "",
        postMessage: jest.fn(),
        onDidReceiveMessage: jest.fn(
          (cb: (message: unknown) => Promise<void> | void) => {
            listeners.push(cb);
            return { dispose: jest.fn() };
          },
        ),
      },
    };

    (
      vscode.window as unknown as { createWebviewPanel: jest.Mock }
    ).createWebviewPanel = jest.fn().mockReturnValue(panel);

    openGraphPanel(
      {
        extensionUri: vscode.Uri.file("/ext"),
        subscriptions: [],
      } as unknown as vscode.ExtensionContext,
      () => [
        createProjectionContext("/vault", [{ path: "a.md", title: "A" }], {
          "a.md": [],
        }),
      ],
      () => ["/vault"],
    );

    await listeners[0]({
      type: "graph.refresh",
      payload: { reason: "user_requested" },
    });

    expect(panel.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "graph.update",
      }),
    );
  });

  it("does not emit malformed unresolved node titles in graph.update payload", async () => {
    const listeners: Array<(message: unknown) => Promise<void> | void> = [];
    const panel = {
      reveal: jest.fn(),
      onDidDispose: jest.fn(),
      webview: {
        html: "",
        postMessage: jest.fn(),
        onDidReceiveMessage: jest.fn(
          (cb: (message: unknown) => Promise<void> | void) => {
            listeners.push(cb);
            return { dispose: jest.fn() };
          },
        ),
      },
    };

    (
      vscode.window as unknown as { createWebviewPanel: jest.Mock }
    ).createWebviewPanel = jest.fn().mockReturnValue(panel);

    openGraphPanel(
      {
        extensionUri: vscode.Uri.file("/ext"),
        subscriptions: [],
      } as unknown as vscode.ExtensionContext,
      () => [
        createProjectionContext("/vault", [{ path: "a.md", title: "A" }], {
          "a.md": [{ targetTitle: "\\\\", targetPath: null }],
        }),
      ],
      () => ["/vault"],
    );

    await listeners[0]({
      type: "graph.refresh",
      payload: { reason: "user_requested" },
    });

    const updateMessage = (
      (panel.webview.postMessage as jest.Mock).mock.calls.map(
        (call) => call[0],
      ) as Array<{
        type?: string;
        payload?: unknown;
      }>
    ).find((msg) => msg?.type === "graph.update");
    const updatePayload = updateMessage?.payload as
      | { graph?: { nodes?: Array<{ kind: string; title: string }> } }
      | undefined;
    const unresolved = (updatePayload?.graph?.nodes ?? []).filter(
      (node: { kind: string }) => node.kind === "unresolved",
    );

    expect(
      unresolved.some((node: { title: string }) => node.title.endsWith("\\")),
    ).toBe(false);
  });

  it("reuses empty tab groups from previous graph viewer sessions", () => {
    const panel = {
      reveal: jest.fn(),
      onDidDispose: jest.fn(),
      webview: {
        html: "",
        postMessage: jest.fn(),
        onDidReceiveMessage: jest.fn(() => ({ dispose: jest.fn() })),
      },
      viewColumn: 3,
    };

    (
      vscode.window as unknown as { createWebviewPanel: jest.Mock }
    ).createWebviewPanel = jest.fn().mockReturnValue(panel);

    // Mock an empty tab group at viewColumn 3 (from a previous session)
    (vscode.window as unknown as { tabGroups?: unknown }).tabGroups = {
      all: [
        { viewColumn: 3, tabs: [] }, // Empty group to reuse
      ],
    };

    openGraphPanel(
      {
        extensionUri: vscode.Uri.file("/ext"),
        subscriptions: [],
      } as unknown as vscode.ExtensionContext,
      () => [
        createProjectionContext("/vault", [{ path: "a.md", title: "A" }], {
          "a.md": [],
        }),
      ],
      () => ["/vault"],
    );

    // Should create panel at viewColumn 3 (the empty group), not ViewColumn.Beside (2)
    expect(vscode.window.createWebviewPanel).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      3, // Should use the empty group's viewColumn
      expect.anything(),
    );
  });

  it("creates new tab group if no empty groups exist", () => {
    const panel = {
      reveal: jest.fn(),
      onDidDispose: jest.fn(),
      webview: {
        html: "",
        postMessage: jest.fn(),
        onDidReceiveMessage: jest.fn(() => ({ dispose: jest.fn() })),
      },
      viewColumn: 2,
    };

    (
      vscode.window as unknown as { createWebviewPanel: jest.Mock }
    ).createWebviewPanel = jest.fn().mockReturnValue(panel);

    // Mock tab groups with no empty ones
    (vscode.window as unknown as { tabGroups?: unknown }).tabGroups = {
      all: [
        { viewColumn: 1, tabs: [{ label: "file.md" }] },
        { viewColumn: 2, tabs: [{ label: "other.md" }] },
      ],
    };

    openGraphPanel(
      {
        extensionUri: vscode.Uri.file("/ext"),
        subscriptions: [],
      } as unknown as vscode.ExtensionContext,
      () => [
        createProjectionContext("/vault", [{ path: "a.md", title: "A" }], {
          "a.md": [],
        }),
      ],
      () => ["/vault"],
    );

    // Should create panel at ViewColumn.Beside (2) since no empty groups exist
    expect(vscode.window.createWebviewPanel).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      2, // ViewColumn.Beside
      expect.anything(),
    );
  });

  it("runs the Link health issues command when the graph asks for the full list", async () => {
    const { send } = openWithState();
    await send({ type: "graph.openIssues" });
    expect(commandCalls()).toContainEqual(["flow.fixBrokenLinks"]);
  });

  it("sends a lightweight active-note message when the editor is refocused", () => {
    const panel = {
      reveal: jest.fn(),
      onDidDispose: jest.fn(),
      webview: {
        html: "",
        postMessage: jest.fn(),
        onDidReceiveMessage: jest.fn(() => ({ dispose: jest.fn() })),
      },
      viewColumn: 2,
    };

    (
      vscode.window as unknown as { createWebviewPanel: jest.Mock }
    ).createWebviewPanel = jest.fn().mockReturnValue(panel);

    openGraphPanel(
      {
        extensionUri: vscode.Uri.file("/ext"),
        subscriptions: [],
      } as unknown as vscode.ExtensionContext,
      () => [
        createProjectionContext("/vault", [{ path: "a.md", title: "A" }], {
          "a.md": [],
        }),
      ],
      () => ["/vault"],
    );

    panel.webview.postMessage.mockClear();

    // fireEditorFocused fires even when setActiveDocumentUri would have
    // no-op'd (same URI as before) — this is the exact "refocused the
    // same document" case onDidActiveDocumentChange can't signal.
    fireEditorFocused(vscode.Uri.file("/vault/a.md"));

    expect(panel.webview.postMessage).toHaveBeenCalledWith({
      type: "graph.activeChanged",
      payload: { activeUri: "file:///vault/a.md" },
    });
    expect(
      panel.webview.postMessage.mock.calls.some(
        (call) => (call[0] as { type?: string })?.type === "graph.update",
      ),
    ).toBe(false);
  });

  it("keeps the always-dark KG theme and registers with the broadcaster for status updates", () => {
    const register = jest.spyOn(flowThemeBroadcaster, "registerFlowPanel");
    const panel = {
      reveal: jest.fn(),
      onDidDispose: jest.fn(),
      webview: {
        html: "",
        postMessage: jest.fn(),
        onDidReceiveMessage: jest.fn(() => ({ dispose: jest.fn() })),
      },
    };
    (
      vscode.window as unknown as { createWebviewPanel: jest.Mock }
    ).createWebviewPanel = jest.fn().mockReturnValue(panel);

    openGraphPanel(
      {
        extensionUri: vscode.Uri.file("/ext"),
        subscriptions: [],
      } as unknown as vscode.ExtensionContext,
      () => [],
      () => [],
    );

    expect(register).toHaveBeenCalled();
    expect(register.mock.calls[0]?.[0]).toBe(panel);
    expect(panel.webview.html).toContain(
      'data-theme="dark" data-theme-preset="flow" data-flow-mode="dark" style="color-scheme:dark"',
    );
    expect(panel.webview.html).toContain(
      '<body data-theme="dark" data-theme-preset="flow"',
    );
    expect(panel.webview.html).toContain('id="graphRoot"');
    expect(panel.webview.html).not.toContain('id="statusLine"');
  });

  it("renders the active Flow preset colors with dark mode locked", () => {
    const spy = jest
      .spyOn(extensionConfig, "getExtensionConfig")
      .mockReturnValue({
        ...extensionConfig.getExtensionConfig(),
        theme: "light",
        themePreset: "rose-lumiere",
      });
    const panel = {
      reveal: jest.fn(),
      onDidDispose: jest.fn(),
      webview: {
        html: "",
        postMessage: jest.fn(),
        onDidReceiveMessage: jest.fn(() => ({ dispose: jest.fn() })),
      },
    };
    (
      vscode.window as unknown as { createWebviewPanel: jest.Mock }
    ).createWebviewPanel = jest.fn().mockReturnValue(panel);
    try {
      openGraphPanel(
        {
          extensionUri: vscode.Uri.file("/ext"),
          subscriptions: [],
        } as unknown as vscode.ExtensionContext,
        () => [],
        () => [],
      );
      expect(panel.webview.html).toContain(
        'data-theme="dark" data-theme-preset="rose-lumiere" data-flow-mode="dark" style="color-scheme:dark"',
      );
      expect(panel.webview.html).toContain(
        '<body data-theme="dark" data-theme-preset="rose-lumiere"',
      );
    } finally {
      spy.mockRestore();
    }
  });

  it("ships the graph CSP with a nonce for init and a build-versioned lazy engine URI", () => {
    const panel = {
      reveal: jest.fn(),
      onDidDispose: jest.fn(),
      webview: {
        html: "",
        cspSource: "vscode-webview:",
        postMessage: jest.fn(),
        onDidReceiveMessage: jest.fn(() => ({ dispose: jest.fn() })),
      },
    };
    (
      vscode.window as unknown as { createWebviewPanel: jest.Mock }
    ).createWebviewPanel = jest.fn().mockReturnValue(panel);
    (vscode.Uri.joinPath as jest.Mock).mockImplementation(
      (...args: unknown[]) => {
        const [base, ...parts] = args as [{ path: string }, ...string[]];
        return vscode.Uri.file([base.path, ...parts].join("/"));
      },
    );

    openGraphPanel(
      {
        extensionUri: vscode.Uri.file("/ext"),
        extension: { packageJSON: { version: "2026.12.2801" } },
        subscriptions: [],
      } as unknown as vscode.ExtensionContext,
      () => [],
      () => [],
    );

    const html = panel.webview.html;
    const nonce = /script-src 'nonce-([^']+)'/.exec(html)?.[1];
    expect(nonce).toBeTruthy();
    expect(parseCsp(html)).toBe(
      normalizeCsp(
        "default-src 'none'; style-src vscode-webview: 'unsafe-inline'; " +
          `script-src 'nonce-${nonce}' vscode-webview:; connect-src vscode-webview:; ` +
          "font-src vscode-webview:; img-src vscode-webview: data: blob:;",
      ),
    );
    expect(html).toContain("<title>Foam-style Graph View</title>");
    expect(html).toMatch(/<script[^>]*\bsrc="[^"]*graph\.js"/);
    expect(html).toContain('id="graphRoot"');
    const init = /window\.FLOW_GRAPH_INIT = (\{[^;]+\});/.exec(html)?.[1];
    expect(init).toBeTruthy();
    const { engineUri } = JSON.parse(init!) as { engineUri: string };
    expect(engineUri).toMatch(
      /file:\/\/\/ext\/dist\/graph-engine\.js\?v=2026\.12\.2801-/,
    );
    expect(html).not.toMatch(/<script[^>]*src="[^"]*graph-engine\.js/);
    expect(html).toContain(`<script nonce="${nonce}">`);
  });
});

// ── Spec 125 WP-B: routing, persistence, group lock, rebuild, export ────────

type Listener = (message: unknown) => Promise<void> | void;

function memento(initial: Record<string, unknown> = {}) {
  const store = new Map<string, unknown>(Object.entries(initial));
  return {
    store,
    get: jest.fn((key: string) => store.get(key)),
    update: jest.fn(async (key: string, value: unknown) => {
      store.set(key, value);
    }),
    keys: () => [...store.keys()],
  };
}

function openWithState(state = memento()) {
  const listeners: Listener[] = [];
  const panel = {
    reveal: jest.fn(),
    onDidDispose: jest.fn(),
    viewColumn: 2,
    webview: {
      html: "",
      postMessage: jest.fn(),
      onDidReceiveMessage: jest.fn((cb: Listener) => {
        listeners.push(cb);
        return { dispose: jest.fn() };
      }),
    },
  };
  (
    vscode.window as unknown as { createWebviewPanel: jest.Mock }
  ).createWebviewPanel = jest.fn().mockReturnValue(panel);
  (
    vscode.window as unknown as { visibleTextEditors: unknown }
  ).visibleTextEditors = [];
  openGraphPanel(
    {
      extensionUri: vscode.Uri.file("/ext"),
      subscriptions: [],
      workspaceState: state,
    } as unknown as vscode.ExtensionContext,
    () => [
      createProjectionContext("/vault", [{ path: "a.md", title: "A" }], {
        "a.md": [],
      }),
    ],
    () => ["/vault"],
  );
  const posted = () =>
    (panel.webview.postMessage as jest.Mock).mock.calls.map(
      (c) => c[0] as { type: string; payload?: unknown },
    );
  return { panel, state, send: (m: unknown) => listeners[0](m), posted };
}

const commandCalls = () =>
  (vscode.commands.executeCommand as jest.Mock).mock.calls;

describe("graph panel host (spec 125)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetGraphPanelForTests();
    (vscode as unknown as { ViewColumn: Record<string, number> }).ViewColumn = {
      Beside: 2,
      One: 1,
    };
    (vscode.Uri as unknown as { joinPath: jest.Mock }).joinPath = jest.fn(
      (...args: unknown[]) => {
        const [base, ...parts] = args as [{ path: string }, ...string[]];
        return vscode.Uri.file([base.path, ...parts].join("/"));
      },
    );
    (vscode.window as unknown as { tabGroups?: unknown }).tabGroups = {
      all: [],
    };
  });

  it.each([
    ["/vault/a.md", "vscode.openWith", "flow.editor"],
    ["/vault/doc.pdf", "vscode.openWith", "flow.pdf"],
    ["/vault/flow.bpmn", "vscode.openWith", "flow.bpmn"],
    ["/vault/t.xlsx", "vscode.openWith", "flow.spreadsheet"],
    ["/vault/t.csv", "vscode.openWith", "flow.spreadsheet"],
    ["/vault/s.excalidraw", "vscode.openWith", "flow.drawing"],
  ])("opens %s with %s %s", async (file, command, viewType) => {
    await openGraphNode(vscode.Uri.file(file), 1);
    expect(commandCalls()).toContainEqual([
      command,
      expect.objectContaining({ path: file }),
      viewType,
      { viewColumn: 1, preview: false },
    ]);
  });

  it("opens other files (images, text) in the default editor", async () => {
    await openGraphNode(vscode.Uri.file("/vault/pic.png"), 3);
    expect(commandCalls()).toEqual([
      [
        "vscode.open",
        expect.objectContaining({ path: "/vault/pic.png" }),
        { viewColumn: 3, preview: false },
      ],
    ]);
  });

  it("routes graph.openNote for a PDF node to the PDF editor", async () => {
    const { send } = openWithState();
    await send({
      type: MessageType.GRAPH_OPEN_NOTE,
      payload: { uri: "file:///vault/doc.pdf" },
    });
    expect(
      commandCalls().some(
        (c) => c[0] === "vscode.openWith" && c[2] === "flow.pdf",
      ),
    ).toBe(true);
  });

  it("restores saved settings and the lock state before the first graph data", async () => {
    const saved = { version: 1, viewMode: "3d" };
    const { send, posted } = openWithState(
      memento({ [GRAPH_SETTINGS_STATE_KEY]: saved }),
    );
    await send({
      type: MessageType.GRAPH_REFRESH,
      payload: { reason: "panel_opened" },
    });
    const types = posted().map((m) => m.type);
    expect(types.slice(0, 3)).toEqual([
      MessageType.GRAPH_SETTINGS_RESTORE,
      MessageType.GRAPH_GROUP_LOCK_STATE,
      MessageType.GRAPH_UPDATE,
    ]);
    expect(posted()[0].payload).toEqual({ settings: saved });
    expect(posted()[1].payload).toEqual({ locked: true });
  });

  it("restores null when nothing is saved, and only on first load", async () => {
    const { send, posted } = openWithState();
    await send({
      type: MessageType.GRAPH_REFRESH,
      payload: { reason: "panel_opened" },
    });
    expect(posted()[0]).toEqual({
      type: MessageType.GRAPH_SETTINGS_RESTORE,
      payload: { settings: null },
    });
    const before = posted().length;
    await send({
      type: MessageType.GRAPH_REFRESH,
      payload: { reason: "user_requested" },
    });
    expect(
      posted()
        .slice(before)
        .map((m) => m.type),
    ).toEqual([MessageType.GRAPH_UPDATE]);
  });

  it("saves settings per workspace and hands them back on reopen (round trip)", async () => {
    const state = memento();
    const first = openWithState(state);
    const settings = { version: 1, viewMode: "3d", sheetOpen: true };
    await first.send({
      type: MessageType.GRAPH_SETTINGS_SAVE,
      payload: { settings },
    });
    expect(state.update).toHaveBeenCalledWith(
      GRAPH_SETTINGS_STATE_KEY,
      settings,
    );

    __resetGraphPanelForTests();
    const second = openWithState(state);
    await second.send({
      type: MessageType.GRAPH_REFRESH,
      payload: { reason: "panel_opened" },
    });
    expect(second.posted()[0]).toEqual({
      type: MessageType.GRAPH_SETTINGS_RESTORE,
      payload: { settings },
    });
  });

  it("locks the editor group on open unless the user unlocked it", () => {
    openWithState();
    expect(commandCalls()).toContainEqual(["workbench.action.lockEditorGroup"]);

    jest.clearAllMocks();
    __resetGraphPanelForTests();
    openWithState(memento({ [GRAPH_GROUP_LOCK_STATE_KEY]: false }));
    expect(commandCalls()).not.toContainEqual([
      "workbench.action.lockEditorGroup",
    ]);
  });

  it("toggles the group lock, remembers it and reports it back", async () => {
    const { panel, send, posted, state } = openWithState();
    await send({
      type: MessageType.GRAPH_SET_GROUP_LOCK,
      payload: { locked: false },
    });
    expect(panel.reveal).toHaveBeenCalledWith(2, false);
    expect(commandCalls()).toContainEqual([
      "workbench.action.unlockEditorGroup",
    ]);
    expect(state.update).toHaveBeenCalledWith(
      GRAPH_GROUP_LOCK_STATE_KEY,
      false,
    );
    expect(posted().at(-1)).toEqual({
      type: MessageType.GRAPH_GROUP_LOCK_STATE,
      payload: { locked: false },
    });
  });

  it("runs Rebuild index and refreshes the graph", async () => {
    const { send, posted } = openWithState();
    await send({ type: MessageType.GRAPH_REBUILD_INDEX, payload: {} });
    expect(commandCalls()).toContainEqual(["flow.knowledgeGraph.rebuildIndex"]);
    expect(posted().at(-1)?.type).toBe(MessageType.GRAPH_UPDATE);
  });

  it("reports a failed rebuild as a graph error", async () => {
    const { send, posted } = openWithState();
    (vscode.commands.executeCommand as jest.Mock).mockImplementation(
      async (id: unknown) => {
        if (id === "flow.knowledgeGraph.rebuildIndex") {
          throw new Error("disk full");
        }
        return undefined;
      },
    );
    try {
      await send({ type: MessageType.GRAPH_REBUILD_INDEX, payload: {} });
    } finally {
      (vscode.commands.executeCommand as jest.Mock).mockReset();
    }
    expect(posted().at(-1)).toEqual({
      type: MessageType.GRAPH_ERROR,
      payload: {
        message: "Could not rebuild the index: disk full",
        recoverable: true,
      },
    });
  });

  it("exports the canvas PNG to the chosen file", async () => {
    const target = vscode.Uri.file("/vault/graph.png");
    (vscode.window.showSaveDialog as jest.Mock).mockImplementation(
      async () => target,
    );
    (vscode.window.showInformationMessage as jest.Mock).mockImplementation(
      async () => undefined,
    );
    const png = Buffer.from([137, 80, 78, 71]).toString("base64");
    const result = await exportGraphImage(`data:image/png;base64,${png}`);
    expect(result).toBe(target);
    const [uri, bytes] = (vscode.workspace.fs.writeFile as jest.Mock).mock
      .calls[0];
    expect(uri).toBe(target);
    expect(Array.from(bytes as Uint8Array)).toEqual([137, 80, 78, 71]);
  });

  it("ignores non-PNG data and a cancelled save dialog", async () => {
    expect(
      await exportGraphImage("data:text/html;base64,AAAA"),
    ).toBeUndefined();
    (vscode.window.showSaveDialog as jest.Mock).mockImplementation(
      async () => undefined,
    );
    expect(
      await exportGraphImage("data:image/png;base64,AAAA"),
    ).toBeUndefined();
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
  });
});
