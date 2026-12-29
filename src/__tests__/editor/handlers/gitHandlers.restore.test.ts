import * as vscode from "vscode";
import { registerGitHandlers } from "../../../editor/handlers/gitHandlers";
import { MessageType } from "../../../shared/messageTypes";
import { RESTORE_UNDO_COPY } from "../../../shared/restoreCopy";
import {
  restoreFileVersion,
  undoLastRestore,
} from "../../../features/gitSync/gitRestoreService";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

jest.mock("../../../features/gitSync/gitRestoreService", () => ({
  restoreFileVersion: jest.fn(),
  undoLastRestore: jest.fn(),
}));

const restoreMock = restoreFileVersion as jest.Mock;
const undoMock = undoLastRestore as jest.Mock;

function context() {
  return buildTestContext({
    document: {
      uri: vscode.Uri.file("/workspace/Website Redesign.md"),
      getText: jest.fn(() => "# Website Redesign"),
      languageId: "markdown",
      fileName: "/workspace/Website Redesign.md",
      lineCount: 1,
      lineAt: jest.fn(),
      positionAt: jest.fn(),
    } as never,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("RESTORE_FILE_VERSION handler", () => {
  it("registers the restore handler", () => {
    const router = makeRouter();
    registerGitHandlers(router as never);
    expect(router.handlers.has(MessageType.RESTORE_FILE_VERSION)).toBe(true);
  });

  it("restores the version and offers Undo from the toast", async () => {
    restoreMock.mockResolvedValue({
      restored: true,
      filePath: "/workspace/Website Redesign.md",
      message: RESTORE_UNDO_COPY.restoredNotice,
      canUndo: true,
    });
    undoMock.mockResolvedValue({
      restored: true,
      filePath: "/workspace/Website Redesign.md",
      message: RESTORE_UNDO_COPY.undoneNotice,
      canUndo: false,
    });
    const info = jest
      .spyOn(vscode.window, "showInformationMessage")
      .mockResolvedValue(RESTORE_UNDO_COPY.undoLabel as never);
    const router = makeRouter();
    registerGitHandlers(router as never);

    await router.dispatch(
      MessageType.RESTORE_FILE_VERSION,
      { type: MessageType.RESTORE_FILE_VERSION, commitHash: "abc1234" },
      context(),
    );

    expect(restoreMock).toHaveBeenCalledWith(
      "/workspace/Website Redesign.md",
      "abc1234",
    );
    expect(info).toHaveBeenCalledWith(
      RESTORE_UNDO_COPY.restoredNotice,
      RESTORE_UNDO_COPY.undoLabel,
    );
    expect(undoMock).toHaveBeenCalledWith("/workspace");
    jest.restoreAllMocks();
  });

  it("warns plainly when the version cannot be restored", async () => {
    restoreMock.mockResolvedValue({
      restored: false,
      message: RESTORE_UNDO_COPY.emptyVersion,
      canUndo: false,
    });
    const warn = jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValue(undefined as never);
    const router = makeRouter();
    registerGitHandlers(router as never);

    await router.dispatch(
      MessageType.RESTORE_FILE_VERSION,
      { type: MessageType.RESTORE_FILE_VERSION, commitHash: "0000000" },
      context(),
    );

    expect(restoreMock).toHaveBeenCalledWith(
      "/workspace/Website Redesign.md",
      "0000000",
    );
    expect(warn).toHaveBeenCalledWith(RESTORE_UNDO_COPY.emptyVersion);
    expect(undoMock).not.toHaveBeenCalled();
    jest.restoreAllMocks();
  });

  it("rejects an option-like commit hash before calling the restore service", async () => {
    const warn = jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValue(undefined as never);
    const router = makeRouter();
    registerGitHandlers(router as never);

    await router.dispatch(
      MessageType.RESTORE_FILE_VERSION,
      {
        type: MessageType.RESTORE_FILE_VERSION,
        commitHash: "--output=/tmp/escape",
      },
      context(),
    );

    expect(restoreMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(RESTORE_UNDO_COPY.emptyVersion);
    jest.restoreAllMocks();
  });
});
