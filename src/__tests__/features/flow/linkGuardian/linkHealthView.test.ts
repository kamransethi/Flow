/**
 * Tests for the Link health view, its commands, Problems-panel diagnostics
 * and quick fixes (spec 125, WP-A2; UX review P-11 to P-13).
 */
import * as path from "path";

jest.mock("vscode", () => {
  const base = jest.requireActual("../../../../__mocks__/vscode");
  class CodeAction {
    edit?: unknown;
    diagnostics?: unknown[];
    isPreferred?: boolean;
    constructor(
      public title: string,
      public kind: string,
    ) {}
  }
  return {
    ...base,
    CodeAction,
    CodeActionKind: { QuickFix: "quickfix" },
    languages: {
      ...base.languages,
      registerCodeActionsProvider: jest.fn(() => ({ dispose: jest.fn() })),
    },
    window: {
      ...base.window,
      createTreeView: jest.fn(() => ({
        message: undefined,
        badge: undefined,
        dispose: jest.fn(),
        onDidChangeVisibility: jest.fn(() => ({ dispose: jest.fn() })),
      })),
    },
  };
});

import * as vscode from "vscode";
import {
  registerLinkHealth,
  type LinkHealthRegistration,
} from "../../../../features/flow/linkGuardian/linkHealthView";
import type {
  LinkHealthDb,
  LinkHealthDeps,
} from "../../../../features/flow/linkGuardian/linkHealthStore";
import { LinkHealthCodeActionProvider } from "../../../../features/flow/linkGuardian/linkHealthDiagnostics";
import { setActiveWebviewPanel } from "../../../../core/activeWebview";
import type { LinkHealth } from "../../../../core/graph/linkHealth";

const WS = path.resolve("/ws");

const FILES: Record<string, string> = {
  "a.md": "# A\n[[readme]] here\n",
  "notes/b.md": "intro\nsee [gone](./gone.md) now\n",
};

const health: LinkHealth = {
  broken: [
    {
      from: "notes/b.md",
      target: "./gone.md",
      line: 2,
      text: "see [gone](./gone.md) now",
      linkType: "markdown",
      reason: "missing-file",
    },
  ],
  ambiguous: [
    {
      from: "a.md",
      target: "readme",
      line: 2,
      text: "[[readme]] here",
      candidates: ["readme.md", "x/readme.md"],
      chosen: "readme.md",
    },
  ],
};

interface MockDoc {
  uri: vscode.Uri;
  isDirty: boolean;
  lineCount: number;
  lineAt(n: number): { text: string; range: vscode.Range };
  save: jest.Mock;
}

function mockDoc(rel: string): MockDoc {
  const lines = FILES[rel].split("\n");
  return {
    uri: vscode.Uri.file(path.join(WS, rel)),
    isDirty: false,
    lineCount: lines.length,
    lineAt: (n: number) => ({
      text: lines[n],
      range: new vscode.Range(
        new vscode.Position(n, 0),
        new vscode.Position(n, lines[n].length),
      ),
    }),
    save: jest.fn(async () => true),
  };
}

let currentHealth: LinkHealth;
let indexListener: (() => void) | undefined;
let reg: LinkHealthRegistration;
let deps: LinkHealthDeps & {
  reindexFile: jest.Mock;
  findFilesNamed: jest.Mock;
};

function setup(): void {
  const db: LinkHealthDb = {
    getLinkHealth: () => currentHealth,
    getAllDocuments: () => [
      { path: "a.md" },
      { path: "notes/b.md" },
      { path: "readme.md" },
      { path: "x/readme.md" },
    ],
    getDocumentBody: () => undefined,
  };
  deps = {
    workspacePaths: () => [WS],
    getDb: (ws) => (ws === WS ? db : undefined),
    onIndexChange: (listener) => {
      indexListener = listener;
      return { dispose: jest.fn() };
    },
    reindexFile: jest.fn(async () => undefined),
    findFilesNamed: jest.fn(async () => [] as string[]),
    readFile: (abs) =>
      FILES[path.relative(WS, abs).split(path.sep).join("/")] ?? null,
  };
  reg = registerLinkHealth(
    {
      subscriptions: [],
      workspaceState: workspaceMemento,
    } as unknown as vscode.ExtensionContext,
    deps,
  );
}

const mementoData = new Map<string, unknown>();
const workspaceMemento = {
  get: (k: string) => mementoData.get(k),
  update: (k: string, v: unknown) => {
    mementoData.set(k, v);
    return Promise.resolve();
  },
};

function command(id: string): (...args: unknown[]) => Promise<unknown> {
  const call = (vscode.commands.registerCommand as jest.Mock).mock.calls.find(
    (c) => c[0] === id,
  );
  if (!call) throw new Error(`command ${id} not registered`);
  return call[1];
}

function issueIn(file: string) {
  const issue = reg.store.visibleIssues.find((i) => i.file === file);
  if (!issue) throw new Error(`no issue in ${file}`);
  return issue;
}

