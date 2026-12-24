/**
 * Mock VS Code API for unit testing
 *
 * This provides minimal mocks for VS Code APIs used in our extension.
 * For integration tests that need real VS Code, use @vscode/test-electron.
 */

// Type definitions for mocks
export interface MockUri {
  fsPath: string;
  path: string;
  scheme: string;
  toString?: () => string;
  uri?: string;
}

export interface MockRange {
  start: Position;
  end: Position;
}

export interface MockTextDocument {
  getText(range?: MockRange): string;
  languageId: string;
  uri: MockUri;
  fileName: string;
  lineCount: number;
  lineAt(line: number): { text: string; lineNumber: number };
}

export interface MockTextEditor {
  document: MockTextDocument;
  selection: Selection;
  selections: Selection[];
}

// Mock StatusBarItem
export const mockStatusBarItem = {
  text: "",
  tooltip: "",
  command: undefined as string | undefined,
  show: jest.fn(),
  hide: jest.fn(),
  dispose: jest.fn(),
};

// Mock StatusBarAlignment enum
export enum StatusBarAlignment {
  Left = 1,
  Right = 2,
}

// Mock FileType enum
export enum FileType {
  Unknown = 0,
  File = 1,
  Directory = 2,
  SymbolicLink = 64,
}

export enum ProgressLocation {
  SourceControl = 1,
  Window = 10,
  Notification = 15,
}

// Mock TextEditorRevealType enum (values match VS Code's actual enum)
export enum TextEditorRevealType {
  Default = 0,
  InCenter = 1,
  InCenterIfOutsideViewport = 2,
  AtTop = 3,
}

// Mock ViewColumn enum (values match VS Code's actual enum)
export enum ViewColumn {
  Active = -1,
  Beside = -2,
  One = 1,
  Two = 2,
  Three = 3,
  Four = 4,
  Five = 5,
  Six = 6,
  Seven = 7,
  Eight = 8,
  Nine = 9,
}

/** Create a fresh mock webview panel (returned by createWebviewPanel). */
export function makeMockPanel() {
  let _html = "";
  let _msgHandler: ((msg: unknown) => void) | null = null;
  const panel = {
    webview: {
      asWebviewUri: jest.fn((uri: unknown) => uri),
      cspSource: "vscode-webview:",
      get html() {
        return _html;
      },
      set html(v: string) {
        _html = v;
      },
      onDidReceiveMessage: jest.fn((fn: (msg: unknown) => void) => {
        _msgHandler = fn;
        return { dispose: jest.fn() };
      }),
      postMessage: jest.fn(),
    },
    onDidChangeViewState: jest.fn(() => ({ dispose: jest.fn() })),
    onDidDispose: jest.fn(() => ({ dispose: jest.fn() })),
    dispose: jest.fn(),
    reveal: jest.fn(),
    /** Helper to simulate a message from the panel's inner webview. */
    simulateMessage(msg: unknown) {
      _msgHandler?.(msg);
    },
  };
  return panel;
}

// Mock window API
export const window = {
  createStatusBarItem: jest.fn(() => mockStatusBarItem),
  createWebviewPanel: jest.fn(() => makeMockPanel()),
  activeTextEditor: undefined as unknown,
  showErrorMessage: jest.fn(),
  showInformationMessage: jest.fn(),
  showWarningMessage: jest.fn(),
  setStatusBarMessage: jest.fn(() => ({ dispose: jest.fn() })),
  showTextDocument: jest.fn(async (_doc: unknown) => undefined),
  onDidChangeActiveTextEditor: jest.fn(() => ({ dispose: jest.fn() })),
  onDidChangeTextEditorSelection: jest.fn(() => ({ dispose: jest.fn() })),
  onDidChangeVisibleTextEditors: jest.fn(() => ({ dispose: jest.fn() })),
  withProgress: jest.fn(
    (
      _options: unknown,
      task: (progress: unknown, token: unknown) => unknown,
    ) => {
      return task(
        { report: jest.fn() },
        { isCancellationRequested: false, onCancellationRequested: jest.fn() },
      );
    },
  ),
  showSaveDialog: jest.fn(),
  showOpenDialog: jest.fn(),
  showInputBox: jest.fn(),
  showQuickPick: jest.fn(),
  createOutputChannel: jest.fn(() => ({
    appendLine: jest.fn(),
    show: jest.fn(),
    dispose: jest.fn(),
  })),
  tabGroups: {
    activeTabGroup: { activeTab: undefined as unknown },
    onDidChangeTabs: jest.fn(() => ({ dispose: jest.fn() })),
    onDidChangeTabGroups: jest.fn(() => ({ dispose: jest.fn() })),
  },
};

