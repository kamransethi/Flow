/**
 * Tests for uiHandlers.ts — covers registerUiHandlers and the remaining
 * UI/export handlers.
 */

import * as vscode from "vscode";
import {
  registerUiHandlers,
  handleUpdateSetting,
  handleOpenCommandPalette,
  handleOpenGraphView,
  handleOpenFeatureTour,
  handleExportTableCsv,
  handleExportDocument,
} from "../../../editor/handlers/uiHandlers";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

const exportDocumentFromPayload = jest.fn();
jest.mock("../../../features/documentExport", () => ({
  exportDocumentFromPayload: (...args: unknown[]) =>
    exportDocumentFromPayload(...args),
}));

beforeEach(() => {
  jest.clearAllMocks();
  (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
    get: jest.fn(),
    update: jest.fn().mockResolvedValue(undefined),
  });
});

describe("registerUiHandlers", () => {
  it("registers the remaining UI and export handlers", () => {
    const router = makeRouter();
    registerUiHandlers(router as never);
    for (const type of [
      MessageType.OPEN_ATTACHMENTS_FOLDER,
      MessageType.EXPORT_DOCUMENT,
      MessageType.EXPORT_TABLE_CSV,
      MessageType.UPDATE_SETTING,
      MessageType.OPEN_COMMAND_PALETTE,
      MessageType.OPEN_GRAPH_VIEW,
      MessageType.OPEN_FEATURE_TOUR,
    ]) {
      expect(router.handlers.has(type)).toBe(true);
    }
  });
});

describe("handleUpdateSetting", () => {
  it("calls workspace.getConfiguration.update with the key and value", async () => {
    const updateMock = jest.fn().mockResolvedValue(undefined);
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn(),
      update: updateMock,
    });
    await handleUpdateSetting(
      { type: MessageType.UPDATE_SETTING, key: "theme", value: "dark" },
      buildTestContext(),
    );
    expect(updateMock).toHaveBeenCalledWith(
      "theme",
      "dark",
      vscode.ConfigurationTarget.Global,
    );
  });

  it("strips a flow. prefix from the key before writing", async () => {
    const updateMock = jest.fn().mockResolvedValue(undefined);
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
      get: jest.fn(),
      update: updateMock,
    });
    await handleUpdateSetting(
      {
        type: MessageType.UPDATE_SETTING,
        key: "flow.editorZoomLevel",
        value: 1.2,
      },
      buildTestContext(),
    );
    expect(updateMock).toHaveBeenCalledWith(
      "editorZoomLevel",
      1.2,
      vscode.ConfigurationTarget.Global,
    );
  });
});

describe("handleOpenCommandPalette", () => {
  it("opens the VS Code command palette", async () => {
    await handleOpenCommandPalette(
      { type: MessageType.OPEN_COMMAND_PALETTE },
      buildTestContext(),
    );
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "workbench.action.showCommands",
    );
  });
});

describe("handleOpenGraphView", () => {
  it("runs the knowledge graph command", async () => {
    await handleOpenGraphView(
      { type: MessageType.OPEN_GRAPH_VIEW },
      buildTestContext(),
    );
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "flow.knowledgeGraph.openGraph",
    );
  });
});

describe("handleOpenFeatureTour", () => {
  it("runs the feature tour command", async () => {
    await handleOpenFeatureTour(
      { type: MessageType.OPEN_FEATURE_TOUR },
      buildTestContext(),
    );
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "flow.openFeatureTour",
    );
  });
});

describe("handleExportTableCsv", () => {
  it("reports when no table data is available", async () => {
    const showError = jest.spyOn(vscode.window, "showErrorMessage");
    await handleExportTableCsv(
      { type: MessageType.EXPORT_TABLE_CSV, csv: "" },
      buildTestContext(),
    );
    expect(showError).toHaveBeenCalledWith(
      "No table data available to export as CSV.",
    );
  });

  it("writes the CSV to the chosen file", async () => {
    const showSaveDialog = jest
      .spyOn(vscode.window, "showSaveDialog")
      .mockResolvedValue({ fsPath: "/tmp/table.csv" } as never);
    const writeFile = jest.fn().mockResolvedValue(undefined);
    (vscode.workspace.fs as unknown as { writeFile: jest.Mock }).writeFile =
      writeFile;
    await handleExportTableCsv(
      { type: MessageType.EXPORT_TABLE_CSV, csv: "a,b\n1,2" },
      buildTestContext(),
    );
    expect(showSaveDialog).toHaveBeenCalled();
    expect(writeFile).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: "/tmp/table.csv" }),
      expect.any(Buffer),
    );
    showSaveDialog.mockRestore();
  });
});

describe("handleExportDocument", () => {
  it("delegates PDF/DOCX payloads to document export", async () => {
    exportDocumentFromPayload.mockResolvedValue(undefined);
    const ctx = buildTestContext();
    await handleExportDocument(
      {
        type: MessageType.EXPORT_DOCUMENT,
        format: "pdf",
        doc: { type: "doc" },
        assets: [],
        localImages: [],
        title: "T",
        frontmatter: {},
        sourceFilePath: "/ws/doc.md",
      },
      ctx,
    );
    expect(exportDocumentFromPayload).toHaveBeenCalledWith(
      expect.objectContaining({ format: "pdf", title: "T" }),
      ctx.document,
    );
  });
});