beforeEach(() => {
  jest.clearAllMocks();
  mementoData.clear();
  (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders = [
    { uri: vscode.Uri.file(WS), name: "ws", index: 0 },
  ];
  currentHealth = health;
  indexListener = undefined;
  setActiveWebviewPanel(undefined);
  (vscode.workspace.openTextDocument as jest.Mock).mockImplementation(
    async (uri: vscode.Uri) =>
      mockDoc(path.relative(WS, uri.fsPath).split(path.sep).join("/")),
  );
  setup();
});

describe("Link health store", () => {
  it("refreshes when the link index changes", () => {
    jest.useFakeTimers();
    try {
      currentHealth = { broken: [], ambiguous: [] };
      indexListener?.();
      expect(reg.store.visibleIssues).toHaveLength(2);
      jest.advanceTimersByTime(400);
      expect(reg.store.visibleIssues).toHaveLength(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it("re-scans on the rescan command", async () => {
    currentHealth = { broken: health.broken, ambiguous: [] };
    await command("flow.linkHealth.rescan")();
    expect(reg.store.visibleIssues.map((i) => i.kind)).toEqual(["broken"]);
  });

  it("exposes no tree view and no badge", () => {
    expect(vscode.window.createTreeView).not.toHaveBeenCalled();
  });
});

describe("fixBrokenLinks (Show all broken links)", () => {
  it("opens the Problems panel while Flow Home is hidden", async () => {
    await command("flow.fixBrokenLinks")();
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "workbench.actions.view.problems",
    );
    expect(vscode.window.showQuickPick).not.toHaveBeenCalled();
  });

  it("opens Flow Home on the Workspace tab when the feature flag is on", async () => {
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValueOnce({
      get: (_key: string, fallback?: unknown) =>
        _key === "home.enabled" ? true : fallback,
      inspect: () => undefined,
      update: jest.fn(),
    });
    await command("flow.fixBrokenLinks")();
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "flow.home.open",
      "workspace",
    );
    expect(vscode.window.showQuickPick).not.toHaveBeenCalled();
  });

  it("scopes the store to the Explorer folder, and clears the scope without one", async () => {
    await command("flow.fixBrokenLinks")(
      vscode.Uri.file(path.join(WS, "notes")),
    );
    expect(reg.store.scope).toBe(path.join(WS, "notes"));
    expect(reg.store.visibleIssues.map((i) => i.file)).toEqual(["notes/b.md"]);

    await command("flow.fixBrokenLinks")();
    expect(reg.store.scope).toBeUndefined();
    expect(reg.store.visibleIssues).toHaveLength(2);
  });
});

describe("remembered Needs attention scope (spec 162)", () => {
  it("stores a scope change and clears it for Whole workspace", async () => {
    await command("flow.fixBrokenLinks")(
      vscode.Uri.file(path.join(WS, "notes")),
    );
    expect(mementoData.get("flowHome.linkScope")).toBe(path.join(WS, "notes"));
    await command("flow.fixBrokenLinks")();
    expect(mementoData.get("flowHome.linkScope")).toBeUndefined();
  });

  it("drops a remembered folder that no longer exists", () => {
    mementoData.set("flowHome.linkScope", path.join(WS, "gone"));
    setup();
    expect(reg.store.scope).toBeUndefined();
    expect(mementoData.get("flowHome.linkScope")).toBeUndefined();
  });
});

describe("fixLink", () => {
  it("offers the candidates in a QuickPick and applies the chosen one", async () => {
    (vscode.window.showQuickPick as jest.Mock).mockImplementation(
      async (items: Array<{ label: string }>) =>
        items.find((i) => i.label === "x/readme.md"),
    );
    const linkNode = issueIn("a.md");
    await command("flow.linkHealth.fixLink")(linkNode);

    const items = (vscode.window.showQuickPick as jest.Mock).mock.calls[0][0];
    expect(items.map((i: { label: string }) => i.label)).toEqual([
      "readme.md",
      "x/readme.md",
    ]);
    const edit = (vscode.workspace.applyEdit as jest.Mock).mock.calls[0][0];
    expect(edit.replaces).toHaveLength(1);
    expect(edit.replaces[0].text).toBe("[[x/readme|readme]] here");
    expect(edit.replaces[0].range.start.line).toBe(1);
    expect(deps.reindexFile).toHaveBeenCalledWith(
      WS,
      expect.objectContaining({ fsPath: path.join(WS, "a.md") }),
    );
  });

  it("applies a single candidate without asking", async () => {
    deps.findFilesNamed.mockResolvedValue(["archive/gone.md"]);
    const linkNode = issueIn("notes/b.md");
    await command("flow.linkHealth.fixLink")(linkNode);

    expect(deps.findFilesNamed).toHaveBeenCalledWith(WS, "gone.md");
    expect(vscode.window.showQuickPick).not.toHaveBeenCalled();
    const edit = (vscode.workspace.applyEdit as jest.Mock).mock.calls[0][0];
    expect(edit.replaces[0].text).toBe("see [gone](../archive/gone.md) now");
  });

  it("explains when there is nothing to point the link at", async () => {
    const linkNode = issueIn("notes/b.md");
    await command("flow.linkHealth.fixLink")(linkNode);
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining("No file matching ./gone.md"),
      "Go to link",
    );
  });
});

describe("Problems panel", () => {
  it("has one diagnostic per issue in the store", () => {
    const collection = reg.diagnostics as unknown as {
      size: number;
      get(uri: vscode.Uri): vscode.Diagnostic[] | undefined;
    };
    expect(collection.size).toBe(2);
    const b = collection.get(vscode.Uri.file(path.join(WS, "notes/b.md")));
    expect(b).toHaveLength(1);
    expect(b?.[0].source).toBe("Flow links");
    expect(b?.[0].severity).toBe(vscode.DiagnosticSeverity.Warning);
    expect(b?.[0].range.start).toEqual({ line: 1, character: 11 });
    expect(b?.[0].range.end).toEqual({ line: 1, character: 20 });
    const a = collection.get(vscode.Uri.file(path.join(WS, "a.md")));
    expect(a?.[0].severity).toBe(vscode.DiagnosticSeverity.Information);
    expect(a?.[0].range.start).toEqual({ line: 1, character: 0 });
    expect(a?.[0].range.end).toEqual({ line: 1, character: 10 });
  });

  it("drops diagnostics when the links are fixed", async () => {
    currentHealth = { broken: [], ambiguous: [] };
    await command("flow.linkHealth.rescan")();
    expect((reg.diagnostics as unknown as { size: number }).size).toBe(0);
  });

  it("offers the fixes as Markdown quick fixes", async () => {
    expect(vscode.languages.registerCodeActionsProvider).toHaveBeenCalledWith(
      { language: "markdown" },
      expect.any(LinkHealthCodeActionProvider),
      { providedCodeActionKinds: ["quickfix"] },
    );
    const provider = (vscode.languages.registerCodeActionsProvider as jest.Mock)
      .mock.calls[0][1] as LinkHealthCodeActionProvider;
    const uri = vscode.Uri.file(path.join(WS, "a.md"));
    const diagnostic = (
      reg.diagnostics as unknown as {
        get(u: vscode.Uri): vscode.Diagnostic[];
      }
    ).get(uri)[0];
    const actions = await provider.provideCodeActions(
      mockDoc("a.md") as unknown as vscode.TextDocument,
      diagnostic.range,
      { diagnostics: [diagnostic] } as unknown as vscode.CodeActionContext,
    );
    expect(actions.map((a) => a.title)).toEqual([
      "Point link to readme.md",
      "Point link to x/readme.md",
    ]);
    expect(actions[0].kind).toBe("quickfix");
    const edit = actions[1].edit as unknown as {
      replaces: Array<{ text: string }>;
    };
    expect(edit.replaces[0].text).toBe("[[x/readme|readme]] here");
  });
});

describe("showIssues and audit.start", () => {
  function activePanel() {
    const panel = (
      vscode as unknown as { makeMockPanel: () => vscode.WebviewPanel }
    ).makeMockPanel();
    setActiveWebviewPanel(panel);
    return panel.webview.postMessage as jest.Mock;
  }

  it("showIssues opens Properties → Issues in the active Flow editor", async () => {
    const post = activePanel();
    await command("flow.linkHealth.showIssues")();
    expect(post).toHaveBeenCalledWith({
      type: "openPropertiesTab",
      tab: "issues",
    });
    expect(vscode.commands.executeCommand).not.toHaveBeenCalledWith(
      "flow.home.open",
      "workspace",
    );
  });

  it("showIssues opens the Problems panel without a Flow editor while Flow Home is hidden", async () => {
    await command("flow.linkHealth.showIssues")();
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "workbench.actions.view.problems",
    );
  });

  it("showIssues opens Home on the Workspace tab without a Flow editor when enabled", async () => {
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValueOnce({
      get: (_key: string, fallback?: unknown) =>
        _key === "home.enabled" ? true : fallback,
      inspect: () => undefined,
      update: jest.fn(),
    });
    await command("flow.linkHealth.showIssues")();
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "flow.home.open",
      "workspace",
    );
  });

  it("audit.start opens Issues and runs the audit", async () => {
    const post = activePanel();
    await command("flow.audit.start")();
    expect(post).toHaveBeenCalledWith({
      type: "openPropertiesTab",
      tab: "issues",
      runAudit: true,
    });
  });

  it("audit.start asks for a Markdown file in Flow without a Flow editor", async () => {
    await command("flow.audit.start")();
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      "Open a Markdown file in Flow to check it.",
    );
  });
});
