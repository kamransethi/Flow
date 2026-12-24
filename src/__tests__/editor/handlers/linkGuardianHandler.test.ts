import * as vscode from "vscode";
import { plugin } from "../../../editor/handlers/linkGuardianHandler";
import { MessageType } from "../../../shared/messageTypes";
import type {
  HandlerContext,
  MessageRouter,
} from "../../../editor/messageRouter";
import type { HostPluginContext } from "../../../editor/hostPlugin";
import { openFileAtLocation } from "../../../core/openFileAtLocation";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

jest.mock("../../../core/openFileAtLocation", () => ({
  openFileAtLocation: jest.fn(async () => undefined),
}));

const WORKSPACE_FSPATH = "/workspace";

function register() {
  const router = makeRouter();
  plugin.register(
    router as unknown as MessageRouter,
    {} as unknown as HostPluginContext,
  );
  return router;
}

function stubWorkspaceFolder(found: boolean): void {
  (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(
    found ? { uri: vscode.Uri.file(WORKSPACE_FSPATH) } : undefined,
  );
}

describe("linkGuardianHandler", () => {
  let ctx: HandlerContext;

  beforeEach(() => {
    jest.clearAllMocks();
    ctx = buildTestContext();
  });

  it("registers both inbound message types", () => {
    const router = register();

    expect([...router.handlers.keys()].sort()).toEqual(
      [
        MessageType.JUMP_TO_FILE_LOCATION,
        MessageType.OPEN_FILES_IN_TABS,
      ].sort(),
    );
  });

  describe("OPEN_FILES_IN_TABS", () => {
    it("opens each path as a persistent (non-preview) tab, in order", async () => {
      stubWorkspaceFolder(true);

      await register().dispatch(
        MessageType.OPEN_FILES_IN_TABS,
        { type: MessageType.OPEN_FILES_IN_TABS, paths: ["a.md", "docs/b.md"] },
        ctx,
      );

      const calls = (vscode.window.showTextDocument as jest.Mock).mock.calls;
      expect(calls).toHaveLength(2);
      expect(calls[0][0].fsPath).toBe(`${WORKSPACE_FSPATH}/a.md`);
      expect(calls[1][0].fsPath).toBe(`${WORKSPACE_FSPATH}/docs/b.md`);
      expect(calls[0][1]).toEqual({ preview: false });
      expect(calls[1][1]).toEqual({ preview: false });
    });

    it("opens nothing for an empty path list", async () => {
      stubWorkspaceFolder(true);

      await register().dispatch(
        MessageType.OPEN_FILES_IN_TABS,
        { type: MessageType.OPEN_FILES_IN_TABS, paths: [] },
        ctx,
      );

      expect(vscode.window.showTextDocument).not.toHaveBeenCalled();
    });

    it("opens nothing when the document has no workspace folder", async () => {
      stubWorkspaceFolder(false);

      await register().dispatch(
        MessageType.OPEN_FILES_IN_TABS,
        { type: MessageType.OPEN_FILES_IN_TABS, paths: ["a.md"] },
        ctx,
      );

      expect(vscode.window.showTextDocument).not.toHaveBeenCalled();
    });

    it("looks up the workspace folder from the handler context document", async () => {
      stubWorkspaceFolder(true);

      await register().dispatch(
        MessageType.OPEN_FILES_IN_TABS,
        { type: MessageType.OPEN_FILES_IN_TABS, paths: ["a.md"] },
        ctx,
      );

      expect(vscode.workspace.getWorkspaceFolder).toHaveBeenCalledWith(
        ctx.document.uri,
      );
    });
  });

  describe("JUMP_TO_FILE_LOCATION", () => {
    it("opens the file at the requested line in the workspace folder", async () => {
      stubWorkspaceFolder(true);

      await register().dispatch(
        MessageType.JUMP_TO_FILE_LOCATION,
        {
          type: MessageType.JUMP_TO_FILE_LOCATION,
          path: "docs/b.md",
          lineNumber: 12,
        },
        ctx,
      );

      expect(openFileAtLocation).toHaveBeenCalledWith(
        WORKSPACE_FSPATH,
        "docs/b.md",
        12,
      );
    });

    it("does nothing when the document has no workspace folder", async () => {
      stubWorkspaceFolder(false);

      await register().dispatch(
        MessageType.JUMP_TO_FILE_LOCATION,
        {
          type: MessageType.JUMP_TO_FILE_LOCATION,
          path: "docs/b.md",
          lineNumber: 1,
        },
        ctx,
      );

      expect(openFileAtLocation).not.toHaveBeenCalled();
    });
  });
});
