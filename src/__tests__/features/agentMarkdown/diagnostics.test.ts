/** @jest-environment node */
/**
 * Spec 120 User Story 2: flow-markdown diagnostics in the Problems panel.
 * The lint engine is mocked — its rules are covered in
 * src/__tests__/services/markdownSyntax/; this file covers the wiring.
 */
import * as vscode from "vscode";
import type {
  IconCatalog,
  LintOptions,
  MarkdownFinding,
} from "../../../services/markdownSyntax";
import {
  buildScanExcludeGlob,
  DIAGNOSTIC_SOURCE,
  findingToDiagnostic,
  isInAlwaysExcludedFolder,
  isMarkdownFileUri,
  MarkdownDiagnostics,
  MAX_LINT_BYTES,
} from "../../../features/agentMarkdown/diagnostics";

const mockLint = jest.fn<MarkdownFinding[], [string, LintOptions?]>();
jest.mock("../../../services/markdownSyntax", () => ({
  lintMarkdown: (text: string, options?: LintOptions) =>
    mockLint(text, options),
}));

const NO_ICONS: LintOptions = { iconCatalog: null };

const FINDING: MarkdownFinding = {
  code: "FM001",
  line: 2,
  startColumn: 4,
  endColumn: 13,
  message: "`==text==` renders as literal text.",
  fix: "Use <mark>text</mark>.",
};

type Listener<T> = (arg: T) => void;

interface Captured {
  open?: Listener<{ uri: vscode.Uri }>;
  change?: Listener<{ document: { uri: vscode.Uri } }>;
  config?: Listener<{ affectsConfiguration: (s: string) => boolean }>;
  fsCreate?: Listener<vscode.Uri>;
  fsChange?: Listener<vscode.Uri>;
  fsDelete?: Listener<vscode.Uri>;
}

const ws = vscode.workspace as unknown as {
  onDidOpenTextDocument: jest.Mock;
  onDidChangeTextDocument: jest.Mock;
  onDidChangeConfiguration: jest.Mock;
  createFileSystemWatcher: jest.Mock;
  getConfiguration: jest.Mock;
  getWorkspaceFolder: jest.Mock;
  findFiles: jest.Mock;
  textDocuments: unknown[];
  fs: { stat: jest.Mock; readFile: jest.Mock };
};

let captured: Captured;
let validationEnabled: boolean;
let filesExclude: Record<string, boolean>;

function uri(p: string): vscode.Uri {
  return vscode.Uri.file(p);
}

function setup(
  loadIconCatalog?: () => Promise<IconCatalog | null>,
): MarkdownDiagnostics {
  captured = {};
  ws.onDidOpenTextDocument.mockImplementation((l: Captured["open"]) => {
    captured.open = l;
    return { dispose: jest.fn() };
  });
  ws.onDidChangeTextDocument.mockImplementation((l: Captured["change"]) => {
    captured.change = l;
    return { dispose: jest.fn() };
  });
  ws.onDidChangeConfiguration.mockImplementation((l: Captured["config"]) => {
    captured.config = l;
    return { dispose: jest.fn() };
  });
  ws.createFileSystemWatcher.mockImplementation(() => ({
    onDidCreate: (l: Listener<vscode.Uri>) => (
      (captured.fsCreate = l),
      { dispose: jest.fn() }
    ),
    onDidChange: (l: Listener<vscode.Uri>) => (
      (captured.fsChange = l),
      { dispose: jest.fn() }
    ),
    onDidDelete: (l: Listener<vscode.Uri>) => (
      (captured.fsDelete = l),
      { dispose: jest.fn() }
    ),
    dispose: jest.fn(),
  }));
  return new MarkdownDiagnostics({ debounceMs: 300, loadIconCatalog });
}

function toggleSetting(enabled: boolean): void {
  validationEnabled = enabled;
  captured.config?.({ affectsConfiguration: () => true });
}