// Tab inputs (window.tabGroups.activeTabGroup.activeTab.input)
export class TabInputText {
  constructor(public uri: MockUri) {}
}

export class TabInputCustom {
  constructor(
    public uri: MockUri,
    public viewType: string,
  ) {}
}

// Diagnostics
export enum DiagnosticSeverity {
  Error = 0,
  Warning = 1,
  Information = 2,
  Hint = 3,
}

export class Diagnostic {
  public source?: string;
  public code?: string | number;
  constructor(
    public range: Range,
    public message: string,
    public severity: DiagnosticSeverity = DiagnosticSeverity.Error,
  ) {}
}

/** Map-backed DiagnosticCollection so tests can assert what was published. */
export function makeMockDiagnosticCollection(name: string) {
  const store = new Map<string, { uri: MockUri; diagnostics: Diagnostic[] }>();
  const keyOf = (uri: MockUri) => (uri.toString ? uri.toString() : uri.path);
  return {
    name,
    set: jest.fn((uri: MockUri, diagnostics: Diagnostic[] | undefined) => {
      if (!diagnostics) store.delete(keyOf(uri));
      else store.set(keyOf(uri), { uri, diagnostics: [...diagnostics] });
    }),
    delete: jest.fn((uri: MockUri) => {
      store.delete(keyOf(uri));
    }),
    clear: jest.fn(() => store.clear()),
    get: jest.fn((uri: MockUri) => store.get(keyOf(uri))?.diagnostics),
    has: jest.fn((uri: MockUri) => store.has(keyOf(uri))),
    forEach: jest.fn(
      (cb: (uri: MockUri, diagnostics: Diagnostic[]) => void) => {
        store.forEach((entry) => cb(entry.uri, entry.diagnostics));
      },
    ),
    get size() {
      return store.size;
    },
    dispose: jest.fn(() => store.clear()),
  };
}

export const languages = {
  createDiagnosticCollection: jest.fn((name: string) =>
    makeMockDiagnosticCollection(name),
  ),
};

// Mock workspace API
export const workspace = {
  onDidChangeTextDocument: jest.fn(() => ({ dispose: jest.fn() })),
  onDidOpenTextDocument: jest.fn(() => ({ dispose: jest.fn() })),
  onDidChangeConfiguration: jest.fn(() => ({ dispose: jest.fn() })),
  onDidGrantWorkspaceTrust: jest.fn(() => ({ dispose: jest.fn() })),
  textDocuments: [] as unknown[],
  onDidChangeWorkspaceFolders: jest.fn(() => ({ dispose: jest.fn() })),
  getWorkspaceFolder: jest.fn(),
  workspaceFolders: undefined as
    Array<{ uri: MockUri; name: string; index: number }> | undefined,
  getConfiguration: jest.fn(() => ({
    get: jest.fn((_key: string, defaultValue?: unknown) => defaultValue),
    inspect: jest.fn(() => undefined),
    update: jest.fn(),
  })),
  applyEdit: jest.fn(async (_edit?: unknown) => true),
  findFiles: jest.fn(async () => [] as MockUri[]),
  openTextDocument: jest.fn(async (_uri: unknown) => ({
    getText: () => "",
    positionAt: (offset: number) => new Position(0, offset),
  })),
  createFileSystemWatcher: jest.fn(() => ({
    onDidChange: jest.fn(() => ({ dispose: jest.fn() })),
    onDidCreate: jest.fn(() => ({ dispose: jest.fn() })),
    onDidDelete: jest.fn(() => ({ dispose: jest.fn() })),
    dispose: jest.fn(),
  })),
  fs: {
    stat: jest.fn(async (uri: MockUri) => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const nodeStat = await require("fs").promises.stat(uri.fsPath);
      return {
        type: nodeStat.isDirectory() ? FileType.Directory : FileType.File,
        ctime: nodeStat.ctimeMs,
        mtime: nodeStat.mtimeMs,
        size: nodeStat.size,
      };
    }),
    readFile: jest.fn(async (_uri: MockUri) => Buffer.from("")),
    writeFile: jest.fn(async (_uri: MockUri, _data: Uint8Array) => undefined),
    readDirectory: jest.fn(async (_uri: MockUri) => [] as [string, number][]),
    createDirectory: jest.fn(async (_uri: MockUri) => undefined),
    copy: jest.fn(async (_src: MockUri, _dst: MockUri) => undefined),
    rename: jest.fn(async (_src: MockUri, _dst: MockUri) => undefined),
    delete: jest.fn(async (_uri: MockUri) => undefined),
  },
};

