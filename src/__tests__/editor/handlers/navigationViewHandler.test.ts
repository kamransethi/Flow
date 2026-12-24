import * as vscode from "vscode";
import { plugin } from "../../../editor/handlers/navigationViewHandler";
import { MessageType } from "../../../shared/messageTypes";
import type { HostPluginContext } from "../../../editor/hostPlugin";
import type { MessageRouter } from "../../../editor/messageRouter";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";
import { openSettingsPanel } from "../../../editor/SettingsPanel";
import {
  getGraphCallbacks,
  getIndexerCallbacks,
} from "../../../features/flow/index";

jest.mock("../../../editor/SettingsPanel", () => ({
  openSettingsPanel: jest.fn(),
}));
jest.mock("../../../features/flow/index", () => ({
  getIndexerCallbacks: jest.fn(),
  getGraphCallbacks: jest.fn(),
}));

const extensionContext = {
  subscriptions: [],
} as unknown as vscode.ExtensionContext;

function register() {
  const router = makeRouter();
  const ctx = { extensionContext } as unknown as HostPluginContext;
  plugin.register(router as unknown as MessageRouter, ctx);
  return router;
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("navigationViewHandler", () => {
  it("OPEN_SOURCE_VIEW opens the document beside in the default editor", async () => {
    const ctx = buildTestContext();

    await register().dispatch(MessageType.OPEN_SOURCE_VIEW, {}, ctx);

    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "vscode.openWith",
      ctx.document.uri,
      "default",
      vscode.ViewColumn.Beside,
    );
  });

  it("OPEN_IN_TEXT_EDITOR replaces the tab in the active column", async () => {
    const ctx = buildTestContext();

    await register().dispatch(MessageType.OPEN_IN_TEXT_EDITOR, {}, ctx);

    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "vscode.openWith",
      ctx.document.uri,
      "default",
      vscode.ViewColumn.Active,
    );
  });

  it("OPEN_EXTENSION_SETTINGS opens the panel with no callbacks when none exist", async () => {
    (getIndexerCallbacks as jest.Mock).mockReturnValue(undefined);
    (getGraphCallbacks as jest.Mock).mockReturnValue(undefined);

    await register().dispatch(
      MessageType.OPEN_EXTENSION_SETTINGS,
      {},
      buildTestContext(),
    );

    expect(openSettingsPanel).toHaveBeenCalledWith(extensionContext, {});
  });

  it("OPEN_EXTENSION_SETTINGS passes indexer and graph callbacks through", async () => {
    const indexer = { reindex: jest.fn() };
    const graph = { refresh: jest.fn() };
    (getIndexerCallbacks as jest.Mock).mockReturnValue(indexer);
    (getGraphCallbacks as jest.Mock).mockReturnValue(graph);

    await register().dispatch(
      MessageType.OPEN_EXTENSION_SETTINGS,
      {},
      buildTestContext(),
    );

    expect(openSettingsPanel).toHaveBeenCalledWith(extensionContext, {
      indexer,
      graph,
    });
  });

  it("OPEN_EXTENSION_SETTINGS forwards a valid page and anchor and drops invalid ones", async () => {
    (getIndexerCallbacks as jest.Mock).mockReturnValue(undefined);
    (getGraphCallbacks as jest.Mock).mockReturnValue(undefined);

    await register().dispatch(
      MessageType.OPEN_EXTENSION_SETTINGS,
      { page: "export", anchor: "flow.chromePath" },
      buildTestContext(),
    );
    expect(openSettingsPanel).toHaveBeenLastCalledWith(extensionContext, {
      page: "export",
      anchor: "chromePath",
    });

    await register().dispatch(
      MessageType.OPEN_EXTENSION_SETTINGS,
      { page: "bogus", anchor: 7 },
      buildTestContext(),
    );
    expect(openSettingsPanel).toHaveBeenLastCalledWith(extensionContext, {});
  });
});
