/** @jest-environment node */
/**
 * Spec 120 User Story 1 / spec 125: agent skill + Markdown problem state
 * published to the Writing status item and view, and the "Add Markdown
 * skill" command.
 * Uses the real bundled catalog (`skills/`, spec 159); rendering and
 * classification are covered in src/__tests__/services/bundledSkills.test.ts.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import {
  ADD_PRESENTATION_SKILL_COMMAND,
  ADD_SKILL_COMMAND,
  computeSkillSummary,
  describeSkillStates,
  countMarkdownProblems,
  getActiveDocumentUri,
  isSafeRelativeFolder,
  MarkdownSkillStatusBar,
  parseSkillFolders,
  skillDisplayPath,
} from "../../../features/agentMarkdown/skillStatusBar";
import { logError, logInfo, logWarn } from "../../../core/logger";
import {
  getSuccessFlash,
  resetSuccessFlashForTests,
} from "../../../core/successFlash";
import {
  getFlowStatus,
  resetFlowStatusForTests,
} from "../../../services/flowStatusState";
import { REPO_SKILLS_DIR, renderRepoSkill } from "../../helpers/repoSkills";

/** What a write by version 1.0.0 produces, and an older generated copy. */
const MD_CURRENT = renderRepoSkill("flow-markdown", "1.0.0");
const MD_OUTDATED = MD_CURRENT.replace(
  /content-hash: [0-9a-f]+/,
  "content-hash: 000000000000",
);
const DECK_CURRENT = renderRepoSkill("flow-presentation", "1.0.0");
const DECK_OUTDATED = DECK_CURRENT.replace(
  /content-hash: [0-9a-f]+/,
  "content-hash: 000000000000",
);

function newBar(skillsDir = REPO_SKILLS_DIR): MarkdownSkillStatusBar {
  return new MarkdownSkillStatusBar("1.0.0", skillsDir);
}