// Mock commands API
export const commands = {
  registerCommand: jest.fn(() => ({ dispose: jest.fn() })),
  executeCommand: jest.fn(),
  getCommands: jest.fn(async (_filterInternal?: boolean) => [] as string[]),
};

// Mock Uri
export const Uri = {
  file: jest.fn((filePath: string) => {
    const normalized = filePath.replace(/\\/g, "/");
    const uriString = normalized.startsWith("/")
      ? `file://${normalized}`
      : `file:///${normalized}`;
    return {
      fsPath: filePath,
      path: normalized,
      scheme: "file",
      toString: () => uriString,
    };
  }),
  parse: jest.fn((uri: string) => ({
    fsPath: uri,
    path: uri,
    uri,
    scheme: "file",
    toString: () => uri,
  })),
  joinPath: jest.fn((base: any, ...parts: string[]) => {
    const basePath: string = base?.fsPath ?? "";
    const joined = [basePath, ...parts].join("/").replace(/\/+/g, "/");
    return {
      fsPath: joined,
      path: joined,
      scheme: base?.scheme ?? "file",
      toString: () => `file://${joined}`,
    };
  }),
};

// Mock env API
export const env = {
  openExternal: jest.fn(),
  clipboard: {
    writeText: jest.fn(async (_text: string) => undefined),
    readText: jest.fn(async () => ""),
  },
};

// Mock ConfigurationTarget enum
export enum ConfigurationTarget {
  Global = 1,
  Workspace = 2,
  WorkspaceFolder = 3,
}

// Mock TextDocument

export function createMockTextDocument(
  content: string,
  languageId = "markdown",
): any {
  return {
    getText: jest.fn((range?: MockRange) => {
      if (range) {
        // Simplified range extraction
        return content;
      }
      return content;
    }),
    languageId,
    uri: Uri.file("/test/document.md") as MockUri,
    fileName: "/test/document.md",
    lineCount: content.split("\n").length,
    lineAt: jest.fn((line: number) => ({
      text: content.split("\n")[line] || "",
      lineNumber: line,
    })),
  };
}

// Mock Selection
export class Selection {
  constructor(
    public anchor: { line: number; character: number },
    public active: { line: number; character: number },
  ) {}

  get isEmpty(): boolean {
    return (
      this.anchor.line === this.active.line &&
      this.anchor.character === this.active.character
    );
  }
}

// Mock TextEditor

export function createMockTextEditor(
  document: any,
  selection?: Selection,
): any {
  return {
    document,
    selection:
      selection ||
      new Selection({ line: 0, character: 0 }, { line: 0, character: 0 }),
    selections: [
      selection ||
        new Selection({ line: 0, character: 0 }, { line: 0, character: 0 }),
    ],
  };
}

// Reset all mocks helper
export function resetAllMocks() {
  jest.clearAllMocks();
  mockStatusBarItem.text = "";
  mockStatusBarItem.tooltip = "";
  mockStatusBarItem.command = undefined;
  window.activeTextEditor = undefined;
}

// Default export for module mock
// Minimal Position class
export class Position {
  constructor(
    public line: number,
    public character: number,
  ) {}
}

// Tree item + visuals
export class TreeItem {
  public iconPath:
    ThemeIcon | MockUri | { light: MockUri; dark: MockUri } | undefined;
  public description?: string;
  public command?: { command: string; title: string; arguments?: unknown[] };
  public contextValue?: string;
  constructor(
    public label: string,
    public collapsibleState?: number,
  ) {}
}

