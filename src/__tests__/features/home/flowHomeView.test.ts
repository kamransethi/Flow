import * as vscode from "vscode";
import type { LinkIssue } from "../../../core/graph/linkHealthModel";
import {
  createFlowHomeController,
  runHomeCommand,
  type HomeControllerDeps,
} from "../../../features/home/flowHomeView";
import type { HomeSources } from "../../../features/home/homeSnapshot";
import { MessageType } from "../../../shared/messageTypes";

const issue = (
  target: string,
  kind: LinkIssue["kind"] = "broken",
): LinkIssue => ({
  workspacePath: "/ws",
  file: "a.md",
  line: 1,
  target,
  text: "",
  linkType: "wikilink",
  kind,
  reason: kind === "broken" ? "unresolved-wikilink" : "ambiguous-wikilink",
  candidates: [],
});

function sources(over: Partial<HomeSources> = {}): HomeSources {
  const a = { workspacePath: "/ws", path: "a.md", title: "a" };
  const issues = [issue("gone"), issue("dup", "ambiguous")];
  return {
    tab: "note",
    hasFolder: true,
    note: {
      kind: "note",
      note: { ...a, folder: "", tags: ["t"] },
      graphKind: "ok",
      backlinks: [{ workspacePath: "/ws", path: "c.md", title: "c" }],
      outgoing: [],
      taggedNotes: [
        { workspacePath: "/ws", path: "b.md", title: "b", tags: ["t"] },
      ],
      issues,
      writing: {
        spellCheckEnabled: true,
        spellCheckLanguage: "en-US",
        userDictionaryCount: 0,
        markdownValidationEnabled: true,
        markdownProblems: 0,
        skill: "current",
        skillName: "flow-markdown",
        skillLabel: "Markdown skill",
      },
      ignored: false,
    },
    workspace: {
      totals: { notes: 3, links: 2, orphans: 0 },
      scopeLabel: "Whole workspace",
      issues,
      backlinkCounts: {},
      orphans: [],
      recent: [],
    },
    share: null,
    setup: {
      hasWorkspace: true,
      graph: {
        hasWorkspace: true,
        indexerEnabled: true,
        progress: { phase: "idle", processed: 0, total: 0 } as never,
        noteCount: 3,
      },
      integrations: { git: undefined },
      plugins: [],
      readPluginInstallState: () => undefined,
      skills: { markdown: "current", presentation: "current" },
      getStarted: {
        dismissed: false,
        walkthroughOpened: false,
      },
    },
    graphStatus: { phase: "ready" },
    logSeverity: "none",
    ...over,
  };
}

function setup(src: HomeSources = sources()) {
  const deps = {
    read: jest.fn(async () => src),
    post: jest.fn(),
    state: {
      setTab: jest.fn(async () => {}),
      setDismissed: jest.fn(async () => {}),
    },
    runCommand: jest.fn(),
    onOpen: jest.fn(),
    fixAll: jest.fn(async (_issues: LinkIssue[]) => ({
      fixed: 1,
      needChoice: 0,
      unfixable: 0,
    })),
    linkRelated: jest.fn(async () => true),
    pickScope: jest.fn(async () => {}),
    setBadge: jest.fn(),
    notify: jest.fn(),
    warn: jest.fn(),
    log: jest.fn(),
  } satisfies HomeControllerDeps;
  return { deps, controller: createFlowHomeController(deps) };
}

const msg = (type: string, rest: Record<string, unknown> = {}) => ({
  type,
  ...rest,
});