jest.mock("../../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));

const WS_ROOT = "/repo";
const ws = vscode.workspace as unknown as {
  getConfiguration: jest.Mock;
  getWorkspaceFolder: jest.Mock;
  workspaceFolders: unknown;
  createFileSystemWatcher: jest.Mock;
  fs: { readFile: jest.Mock; writeFile: jest.Mock; createDirectory: jest.Mock };
};
const win = vscode.window as unknown as {
  createStatusBarItem: jest.Mock;
  setStatusBarMessage: jest.Mock;
  activeTextEditor: unknown;
  tabGroups: { activeTabGroup: { activeTab: unknown } };
};

/** In-memory files keyed by fsPath. */
let files: Map<string, string>;
let skillFolders: string;
let diagnostics: vscode.Diagnostic[];
const languages = vscode.languages as unknown as {
  getDiagnostics: jest.Mock;
  onDidChangeDiagnostics: jest.Mock;
};
languages.getDiagnostics = jest.fn();
languages.onDidChangeDiagnostics = jest.fn(() => ({ dispose: jest.fn() }));
let registeredCommands: Map<string, (...args: unknown[]) => unknown>;

const workspaceFolder = {
  uri: vscode.Uri.file(WS_ROOT),
  name: "repo",
  index: 0,
};

function setActiveTab(path: string | undefined, custom = true): void {
  if (path === undefined) {
    win.tabGroups.activeTabGroup.activeTab = undefined;
    return;
  }
  const u = vscode.Uri.file(path);
  win.tabGroups.activeTabGroup.activeTab = {
    input: custom
      ? new vscode.TabInputCustom(u, "flow.editor")
      : new vscode.TabInputText(u),
  };
}

function skillPath(folder: string): string {
  return `${WS_ROOT}/${folder}/flow-markdown/SKILL.md`;
}

beforeEach(() => {
  jest.clearAllMocks();
  files = new Map();
  skillFolders = ".opencode/skills";
  registeredCommands = new Map();
  resetFlowStatusForTests();
  resetSuccessFlashForTests();
  diagnostics = [];
  languages.getDiagnostics.mockImplementation(() => diagnostics);
  languages.onDidChangeDiagnostics.mockImplementation(() => ({
    dispose: jest.fn(),
  }));
  win.activeTextEditor = undefined;
  setActiveTab(`${WS_ROOT}/docs/readme.md`);
  ws.workspaceFolders = [workspaceFolder];
  ws.getWorkspaceFolder.mockImplementation((u: vscode.Uri) =>
    u.path.startsWith(`${WS_ROOT}/`) ? workspaceFolder : undefined,
  );
  ws.getConfiguration.mockImplementation(() => ({
    get: (key: string, def?: unknown) =>
      key === "agentMarkdown.skillFolders" ? skillFolders : def,
    update: jest.fn(),
  }));
  ws.fs.readFile.mockImplementation(async (u: vscode.Uri) => {
    const content = files.get(u.fsPath);
    if (content === undefined) throw new Error("ENOENT");
    return Buffer.from(content);
  });
  ws.fs.writeFile.mockImplementation(
    async (u: vscode.Uri, data: Uint8Array) => {
      files.set(u.fsPath, Buffer.from(data).toString("utf8"));
    },
  );
  ws.fs.createDirectory.mockResolvedValue(undefined);
  (vscode.commands.registerCommand as jest.Mock).mockImplementation(
    (id: string, cb: (...args: unknown[]) => unknown) => {
      registeredCommands.set(id, cb);
      return { dispose: jest.fn() };
    },
  );
});

describe("pure helpers", () => {
  it("parseSkillFolders trims and drops empties", () => {
    expect(parseSkillFolders(" .opencode/skills , ,.github/skills,")).toEqual([
      ".opencode/skills",
      ".github/skills",
    ]);
    expect(parseSkillFolders("")).toEqual([]);
  });

  it("isSafeRelativeFolder rejects absolute paths and .. segments", () => {
    expect(isSafeRelativeFolder(".opencode/skills")).toBe(true);
    expect(isSafeRelativeFolder("./skills")).toBe(true);
    expect(isSafeRelativeFolder("a..b/skills")).toBe(true);
    expect(isSafeRelativeFolder("/etc/skills")).toBe(false);
    expect(isSafeRelativeFolder("C:\\skills")).toBe(false);
    expect(isSafeRelativeFolder("\\\\server\\share")).toBe(false);
    expect(isSafeRelativeFolder("../outside")).toBe(false);
    expect(isSafeRelativeFolder("skills/../../x")).toBe(false);
  });

  it("skillDisplayPath normalises the folder", () => {
    expect(skillDisplayPath("./.opencode/skills/", "flow-markdown")).toBe(
      ".opencode/skills/flow-markdown",
    );
  });

  it("computeSkillSummary prefers missing over outdated, else current", () => {
    expect(computeSkillSummary(["outdated", "missing"])).toBe("missing");
    expect(computeSkillSummary(["outdated", "current"])).toBe("outdated");
    expect(computeSkillSummary(["current", "user-owned"])).toBe("current");
    expect(computeSkillSummary([])).toBe("current");
  });

  it("countMarkdownProblems counts only flow-markdown diagnostics", () => {
    const own = new vscode.Diagnostic(
      new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 1)),
      "x",
    );
    own.source = "flow-markdown";
    const other = new vscode.Diagnostic(own.range, "y");
    other.source = "markdownlint";
    expect(countMarkdownProblems([own, other, own])).toBe(2);
  });

  it("getActiveDocumentUri reads the custom editor tab, then activeTextEditor", () => {
    expect(getActiveDocumentUri()?.path).toBe(`${WS_ROOT}/docs/readme.md`);
    setActiveTab(undefined);
    win.activeTextEditor = { document: { uri: vscode.Uri.file("/repo/b.md") } };
    expect(getActiveDocumentUri()?.path).toBe("/repo/b.md");
  });
});