export class EventEmitter<T> {
  private _listeners: Array<(data: T) => void> = [];
  public event = (listener: (data: T) => void) => {
    this._listeners.push(listener);
    return {
      dispose: () => {
        this._listeners = this._listeners.filter((l) => l !== listener);
      },
    };
  };
  fire = (data: T) => {
    this._listeners.forEach((l) => l(data));
  };
  dispose = jest.fn(() => {
    this._listeners = [];
  });
}

export const TreeItemCollapsibleState = {
  None: 0,
  Collapsed: 1,
  Expanded: 2,
};

export class ThemeIcon {
  constructor(
    public id: string,
    public color?: ThemeColor,
  ) {}
}

export class ThemeColor {
  constructor(public id: string) {}
}

// Mock Language Model API
export const LanguageModelChatMessage = {
  User: jest.fn((content: string | any[]) => ({ role: "user", content })),
};

export class LanguageModelTextPart {
  constructor(public value: string) {}
}

export class LanguageModelDataPart {
  constructor(
    public mimeType: string,
    public data: Buffer,
  ) {}
}

export class LanguageModelError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
    this.name = "LanguageModelError";
  }
}

export class CancellationTokenSource {
  token = {
    isCancellationRequested: false,
    onCancellationRequested: jest.fn(),
  };
  cancel = jest.fn(() => {
    this.token.isCancellationRequested = true;
  });
  dispose = jest.fn();
}

export const lm = {
  selectChatModels: jest.fn(async () => []),
};

// VS Code 1.101+ MCP server definition (lm.registerMcpServerDefinitionProvider
// is deliberately absent: tests opt in to simulate a host that has it).
export class McpStdioServerDefinition {
  constructor(
    public label: string,
    public command: string,
    public args: string[] = [],
    public env: Record<string, string | number | null> = {},
    public version?: string,
  ) {}
}

export const extensions = {
  getExtension: jest.fn().mockReturnValue(undefined),
};

// Minimal RelativePattern class (used by workspace.findFiles)
export class RelativePattern {
  constructor(
    public base: string | { uri: MockUri },
    public pattern: string,
  ) {}
}

export default {
  window,
  workspace,
  commands,
  Uri,
  StatusBarAlignment,
  FileType,
  ProgressLocation,
  ViewColumn,
  TextEditorRevealType,
  Selection,
  TreeItem,
  EventEmitter,
  TreeItemCollapsibleState,
  ThemeIcon,
  ThemeColor,
  RelativePattern,
  LanguageModelChatMessage,
  LanguageModelTextPart,
  LanguageModelDataPart,
  LanguageModelError,
  CancellationTokenSource,
  lm,
  makeMockPanel,
};

// Minimal Range class
export class Range {
  constructor(
    public start: Position,
    public end: Position,
  ) {}
}

// TextDocument line ending (values match the real API)
export enum EndOfLine {
  LF = 1,
  CRLF = 2,
}

// TextDocument save reason (values match the real API)
export enum TextDocumentSaveReason {
  Manual = 1,
  AfterDelay = 2,
  FocusOut = 3,
}

// Minimal WorkspaceEdit mock
export class WorkspaceEdit {
  public replaces: Array<{ uri: MockUri; range: Range; text: string }> = [];

  get size(): number {
    return this.replaces.length;
  }

  replace(uri: MockUri, range: Range, text: string) {
    this.replaces.push({ uri, range, text });
  }
}

// Minimal CodeAction / CodeActionKind
export class CodeActionKind {
  static readonly QuickFix = new CodeActionKind("quickfix");
  private constructor(public readonly value: string) {}
}

export class CodeAction {
  public diagnostics?: Diagnostic[];
  public command?: { command: string; title: string; arguments?: unknown[] };
  public isPreferred?: boolean;
  constructor(
    public title: string,
    public kind?: CodeActionKind,
  ) {}
}

// Minimal Language Model tool result (spec 140: LM tool tests read `content[].value`).
export class LanguageModelToolResult {
  constructor(public content: Array<LanguageModelTextPart>) {}
}