describe("Flow Home controller", () => {
  it("HOME_READY checks for team updates, posts a snapshot and sets the badge", async () => {
    const { deps, controller } = setup();
    await controller.handle(msg(MessageType.HOME_READY));
    expect(deps.onOpen).toHaveBeenCalledTimes(1);
    expect(deps.post).toHaveBeenCalledWith(
      MessageType.HOME_SNAPSHOT,
      expect.objectContaining({
        snapshot: expect.objectContaining({ tab: "note" }),
      }),
    );
    expect(deps.setBadge).toHaveBeenCalledWith(2);
  });

  it("passes a Save & share message through with its action id", async () => {
    const { deps, controller } = setup(
      sources({
        share: {
          workspaceLabel: "Main workspace",
          state: "ok",
          repoRoot: "/ws",
          files: [{ path: "Website Redesign.md", kind: "edited" }],
          ahead: 0,
          behind: 0,
          conflict: false,
          offline: false,
          arrivals: [],
          lastCommit: null,
        },
      }),
    );
    await controller.handle(msg(MessageType.HOME_READY));
    await controller.handle(
      msg(MessageType.HOME_RUN_ACTION, {
        actionId: "share:save",
        commitMessage: "Update Website Redesign",
      }),
    );
    expect(deps.runCommand).toHaveBeenCalledWith(
      { command: "flow.home.share.save" },
      "Update Website Redesign",
    );
  });

  it("clears the badge at 0", async () => {
    const base = sources();
    const clean = sources({
      note: { ...base.note, issues: [] },
      workspace: null,
    });
    const { deps, controller } = setup(clean);
    await controller.handle(msg(MessageType.HOME_READY));
    expect(deps.setBadge).toHaveBeenCalledWith(0);
  });

  it("runs a known action id and ignores unknown or non-string ids", async () => {
    const { deps, controller } = setup();
    await controller.handle(msg(MessageType.HOME_READY));
    const snap = controller.lastSnapshot();
    if (!snap) throw new Error("no snapshot");
    await controller.handle(
      msg(MessageType.HOME_RUN_ACTION, { actionId: snap.settingsActionId }),
    );
    expect(deps.runCommand).toHaveBeenCalledTimes(1);
    expect(deps.runCommand.mock.calls[0][0].command).toEqual(
      expect.any(String),
    );
    await controller.handle(
      msg(MessageType.HOME_RUN_ACTION, { actionId: "nope" }),
    );
    await controller.handle(msg(MessageType.HOME_RUN_ACTION, { actionId: 7 }));
    expect(deps.runCommand).toHaveBeenCalledTimes(1);
    expect(deps.log).toHaveBeenCalledTimes(2);
  });

  it("runs a source's Remove action with that source id", async () => {
    const base = sources();
    const { deps, controller } = setup({
      ...base,
      setup: {
        ...base.setup,
        summary: {
          installed: [],
          fetchedAt: 1,
          sources: [
            {
              id: "acme",
              label: "acme/agent-skills",
              status: "ok",
              count: 9,
              repoUrl: "https://github.com/acme/agent-skills",
              host: "github.com",
              origin: "workspace",
              removable: true,
            },
          ],
        },
      },
    });
    await controller.handle(msg(MessageType.HOME_READY));
    await controller.handle(
      msg(MessageType.HOME_RUN_ACTION, {
        actionId: "skills:source:acme:remove",
      }),
    );
    expect(deps.runCommand).toHaveBeenCalledWith({
      command: "flow.skills.removeSource",
      args: ["acme"],
    });
  });

  it("persists a valid tab and ignores an invalid one", async () => {
    const { deps, controller } = setup();
    await controller.handle(
      msg(MessageType.HOME_SET_TAB, { tab: "workspace" }),
    );
    await controller.handle(msg(MessageType.HOME_SET_TAB, { tab: "x" }));
    expect(deps.state.setTab).toHaveBeenCalledTimes(1);
    expect(deps.state.setTab).toHaveBeenCalledWith("workspace");
  });

  it("dismisses Get started and re-posts", async () => {
    const { deps, controller } = setup();
    await controller.handle(msg(MessageType.HOME_DISMISS_GET_STARTED));
    expect(deps.state.setDismissed).toHaveBeenCalledWith(true);
    expect(deps.post).toHaveBeenCalledTimes(1);
  });

  it("links only a note in the related list", async () => {
    const { deps, controller } = setup();
    await controller.handle(msg(MessageType.HOME_READY));
    await controller.handle(
      msg(MessageType.HOME_LINK_RELATED, {
        workspacePath: "/ws",
        path: "zzz.md",
      }),
    );
    expect(deps.linkRelated).not.toHaveBeenCalled();
    await controller.handle(
      msg(MessageType.HOME_LINK_RELATED, {
        workspacePath: "/ws",
        path: "b.md",
      }),
    );
    expect(deps.linkRelated).toHaveBeenCalledWith(
      expect.stringMatching(/a\.md$/),
      "b",
    );
  });

  it("fixes one group and reports what is left", async () => {
    const { deps, controller } = setup();
    await controller.handle(msg(MessageType.HOME_READY));
    deps.fixAll.mockResolvedValueOnce({
      fixed: 1,
      needChoice: 2,
      unfixable: 0,
    });
    await controller.handle(msg(MessageType.HOME_FIX_ALL, { group: "broken" }));
    expect(deps.fixAll.mock.calls[0][0].map((i) => i.target)).toEqual(["gone"]);
    expect(deps.warn).toHaveBeenCalledWith(
      expect.stringContaining("2 need a choice"),
    );
    await controller.handle(msg(MessageType.HOME_FIX_ALL, { group: "orphan" }));
    expect(deps.fixAll).toHaveBeenCalledTimes(1);
    await controller.handle(
      msg(MessageType.HOME_FIX_ALL, { group: "ambiguous" }),
    );
    expect(deps.notify).toHaveBeenCalledWith("Fixed 1 link");
  });

  it("picks a scope and re-posts", async () => {
    const { deps, controller } = setup();
    await controller.handle(msg(MessageType.HOME_PICK_SCOPE));
    expect(deps.pickScope).toHaveBeenCalled();
    expect(deps.post).toHaveBeenCalledTimes(1);
  });
});

describe("runHomeCommand", () => {
  it("converts the path of vscode.open into a Uri", async () => {
    const exec = vscode.commands.executeCommand as jest.Mock;
    exec.mockClear();
    await runHomeCommand({ command: "vscode.open", args: ["/ws/a.md"] });
    const [command, arg] = exec.mock.calls[0];
    expect(command).toBe("vscode.open");
    expect(arg).not.toBe("/ws/a.md");
    await runHomeCommand({ command: "x.y", args: ["s", 1] });
    expect(exec).toHaveBeenLastCalledWith("x.y", "s", 1);
    await runHomeCommand(
      { command: "flow.home.share.save" },
      "Update Website Redesign",
    );
    expect(exec).toHaveBeenLastCalledWith(
      "flow.home.share.save",
      "Update Website Redesign",
    );
  });
});
