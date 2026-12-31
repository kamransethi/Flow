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
    hasFolder: true,
    shareEnabled: true,
    skillsMarketplaceEnabled: true,
    workspacePath: "/ws",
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
      setDismissed: jest.fn(async () => {}),
    },
    runCommand: jest.fn(),
    onOpen: jest.fn(),
    setBadge: jest.fn(),
    notify: jest.fn(),
    warn: jest.fn(),
    log: jest.fn(),
    writeStatus: jest.fn(async () => ({
      ok: true,
      kind: "written" as const,
      message: "Status updated in a.md.",
      canUndo: true,
      notePath: "a.md",
    })),
    undoStatus: jest.fn(async () => ({
      ok: true,
      kind: "undone" as const,
      message: "Undid the status change.",
      canUndo: false,
      notePath: "a.md",
    })),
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
        snapshot: expect.objectContaining({ hasFolder: true }),
      }),
    );
    expect(deps.setBadge).toHaveBeenCalledWith(
      1,
      "1 Inbox item needs attention",
    );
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

  it("sets only the tier-1 Inbox badge and clears it at 0", async () => {
    const { deps, controller } = setup(
      sources({ workspace: { ...sources().workspace!, issues: [] } }),
    );
    await controller.handle(msg(MessageType.HOME_READY));
    expect(deps.setBadge).toHaveBeenCalledWith(0, undefined);
    const broken = setup(
      sources({
        workspace: { ...sources().workspace!, issues: [issue("gone")] },
      }),
    );
    await broken.controller.handle(msg(MessageType.HOME_READY));
    expect(broken.deps.setBadge).toHaveBeenCalledWith(
      1,
      "1 Inbox item needs attention",
    );
    const shareOnly = setup(
      sources({
        workspace: { ...sources().workspace!, issues: [] },
        share: {
          workspaceLabel: "Main workspace",
          state: "ok",
          repoRoot: "/ws",
          files: [],
          ahead: 0,
          behind: 0,
          conflict: true,
          offline: true,
          arrivals: [],
          lastCommit: null,
        },
      }),
    );
    await shareOnly.controller.handle(msg(MessageType.HOME_READY));
    expect(shareOnly.deps.setBadge).toHaveBeenCalledWith(0, undefined);
  });

  it("writes a status pill through the host callback, posts the result and refreshes", async () => {
    const { deps, controller } = setup();
    await controller.handle(msg(MessageType.HOME_READY));
    await controller.handle(
      msg(MessageType.HOME_SET_STATUS, {
        workspacePath: "/ws",
        notePath: "docs/a.md",
        value: "Done",
        expectedMtime: 123,
      }),
    );
    expect(deps.writeStatus).toHaveBeenCalledWith({
      workspacePath: "/ws",
      notePath: "docs/a.md",
      value: "Done",
      expectedMtime: 123,
    });
    expect(deps.post).toHaveBeenCalledWith(
      MessageType.HOME_STATUS_RESULT,
      expect.objectContaining({ ok: true, kind: "written", canUndo: true }),
    );
    expect(deps.post).toHaveBeenCalledWith(
      MessageType.HOME_SNAPSHOT,
      expect.anything(),
    );
    await controller.handle(
      msg(MessageType.HOME_UNDO_STATUS, { workspacePath: "/ws" }),
    );
    expect(deps.undoStatus).toHaveBeenCalledWith("/ws");
    expect(deps.post).toHaveBeenCalledWith(
      MessageType.HOME_STATUS_RESULT,
      expect.objectContaining({ ok: true, kind: "undone" }),
    );
  });

  it("rejects malformed status writes without calling the writer", async () => {
    const { deps, controller } = setup();
    await controller.handle(
      msg(MessageType.HOME_SET_STATUS, {
        workspacePath: "/ws",
        notePath: 7,
        value: "",
        expectedMtime: "nope",
      }),
    );
    await controller.handle(
      msg(MessageType.HOME_SET_STATUS, {
        workspacePath: "/another/folder",
        notePath: "docs/a.md",
        value: "Done",
        expectedMtime: 123,
      }),
    );
    expect(deps.writeStatus).not.toHaveBeenCalled();
    expect(deps.post).toHaveBeenCalledWith(
      MessageType.HOME_STATUS_RESULT,
      expect.objectContaining({ ok: false, kind: "error" }),
    );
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

  it("dismisses Get started and re-posts", async () => {
    const { deps, controller } = setup();
    await controller.handle(msg(MessageType.HOME_DISMISS_GET_STARTED));
    expect(deps.state.setDismissed).toHaveBeenCalledWith(true);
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
