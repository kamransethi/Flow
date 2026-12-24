/**
 * Spec 143 AC11 (host side): graph.createNote makes the note from the
 * template inside the workspace, opens it, never overwrites an existing file
 * and reports failure through the shared error toast.
 */
import {
  describe,
  expect,
  it,
  jest,
  beforeEach,
  afterEach,
} from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import {
  __resetGraphPanelForTests,
  openGraphPanel,
} from "../../../features/flow/graphPanel";
import { createProjectionContext } from "./graphTestUtils";

jest.mock("../../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));

type Listener = (message: unknown) => Promise<void> | void;

let ws: string;
let listener: Listener;

function openPanel(): void {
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
    } as unknown as vscode.ExtensionContext,
    () => [
      createProjectionContext(ws, [{ path: "a.md", title: "A" }], {
        "a.md": [],
      }),
    ],
    () => [ws],
  );
  listener = listeners[0];
}

beforeEach(() => {
  jest.clearAllMocks();
  __resetGraphPanelForTests();
  ws = fs.mkdtempSync(path.join(os.tmpdir(), "flow-create-note-"));
  (
    vscode as unknown as { ViewColumn: { Beside: number; One: number } }
  ).ViewColumn = { Beside: 2, One: 1 };
  (vscode.Uri as unknown as { joinPath: jest.Mock }).joinPath = jest
    .fn()
    .mockReturnValue(vscode.Uri.file("/ext/dist"));
  (vscode.window as unknown as { tabGroups?: unknown }).tabGroups = {
    all: [],
  };
  openPanel();
});

afterEach(() => {
  fs.rmSync(ws, { recursive: true, force: true });
});

const send = (payload: Record<string, unknown>) =>
  listener({ type: "graph.createNote", payload });

describe("graph.createNote", () => {
  it("creates the note from the default template and opens it", async () => {
    await send({ workspacePath: ws, target: "q3-plan" });
    const file = path.join(ws, "q3-plan.md");
    expect(fs.readFileSync(file, "utf8")).toBe("# q3-plan\n");
    const calls = (vscode.commands.executeCommand as jest.Mock).mock.calls;
    expect(calls.some((c) => JSON.stringify(c).includes("q3-plan.md"))).toBe(
      true,
    );
  });

  it("never overwrites an existing file and shows an error toast", async () => {
    const file = path.join(ws, "q3-plan.md");
    fs.writeFileSync(file, "keep me\n");
    await send({ workspacePath: ws, target: "q3-plan" });
    expect(fs.readFileSync(file, "utf8")).toBe("keep me\n");
    expect(vscode.window.showErrorMessage as jest.Mock).toHaveBeenCalled();
  });

  it("refuses a target that escapes the workspace", async () => {
    await send({ workspacePath: ws, target: "../../escape" });
    expect(fs.existsSync(path.join(ws, "..", "..", "escape.md"))).toBe(false);
    expect(vscode.window.showErrorMessage as jest.Mock).toHaveBeenCalled();
  });

  it("ignores a message without a target", async () => {
    await send({ workspacePath: ws });
    expect(fs.readdirSync(ws)).toEqual([]);
  });
});