describe("published Writing state", () => {
  async function skill(): Promise<string> {
    const bar = newBar();
    await bar.refresh();
    bar.dispose();
    return getFlowStatus().writing.skill;
  }

  it("is 'missing' when the skill is missing", async () => {
    expect(await skill()).toBe("missing");
  });

  it("is 'outdated' when the skill is outdated", async () => {
    files.set(skillPath(".opencode/skills"), MD_OUTDATED);
    expect(await skill()).toBe("outdated");
  });

  it("is 'current' when the skill is current", async () => {
    files.set(skillPath(".opencode/skills"), MD_CURRENT);
    expect(await skill()).toBe("current");
  });

  it("is 'current' when the skill is user-owned", async () => {
    files.set(skillPath(".opencode/skills"), "# Our own Markdown rules");
    expect(await skill()).toBe("current");
  });

  it("is 'missing' when any of several folders is missing", async () => {
    skillFolders = ".opencode/skills, .github/skills";
    files.set(skillPath(".opencode/skills"), MD_CURRENT);
    expect(await skill()).toBe("missing");
  });

  it("is not applicable when the skill folder setting is empty", async () => {
    skillFolders = " ";
    expect(await skill()).toBe("not-applicable");
  });

  it("is not applicable outside any workspace folder", async () => {
    setActiveTab("/loose/notes.md");
    expect(await skill()).toBe("not-applicable");
  });

  it("is not applicable for a non-Markdown active document", async () => {
    setActiveTab(`${WS_ROOT}/src/index.ts`, false);
    expect(await skill()).toBe("not-applicable");
  });

  it("is not applicable when no document is active", async () => {
    setActiveTab(undefined);
    expect(await skill()).toBe("not-applicable");
  });

  it("publishes the active note's flow-markdown problem count", async () => {
    const d = new vscode.Diagnostic(
      new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 1)),
      "Unknown alert type",
    );
    d.source = "flow-markdown";
    diagnostics = [d, d, d];
    await skill();
    expect(getFlowStatus().writing.markdownProblems).toBe(3);
    expect(languages.getDiagnostics).toHaveBeenCalledWith(
      expect.objectContaining({ path: `${WS_ROOT}/docs/readme.md` }),
    );
  });

  it("re-counts problems when diagnostics change", () => {
    const bar = newBar();
    const listener = languages.onDidChangeDiagnostics.mock
      .calls[0][0] as () => void;
    const d = new vscode.Diagnostic(
      new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 1)),
      "x",
    );
    d.source = "flow-markdown";
    diagnostics = [d];
    listener();
    expect(getFlowStatus().writing.markdownProblems).toBe(1);
    bar.dispose();
  });
});

describe("add skill command", () => {
  async function runCommand(): Promise<MarkdownSkillStatusBar> {
    const bar = newBar();
    // As the Writing status link and view row send it.
    await registeredCommands.get(ADD_SKILL_COMMAND)?.("flow-markdown");
    return bar;
  }

  it("writes the generated skill to every configured folder and confirms", async () => {
    skillFolders = ".opencode/skills, .github/skills";
    const bar = await runCommand();

    expect(files.get(skillPath(".opencode/skills"))).toBe(MD_CURRENT);
    expect(files.get(skillPath(".github/skills"))).toBe(MD_CURRENT);
    expect(ws.fs.createDirectory).toHaveBeenCalledWith(
      expect.objectContaining({
        fsPath: `${WS_ROOT}/.opencode/skills/flow-markdown`,
      }),
    );
    expect(getSuccessFlash()?.message).toBe(
      "Markdown skill added to .opencode/skills/flow-markdown, .github/skills/flow-markdown",
    );
    expect(logInfo).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining(skillPath(".opencode/skills")),
    );
    expect(logInfo).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining(skillPath(".github/skills")),
    );
    // Every folder is current now, so the Add action disappears.
    expect(getFlowStatus().writing.skill).toBe("current");
    bar.dispose();
  });

  it("replaces an outdated skill", async () => {
    files.set(skillPath(".opencode/skills"), MD_OUTDATED);
    const bar = await runCommand();
    expect(files.get(skillPath(".opencode/skills"))).toBe(MD_CURRENT);
    bar.dispose();
  });

  it("rejects absolute and .. folders, writing only the safe one", async () => {
    skillFolders = "../outside, /abs/skills, .opencode/skills";
    const bar = await runCommand();
    expect([...files.keys()]).toEqual([skillPath(".opencode/skills")]);
    expect(logWarn).toHaveBeenCalledTimes(2);
    bar.dispose();
  });

  it("never touches a user-owned skill", async () => {
    files.set(skillPath(".opencode/skills"), "# Our own Markdown rules");
    const bar = await runCommand();
    expect(files.get(skillPath(".opencode/skills"))).toBe(
      "# Our own Markdown rules",
    );
    expect(ws.fs.writeFile).not.toHaveBeenCalled();
    expect(win.setStatusBarMessage).toHaveBeenCalledWith(
      "$(info) Markdown skill left as is: your team customised it",
      3000,
    );
    bar.dispose();
  });

  it("confirms without writing when the skill is already current", async () => {
    files.set(skillPath(".opencode/skills"), MD_CURRENT);
    const bar = await runCommand();
    expect(ws.fs.writeFile).not.toHaveBeenCalled();
    expect(win.setStatusBarMessage).toHaveBeenCalledWith(
      "$(check) Markdown skill is already up to date",
      3000,
    );
    bar.dispose();
  });

  it("falls back to the first workspace folder when no document is active", async () => {
    setActiveTab(undefined);
    const bar = await runCommand();
    expect(files.has(skillPath(".opencode/skills"))).toBe(true);
    bar.dispose();
  });

  it("reports a write failure through logError and keeps the Add action", async () => {
    ws.fs.writeFile.mockRejectedValue(new Error("EACCES: permission denied"));
    const bar = await runCommand();
    expect(logError).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining("EACCES: permission denied"),
    );
    expect(win.setStatusBarMessage).not.toHaveBeenCalled();
    expect(getFlowStatus().writing.skill).toBe("missing");
    bar.dispose();
  });

  it("reports an error when no workspace folder is open", async () => {
    setActiveTab(undefined);
    ws.workspaceFolders = undefined;
    const bar = await runCommand();
    expect(logError).toHaveBeenCalled();
    expect(ws.fs.writeFile).not.toHaveBeenCalled();
    bar.dispose();
  });
});

