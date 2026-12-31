import * as vscode from "vscode";
import { registerSkillsHomeCommands } from "../../features/skillsHomeCommands";
import { OPEN_SKILLS_LIBRARY_COMMAND } from "../../features/skillsLibraryPanel";
import { SKILLS_COMMANDS } from "../../shared/skillCommands";

const mockConfig = { skillsMarketplaceEnabled: true };
jest.mock("../../config/extensionConfig", () => ({
  SECTION: "flow",
  getExtensionConfig: () => mockConfig,
}));

const refreshCatalog = jest.fn(async () => undefined);
const notifyChanged = jest.fn();
jest.mock("../../services/skillLibraryRuntime", () => ({
  getSkillCatalog: () => ({
    refresh: refreshCatalog,
    findSkill: () => undefined,
  }),
  installerEnv: () => ({
    homeDir: "/nowhere",
    workspaceFolders: [],
    skillFoldersSetting: "",
  }),
  listInstalledWithUpdates: () => [],
  notifySkillCatalogChanged: () => notifyChanged(),
  removeCustomSkillSource: (id: string) => removeCustom(id),
}));
const removeCustom = jest.fn(async (_id: string) => true);
const confirmModal = jest.fn(async (_m: string, _l: string) => true);

const flashSuccess = jest.fn();
jest.mock("../../features/notifications", () => ({
  flashSuccess: (text: string) => flashSuccess(text),
  showError: jest.fn(),
  confirmModal: (m: string, l: string) => confirmModal(m, l),
}));

const terminal = { show: jest.fn(), sendText: jest.fn() };
const createTerminal = jest.fn(() => terminal);

type Handler = (...args: unknown[]) => unknown;
const handlers = new Map<string, Handler>();

beforeEach(() => {
  jest.clearAllMocks();
  mockConfig.skillsMarketplaceEnabled = true;
  handlers.clear();
  Object.assign(vscode.window, { createTerminal });
  (vscode.commands.registerCommand as jest.Mock).mockImplementation(
    (id: string, fn: Handler) => {
      handlers.set(id, fn);
      return { dispose: jest.fn() };
    },
  );
  registerSkillsHomeCommands({
    subscriptions: [],
  } as unknown as vscode.ExtensionContext);
});

const run = (id: string, ...args: unknown[]) => handlers.get(id)?.(...args);

describe("registerSkillsHomeCommands", () => {
  it("registers every Skills tab command", () => {
    for (const id of Object.values(SKILLS_COMMANDS))
      expect(handlers.has(id)).toBe(true);
  });

  it("keeps every command inert while the marketplace flag is off, then runs when it turns on", async () => {
    mockConfig.skillsMarketplaceEnabled = false;
    const id = "custom:github.com/acme/skills/skills";
    for (const cmd of Object.values(SKILLS_COMMANDS)) await run(cmd, id);
    await run(SKILLS_COMMANDS.signIn, "ghe.example.com");
    await run(SKILLS_COMMANDS.requestAccess, "https://github.com/o/r");
    await run(SKILLS_COMMANDS.addSource);
    await run(SKILLS_COMMANDS.openInstalled, "global");
    expect(refreshCatalog).not.toHaveBeenCalled();
    expect(notifyChanged).not.toHaveBeenCalled();
    expect(createTerminal).not.toHaveBeenCalled();
    expect(vscode.env.openExternal).not.toHaveBeenCalled();
    expect(vscode.commands.executeCommand).not.toHaveBeenCalled();
    expect(confirmModal).not.toHaveBeenCalled();

    mockConfig.skillsMarketplaceEnabled = true;
    await run(SKILLS_COMMANDS.addSource);
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      OPEN_SKILLS_LIBRARY_COMMAND,
      { addSource: true },
    );
  });

  it("signs in with gh in a terminal, for a safe host only", () => {
    run(SKILLS_COMMANDS.signIn, "ghe.example.com");
    expect(terminal.sendText).toHaveBeenCalledWith(
      "gh auth login --hostname ghe.example.com",
    );
    createTerminal.mockClear();
    run(SKILLS_COMMANDS.signIn, "x; rm -rf ~");
    run(SKILLS_COMMANDS.signIn, 7);
    expect(createTerminal).not.toHaveBeenCalled();
  });

  it("opens the repo page for Request access, https only", () => {
    run(SKILLS_COMMANDS.requestAccess, "https://github.com/o/r");
    run(SKILLS_COMMANDS.requestAccess, "javascript:alert(1)");
    expect(vscode.env.openExternal).toHaveBeenCalledTimes(1);
  });

  it("opens the library for Add source and the installed view", () => {
    run(SKILLS_COMMANDS.addSource);
    run(SKILLS_COMMANDS.openInstalled, "global");
    expect(vscode.commands.executeCommand).toHaveBeenCalledTimes(2);
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      OPEN_SKILLS_LIBRARY_COMMAND,
    );
  });

  it("refreshes the catalog, then tells Home", async () => {
    await run(SKILLS_COMMANDS.refresh);
    expect(refreshCatalog).toHaveBeenCalled();
    expect(notifyChanged).toHaveBeenCalled();
  });

  it("says so when Update all has nothing to update", async () => {
    await run(SKILLS_COMMANDS.updateAll);
    expect(flashSuccess).toHaveBeenCalledWith(
      "All installed skills are up to date.",
    );
  });

  describe("Remove source", () => {
    const id = "custom:github.com/acme/skills/skills";

    it("confirms with Remove, removes the entry, then tells Home", async () => {
      await run(SKILLS_COMMANDS.removeSource, id);
      expect(confirmModal).toHaveBeenCalledWith(
        expect.stringContaining("acme/skills"),
        "Remove",
      );
      expect(removeCustom).toHaveBeenCalledWith(id);
      expect(notifyChanged).toHaveBeenCalled();
    });

    it("does nothing when the user cancels", async () => {
      confirmModal.mockResolvedValueOnce(false);
      await run(SKILLS_COMMANDS.removeSource, id);
      expect(removeCustom).not.toHaveBeenCalled();
    });

    it("ignores built-in and non-string ids", async () => {
      await run(SKILLS_COMMANDS.removeSource, "best-skills");
      await run(SKILLS_COMMANDS.removeSource, "mine");
      await run(SKILLS_COMMANDS.removeSource, 5);
      expect(confirmModal).not.toHaveBeenCalled();
      expect(removeCustom).not.toHaveBeenCalled();
    });
  });
});
