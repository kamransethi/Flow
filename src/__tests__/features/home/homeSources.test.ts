import * as vscode from "vscode";
import { getExtensionConfig } from "../../../config/extensionConfig";
import { readGitShareInfo } from "../../../features/gitSync/gitShareService";
import { readHomeBadge } from "../../../features/home/homeSources";
import { getFlowStatus } from "../../../services/flowStatusState";

jest.mock("../../../config/extensionConfig", () => ({
  getExtensionConfig: jest.fn(),
}));
jest.mock("../../../features/gitSync/gitShareService", () => ({
  readGitShareInfo: jest.fn(),
}));
jest.mock("../../../services/flowStatusState", () => ({
  getFlowStatus: jest.fn(),
}));

const mockGetExtensionConfig = getExtensionConfig as jest.Mock;
const mockReadGitShareInfo = readGitShareInfo as jest.Mock;
const mockGetFlowStatus = getFlowStatus as jest.Mock;

describe("readHomeBadge Share feature flag", () => {
  beforeEach(() => {
    mockGetFlowStatus.mockReturnValue({ graph: { phase: "ready" } });
    (
      vscode.workspace as unknown as { workspaceFolders: unknown[] }
    ).workspaceFolders = [{ uri: vscode.Uri.file("/ws") }];
    mockReadGitShareInfo.mockResolvedValue({
      state: "ok",
      conflict: true,
      offline: false,
    });
  });

  afterEach(() => {
    (
      vscode.workspace as unknown as { workspaceFolders: undefined }
    ).workspaceFolders = undefined;
    jest.clearAllMocks();
  });

  it("does not read or badge share state when disabled", async () => {
    mockGetExtensionConfig.mockReturnValue({ homeShareEnabled: false });

    await expect(readHomeBadge()).resolves.toEqual({ count: 0 });
    expect(mockReadGitShareInfo).not.toHaveBeenCalled();
  });

  it("retains share attention badges when explicitly enabled", async () => {
    mockGetExtensionConfig.mockReturnValue({ homeShareEnabled: true });

    await expect(readHomeBadge()).resolves.toEqual({
      count: 1,
      tooltip: "Sharing needs your decision",
    });
    expect(mockReadGitShareInfo).toHaveBeenCalledWith("/ws");
  });
});