describe("add presentation skill command (spec 158)", () => {
  const deckPath = (folder: string) =>
    `${WS_ROOT}/${folder}/flow-presentation/SKILL.md`;

  async function runCommand(): Promise<MarkdownSkillStatusBar> {
    const bar = newBar();
    await registeredCommands.get(ADD_PRESENTATION_SKILL_COMMAND)?.();
    return bar;
  }

  it("writes flow-presentation next to flow-markdown in every configured folder", async () => {
    skillFolders = ".opencode/skills, .github/skills";
    const bar = await runCommand();
    expect(files.get(deckPath(".opencode/skills"))).toBe(DECK_CURRENT);
    expect(files.get(deckPath(".github/skills"))).toBe(DECK_CURRENT);
    expect(files.has(skillPath(".opencode/skills"))).toBe(false);
    expect(getSuccessFlash()?.message).toBe(
      "Presentation skill added to .opencode/skills/flow-presentation, .github/skills/flow-presentation",
    );
    bar.dispose();
  });

  it("never touches a user-owned presentation skill and says so", async () => {
    files.set(deckPath(".opencode/skills"), "# Our own deck rules");
    const bar = await runCommand();
    expect(files.get(deckPath(".opencode/skills"))).toBe(
      "# Our own deck rules",
    );
    expect(ws.fs.writeFile).not.toHaveBeenCalled();
    expect(win.setStatusBarMessage).toHaveBeenCalledWith(
      "$(info) Presentation skill left as is: your team customised it",
      3000,
    );
    bar.dispose();
  });

  it("replaces an outdated one and confirms a current one", async () => {
    files.set(deckPath(".opencode/skills"), DECK_OUTDATED);
    const bar = await runCommand();
    expect(files.get(deckPath(".opencode/skills"))).toBe(DECK_CURRENT);
    win.setStatusBarMessage.mockClear();
    await registeredCommands.get(ADD_PRESENTATION_SKILL_COMMAND)?.();
    expect(win.setStatusBarMessage).toHaveBeenCalledWith(
      "$(check) Presentation skill is already up to date",
      3000,
    );
    bar.dispose();
  });
});

