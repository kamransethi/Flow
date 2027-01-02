/**
 * Preview-first diagram file editor: .mmd/.d2/.dot documents open in the
 * generic custom editor, edits apply to the TextDocument and external changes
 * are pushed in place.
 */
import * as vscode from "vscode";
import { makeMockPanel } from "../../__mocks__/vscode";
import { MessageType } from "../../shared/messageTypes";

jest.mock("../../core/logger", () => ({
  logWarn: jest.fn(),
  logInfo: jest.fn(),
  logError: jest.fn(),
}));
const renderDiagramWithCli = jest.fn();
const invalidateDiagramCliAvailability = jest.fn();
jest.mock("../../services/diagramCli", () => ({
  renderDiagramWithCli: (...args: unknown[]) => renderDiagramWithCli(...args),
  invalidateDiagramCliAvailability: (...args: unknown[]) =>
    invalidateDiagramCliAvailability(...args),
}));
import {
  CLI_DIAGRAM_VIEW_TYPE,
  DIAGRAM_VIEW_TYPE,
  LEGACY_DIAGRAM_VIEW_TYPES,
  DiagramCliFileEditorProvider,
  registerDiagramCliFileEditor,
} from "../../editor/diagramCliFileEditor";

const ctx = {
  extensionUri: vscode.Uri.file("/ext"),
} as unknown as vscode.ExtensionContext;
const token = {} as vscode.CancellationToken;

async function open(initial = "a -> b", file = "/ws/arch.d2") {
  let text = initial;
  const doc = {
    uri: vscode.Uri.file(file),
    lineCount: 1,
    getText: () => text,
  };
  const panel = makeMockPanel();
  let docListener: ((e: unknown) => void) | null = null;
  (vscode.workspace.onDidChangeTextDocument as jest.Mock).mockImplementation(
    (fn: (e: unknown) => void) => {
      docListener = fn;
      return { dispose: jest.fn() };
    },
  );
  await new DiagramCliFileEditorProvider(ctx).resolveCustomTextEditor(
    doc as unknown as vscode.TextDocument,
    panel as unknown as vscode.WebviewPanel,
    token,
  );
  const change = (t: string) => {
    text = t;
    docListener?.({ document: doc, contentChanges: [{ text: t }] });
  };
  return { panel, change };
}

beforeEach(() => jest.clearAllMocks());

describe("CLI diagram file editor", () => {
  it("registers the generic view type and legacy aliases", () => {
    const register = jest.fn((..._args: unknown[]) => ({
      dispose: jest.fn(),
    }));
    (
      vscode.window as unknown as { registerCustomEditorProvider: jest.Mock }
    ).registerCustomEditorProvider = register;
    registerDiagramCliFileEditor(ctx);
    const viewTypes = register.mock.calls.map((call) => call[0]);
    expect(viewTypes).toEqual(
      expect.arrayContaining([
        DIAGRAM_VIEW_TYPE,
        CLI_DIAGRAM_VIEW_TYPE,
        ...LEGACY_DIAGRAM_VIEW_TYPES,
      ]),
    );
    expect(DIAGRAM_VIEW_TYPE).toBe("flow.diagram");
    expect(CLI_DIAGRAM_VIEW_TYPE).toBe("flow.cliDiagram");
  });

  it("renders the panel bundle with the resolved format and document text", async () => {
    const { panel } = await open("digraph { a -> b }", "/ws/arch.gv");
    expect(panel.webview.html).toContain("cli-diagram-panel.js");
    expect(panel.webview.html).toContain('"formatId":"dot"');
    expect(panel.webview.html).toContain('"fileName":"arch.gv"');
    expect(panel.webview.html).toContain("digraph { a -> b }");
  });

  it("opens a .mmd document as Mermaid with the bundled runtime (spec 253)", async () => {
    const { panel } = await open(
      "flowchart TD\n  A[Website Redesign] --> B[Launch]",
      "/ws/website-redesign.mmd",
    );
    expect(panel.webview.html).toContain("cli-diagram-panel.js");
    expect(panel.webview.html).toContain("mermaid.min.js");
    expect(panel.webview.html).toContain('"formatId":"mermaid"');
    expect(panel.webview.html).toContain('"label":"Mermaid"');
    expect(panel.webview.html).toContain('"fileName":"website-redesign.mmd"');
  });

  it("does not load the Mermaid runtime for a .d2 document", async () => {
    const { panel } = await open();
    expect(panel.webview.html).not.toContain("mermaid.min.js");
  });

  it("forwards recheck on a render request", async () => {
    renderDiagramWithCli.mockResolvedValue({
      ok: true,
      formatId: "d2",
      outputFormat: "svg",
      output: Buffer.from("<svg/>"),
    });
    const { panel } = await open();
    panel.simulateMessage({
      type: MessageType.CLI_DIAGRAM_RENDER,
      requestId: "r1",
      formatId: "d2",
      source: "a -> b",
      recheck: true,
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(invalidateDiagramCliAvailability).toHaveBeenCalledWith("d2");
    expect(panel.webview.postMessage).toHaveBeenCalledWith({
      type: MessageType.CLI_DIAGRAM_RENDERED,
      requestId: "r1",
      result: { ok: true, svg: "<svg/>" },
    });
  });

  it("applies a source edit as a WorkspaceEdit and skips its own echo", async () => {
    const { panel, change } = await open();
    panel.simulateMessage({
      type: MessageType.CLI_DIAGRAM_DOCUMENT_CHANGED,
      text: "c -> d",
    });
    await Promise.resolve();
    expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(1);
    const edit = (vscode.workspace.applyEdit as jest.Mock).mock.calls[0][0];
    expect(JSON.stringify(edit)).toContain("c -> d");

    change("c -> d");
    expect(panel.webview.postMessage).not.toHaveBeenCalled();
    change("external");
    expect(panel.webview.postMessage).toHaveBeenCalledWith({
      type: MessageType.CLI_DIAGRAM_DOCUMENT_UPDATE,
      text: "external",
    });
  });
});