/** Flush the debounce timer and the async read chain behind it. */
async function flush(): Promise<void> {
  jest.advanceTimersByTime(300);
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockLint.mockReset().mockReturnValue([FINDING]);
  validationEnabled = true;
  filesExclude = {};
  ws.textDocuments = [];
  ws.getWorkspaceFolder.mockImplementation(() => ({
    uri: uri("/ws"),
    name: "ws",
    index: 0,
  }));
  ws.getConfiguration.mockImplementation((section?: string) => ({
    get: (key: string, def?: unknown) => {
      if (section === "files" && key === "exclude") return filesExclude;
      if (key === "agentMarkdown.validation.enabled") return validationEnabled;
      return def;
    },
    update: jest.fn(),
  }));
  ws.fs.stat.mockResolvedValue({ size: 100, type: 1, ctime: 0, mtime: 0 });
  ws.fs.readFile.mockResolvedValue(Buffer.from("# disk\n\n==x==\n"));
  ws.findFiles.mockResolvedValue([]);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("pure helpers", () => {
  it("findingToDiagnostic maps range, severity, source, code and message", () => {
    const d = findingToDiagnostic(FINDING);
    expect(d.range.start).toEqual(new vscode.Position(2, 4));
    expect(d.range.end).toEqual(new vscode.Position(2, 13));
    expect(d.severity).toBe(vscode.DiagnosticSeverity.Warning);
    expect(d.source).toBe("flow-markdown");
    expect(d.code).toBe("FM001");
    expect(d.message).toBe(
      "`==text==` renders as literal text. Fix: Use <mark>text</mark>.",
    );
  });

  it("isMarkdownFileUri accepts only file-scheme .md", () => {
    expect(isMarkdownFileUri(uri("/ws/a.md"))).toBe(true);
    expect(isMarkdownFileUri(uri("/ws/A.MD"))).toBe(true);
    expect(isMarkdownFileUri(uri("/ws/a.txt"))).toBe(false);
    expect(
      isMarkdownFileUri({
        ...uri("/ws/a.md"),
        scheme: "untitled",
      } as vscode.Uri),
    ).toBe(false);
  });

  it("isInAlwaysExcludedFolder flags node_modules/.git/dist/out segments", () => {
    expect(isInAlwaysExcludedFolder("/node_modules/pkg/README.md")).toBe(true);
    expect(isInAlwaysExcludedFolder("/docs/out/x.md")).toBe(true);
    expect(isInAlwaysExcludedFolder("/docs/outline.md")).toBe(false);
  });

  it("buildScanExcludeGlob merges enabled files.exclude entries", () => {
    const glob = buildScanExcludeGlob({ "**/archive": true, "**/tmp": false });
    expect(glob).toContain("**/node_modules/**");
    expect(glob).toContain("**/archive");
    expect(glob).not.toContain("**/tmp");
  });
});

describe("MarkdownDiagnostics", () => {
  it("publishes findings for a changed open document under flow-markdown", async () => {
    const d = setup();
    const doc = { uri: uri("/ws/doc.md"), getText: () => "editor text" };
    ws.textDocuments = [doc];
    captured.change?.({ document: doc });
    await flush();

    expect(d.collection.name).toBe(DIAGNOSTIC_SOURCE);
    expect(mockLint).toHaveBeenCalledWith("editor text", NO_ICONS);
    const published = d.collection.get(doc.uri);
    expect(published).toHaveLength(1);
    expect(published?.[0].code).toBe("FM001");
    expect(published?.[0].source).toBe("flow-markdown");
    d.dispose();
  });

  it("debounces rapid changes into one lint", async () => {
    const d = setup();
    const doc = { uri: uri("/ws/doc.md"), getText: () => "t" };
    ws.textDocuments = [doc];
    captured.change?.({ document: doc });
    jest.advanceTimersByTime(100);
    captured.change?.({ document: doc });
    await flush();
    expect(mockLint).toHaveBeenCalledTimes(1);
    d.dispose();
  });

  it("lints a file created on disk by reading it through workspace.fs", async () => {
    const d = setup();
    const file = uri("/ws/agent.md");
    captured.fsCreate?.(file);
    await flush();
    expect(mockLint).toHaveBeenCalledWith("# disk\n\n==x==\n", NO_ICONS);
    expect(d.collection.get(file)).toHaveLength(1);
    d.dispose();
  });

  it("clears a file's diagnostics when it is fixed", async () => {
    const d = setup();
    const file = uri("/ws/agent.md");
    captured.fsChange?.(file);
    await flush();
    mockLint.mockReturnValue([]);
    captured.fsChange?.(file);
    await flush();
    expect(d.collection.get(file)).toBeUndefined();
    d.dispose();
  });

  it("clears a file's diagnostics when it is deleted", async () => {
    const d = setup();
    const file = uri("/ws/agent.md");
    captured.fsCreate?.(file);
    await flush();
    captured.fsDelete?.(file);
    expect(d.collection.get(file)).toBeUndefined();
    d.dispose();
  });

  it("skips files over 1 MB on disk without reading them", async () => {
    const d = setup();
    ws.fs.stat.mockResolvedValue({ size: MAX_LINT_BYTES + 1, type: 1 });
    const file = uri("/ws/huge.md");
    captured.fsCreate?.(file);
    await flush();
    expect(ws.fs.readFile).not.toHaveBeenCalled();
    expect(d.collection.get(file)).toBeUndefined();
    d.dispose();
  });

  it("skips open documents over 1 MB", async () => {
    const d = setup();
    const big = "a".repeat(MAX_LINT_BYTES + 1);
    const doc = { uri: uri("/ws/huge.md"), getText: () => big };
    ws.textDocuments = [doc];
    captured.open?.(doc);
    await flush();
    expect(mockLint).not.toHaveBeenCalled();
    d.dispose();
  });

  it("ignores non-.md, non-file and node_modules documents", async () => {
    const d = setup();
    captured.open?.({ uri: uri("/ws/notes.txt") });
    captured.open?.({
      uri: { ...uri("/ws/x.md"), scheme: "git" } as vscode.Uri,
    });
    captured.fsCreate?.(uri("/ws/node_modules/pkg/README.md"));
    await flush();
    expect(mockLint).not.toHaveBeenCalled();
    d.dispose();
  });

  it("clears everything and stops linting when the setting is turned off", async () => {
    const d = setup();
    const file = uri("/ws/agent.md");
    captured.fsCreate?.(file);
    await flush();
    expect(d.collection.get(file)).toHaveLength(1);

    toggleSetting(false);
    expect(d.collection.get(file)).toBeUndefined();

    mockLint.mockClear();
    captured.fsChange?.(file);
    await flush();
    expect(mockLint).not.toHaveBeenCalled();
    d.dispose();
  });

  it("rescans the workspace when the setting is turned back on", async () => {
    validationEnabled = false;
    const d = setup();
    const file = uri("/ws/agent.md");
    ws.findFiles.mockResolvedValue([file]);
    toggleSetting(true);
    await flush();
    expect(ws.findFiles).toHaveBeenCalledWith(
      "**/*.md",
      expect.any(String),
      2000,
    );
    expect(d.collection.get(file)).toHaveLength(1);
    d.dispose();
  });

  it("initial scan passes files.exclude into the findFiles exclude glob", async () => {
    filesExclude = { "**/archive": true };
    const d = setup();
    d.start();
    await flush();
    const exclude = ws.findFiles.mock.calls[0][1] as string;
    expect(exclude).toContain("**/archive");
    expect(exclude).toContain("**/.git/**");
    d.dispose();
  });

  describe("icon catalog (spec 121, FR-030)", () => {
    const catalog: IconCatalog = { isKnownIcon: () => true };

    it("waits for the icon catalog and passes it to the linter", async () => {
      let resolve: (c: IconCatalog | null) => void = () => undefined;
      const pending = new Promise<IconCatalog | null>((r) => (resolve = r));
      const load = jest.fn(() => pending);
      const d = setup(load);
      const file = uri("/ws/agent.md");
      captured.fsCreate?.(file);
      await flush();
      expect(mockLint).not.toHaveBeenCalled();

      resolve(catalog);
      await flush();
      expect(load).toHaveBeenCalledTimes(1);
      expect(mockLint).toHaveBeenCalledWith(expect.any(String), {
        iconCatalog: catalog,
      });
      d.dispose();
    });

    it("lints without icons when the catalog fails to load", async () => {
      const d = setup(() => Promise.reject(new Error("missing")));
      const file = uri("/ws/agent.md");
      captured.fsCreate?.(file);
      await flush();
      expect(mockLint).toHaveBeenCalledWith(expect.any(String), NO_ICONS);
      expect(d.collection.get(file)).toHaveLength(1);
      d.dispose();
    });
  });
});