describe("bundled skill catalog (spec 159)", () => {
  const qp = vscode.window as unknown as { showQuickPick: jest.Mock };

  it("describeSkillStates words each quick-pick state", () => {
    expect(describeSkillStates(["missing", "current"])).toBe("Not added");
    expect(describeSkillStates([])).toBe("Not added");
    expect(describeSkillStates(["outdated", "current"])).toBe(
      "Update available",
    );
    expect(describeSkillStates(["current", "user-owned"])).toBe("Up to date");
    expect(describeSkillStates(["user-owned"])).toBe("Customised by your team");
  });

  it("publishes the recommended skill's name and label for a Markdown note", async () => {
    const bar = newBar();
    await bar.refresh();
    expect(getFlowStatus().writing).toMatchObject({
      skill: "missing",
      skillName: "flow-markdown",
      skillLabel: "Markdown skill",
    });
    bar.dispose();
  });

  it("recommends the presentation skill for an HTML file", async () => {
    setActiveTab(`${WS_ROOT}/docs/deck.html`, false);
    const bar = newBar();
    await bar.refresh();
    expect(getFlowStatus().writing).toMatchObject({
      skill: "missing",
      skillName: "flow-presentation",
      skillLabel: "Presentation skill",
    });
    bar.dispose();
  });

  it("adds the skill named in the command argument without a quick pick", async () => {
    const bar = newBar();
    await registeredCommands.get(ADD_SKILL_COMMAND)?.("flow-presentation");
    expect(
      files.get(`${WS_ROOT}/.opencode/skills/flow-presentation/SKILL.md`),
    ).toBe(DECK_CURRENT);
    expect(qp.showQuickPick).not.toHaveBeenCalled();
    bar.dispose();
  });

  it("logs an error and writes nothing for an unknown skill name", async () => {
    const bar = newBar();
    await registeredCommands.get(ADD_SKILL_COMMAND)?.("no-such-skill");
    expect(logError).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining('"no-such-skill"'),
    );
    expect(ws.fs.writeFile).not.toHaveBeenCalled();
    bar.dispose();
  });

  it("offers every bundled skill with its state when no name is given", async () => {
    files.set(skillPath(".opencode/skills"), MD_OUTDATED);
    qp.showQuickPick.mockImplementation(
      async (items: Array<{ label: string }>) => items[1],
    );
    const bar = newBar();
    await registeredCommands.get(ADD_SKILL_COMMAND)?.();
    const [items, options] = qp.showQuickPick.mock.calls[0] as [
      Array<{ label: string; description: string; detail: string }>,
      { title: string },
    ];
    expect(items.map((i) => [i.label, i.description])).toEqual([
      ["Markdown skill", "Update available"],
      ["Presentation skill", "Not added"],
    ]);
    expect(items[0].detail).toMatch(/^Write Markdown for Flow with /);
    expect(options.title).toBe("Add agent skill to repository");
    expect(
      files.get(`${WS_ROOT}/.opencode/skills/flow-presentation/SKILL.md`),
    ).toBe(DECK_CURRENT);
    // Only the picked skill is written: the outdated Markdown skill stays.
    expect(files.get(skillPath(".opencode/skills"))).toBe(MD_OUTDATED);
    bar.dispose();
  });

  it("writes nothing when the quick pick is dismissed", async () => {
    qp.showQuickPick.mockResolvedValue(undefined);
    const bar = newBar();
    await registeredCommands.get(ADD_SKILL_COMMAND)?.();
    expect(ws.fs.writeFile).not.toHaveBeenCalled();
    bar.dispose();
  });

  describe("with a fixture catalog", () => {
    let dir: string;
    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-skill-bar-"));
    });
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

    function write(rel: string, content: string): void {
      const file = path.join(dir, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content);
    }

    it("writes every file of a multi-file skill, creating nested folders", async () => {
      write(
        "demo/SKILL.md",
        "---\nname: demo\ndescription: Demo.\n---\n\n# Demo\n",
      );
      write(
        "demo/flow-skill.json",
        JSON.stringify({ label: "Demo skill", recommendFor: [".txt"] }),
      );
      write("demo/references/notes.md", "Notes\n");
      setActiveTab(`${WS_ROOT}/a.txt`, false);
      const bar = newBar(dir);
      await bar.refresh();
      expect(getFlowStatus().writing.skillName).toBe("demo");

      await registeredCommands.get(ADD_SKILL_COMMAND)?.("demo");
      const installed = `${WS_ROOT}/.opencode/skills/demo`;
      expect(files.get(`${installed}/references/notes.md`)).toBe("Notes\n");
      expect(files.get(`${installed}/SKILL.md`)).toMatch(
        /generated-by: flow-editor/,
      );
      expect(files.has(`${installed}/flow-skill.json`)).toBe(false);
      expect(ws.fs.createDirectory).toHaveBeenCalledWith(
        expect.objectContaining({ fsPath: `${installed}/references` }),
      );
      expect(getFlowStatus().writing.skill).toBe("current");

      // Editing an extra file makes the skill outdated again.
      files.set(`${installed}/references/notes.md`, "Changed\n");
      await bar.refresh();
      expect(getFlowStatus().writing.skill).toBe("outdated");
      bar.dispose();
    });

    it("logs an error and shows no skill when the catalog is missing", async () => {
      const bar = newBar(path.join(dir, "missing"));
      await bar.refresh();
      expect(getFlowStatus().writing.skill).toBe("not-applicable");
      expect(logError).toHaveBeenCalledWith(
        expect.any(String),
        expect.stringContaining("Can't read bundled skills"),
      );
      bar.dispose();
    });
  });
});
