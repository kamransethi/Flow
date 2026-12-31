import * as vscode from "vscode";

const mockConfig = {
  homeShareEnabled: false,
  skillsMarketplaceEnabled: false,
  agentMarkdownSkillFolders: "",
  indexerEnabled: false,
  indexerSemanticEnabled: false,
};

jest.mock("../../../config/extensionConfig", () => ({
  getExtensionConfig: () => mockConfig,
}));
jest.mock("../../../features/gitSync/gitShareService", () => ({
  readGitShareInfo: jest.fn(),
}));
jest.mock("../../../features/agentMarkdown/skillStatusBar", () => ({
  computeSkillSummary: () => "n/a",
  getActiveDocumentUri: () => undefined,
  getSkillStates: jest.fn(),
  parseSkillFolders: () => [],
}));
jest.mock("../../../features/flow/flowCallbacks", () => ({
  getProgressState: () => ({ phase: "ready" }),
}));
jest.mock("../../../features/flow/flowWikilinkQueries", () => ({
  getScopedProjectionContexts: () => [],
}));
jest.mock("../../../features/flow/linkGuardian/linkHealthView", () => ({
  getLinkHealthRegistration: () => undefined,
}));
jest.mock("../../../features/flow/linkGuardian/linkIgnore", () => ({
  isLinkIgnored: () => false,
}));
jest.mock("../../../features/plugins/index", () => ({
  getBundledPluginsDir: () => "/ext/plugins",
  getExternalPluginsDir: () => "/tmp/flow-no-plugins",
  isInstallingPlugins: () => false,
}));
jest.mock("../../../features/plugins/registry", () => ({
  discoverPlugins: () => ({ plugins: [] }),
}));
jest.mock("../../../features/home/integrationsView", () => ({
  readIntegrations: async () => ({ git: undefined }),
}));
jest.mock("../../../services/flowStatusState", () => ({
  getFlowStatus: () => ({
    graph: { phase: "ready" },
    writing: {
      note: undefined,
      spellCheckEnabled: true,
      spellCheckLanguage: "en-US",
      userDictionaryCount: 0,
      markdownValidationEnabled: true,
      markdownProblems: 0,
      skill: "not-applicable",
      skillName: "",
      skillLabel: "",
    },
    updates: { checker: { state: "idle" }, logSeverity: "none" },
  }),
}));

import { readGitShareInfo } from "../../../features/gitSync/gitShareService";
import { readHomeSources } from "../../../features/home/homeSources";

const mockReadGitShareInfo = readGitShareInfo as jest.Mock;
const workspace = vscode.workspace as unknown as {
  workspaceFolders?: Array<{
    uri: { fsPath: string };
    name: string;
    index: number;
  }>;
};

function contextAndState() {
  return {
    context: { extensionPath: "/ext" } as vscode.ExtensionContext,
    state: {
      recent: () => [],
      getStarted: () => ({ dismissed: true, walkthroughOpened: true }),
    } as never,
    git: async () => undefined,
  };
}

beforeEach(() => {
  workspace.workspaceFolders = [
    { uri: vscode.Uri.file("/ws"), name: "vault", index: 0 },
  ];
  mockConfig.homeShareEnabled = false;
  mockConfig.skillsMarketplaceEnabled = false;
  mockReadGitShareInfo.mockResolvedValue({
    state: "ok",
    repoRoot: "/ws",
    files: [],
    ahead: 0,
    behind: 0,
    conflict: false,
    offline: false,
    arrivals: [],
    lastCommit: null,
  });
});

afterEach(() => {
  workspace.workspaceFolders = undefined;
  jest.clearAllMocks();
});

describe("readHomeSources feature flags", () => {
  it("skips Share reads and reports both flags off by default", async () => {
    const sources = await readHomeSources(contextAndState());

    expect(sources.share).toBeNull();
    expect(sources.shareEnabled).toBe(false);
    expect(sources.skillsMarketplaceEnabled).toBe(false);
    expect(mockReadGitShareInfo).not.toHaveBeenCalled();
  });

  it("reads Share state and reports the flags when enabled", async () => {
    mockConfig.homeShareEnabled = true;
    mockConfig.skillsMarketplaceEnabled = true;

    const sources = await readHomeSources(contextAndState());

    expect(sources.shareEnabled).toBe(true);
    expect(sources.skillsMarketplaceEnabled).toBe(true);
    expect(sources.share).toMatchObject({ workspaceLabel: "vault" });
    expect(mockReadGitShareInfo).toHaveBeenCalledWith("/ws");
  });
});
