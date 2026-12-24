/**
 * RUN_HOST_COMMAND (spec 127 L4): the webview may ask the host to run a
 * VS Code command, but only one on the explicit allow-list. Anything else is
 * logged and ignored.
 */

import * as vscode from "vscode";
import { plugin } from "../../../editor/handlers/hostCommandHandler";
import type { HostPluginContext } from "../../../editor/hostPlugin";
import type { MessageRouter } from "../../../editor/messageRouter";
import { MessageType } from "../../../shared/messageTypes";
import { HOST_COMMAND_ALLOW_LIST } from "../../../shared/payloads/hostCommandPayloads";
import { makeRouter } from "../../helpers/testProviderContext";

const mockLogWarn = jest.fn();
jest.mock("../../../core/logger", () => ({
  logWarn: (...args: unknown[]) => mockLogWarn(...args),
  logInfo: jest.fn(),
  logError: jest.fn(),
}));

const executeCommand = vscode.commands.executeCommand as jest.Mock;

function register() {
  const router = makeRouter();
  plugin.register(router as unknown as MessageRouter, {} as HostPluginContext);
  return router;
}

function send(payload: Record<string, unknown>) {
  return register().dispatch(
    MessageType.RUN_HOST_COMMAND,
    { type: MessageType.RUN_HOST_COMMAND, ...payload },
    {},
  );
}

beforeEach(() => {
  executeCommand.mockReset();
  executeCommand.mockResolvedValue(undefined);
  mockLogWarn.mockClear();
});

describe("hostCommandHandler", () => {
  it("registers RUN_HOST_COMMAND", () => {
    expect(register().handlers.has(MessageType.RUN_HOST_COMMAND)).toBe(true);
  });

  it("the allow-list is exactly the commands the webview needs", () => {
    expect([...HOST_COMMAND_ALLOW_LIST]).toEqual([
      "flow.fixBrokenLinks",
      "flow.linkHealth.rescan",
      "flow.openSettingsPanel",
      "workbench.action.openSettings",
      "flow.knowledgeGraph.openGraph",
      "workbench.view.extension.flow",
      "flow.linkHealth.showIssues",
      "flow.home.open",
      "flow.knowledgeGraph.rebuildIndex",
      "flow.knowledgeGraph.quickScan",
      "flow.knowledgeGraph.search",
      "flow.flow.showLog",
      "flow.showDetailedStats",
      "flow.spellCheck.toggle",
      "flow.openUserDictionary",
      "flow.agentMarkdown.addSkill",
      "flow.skills.openLibrary",
      "workbench.actions.view.problems",
      "flow.update.install",
      "flow.update.openReleasePage",
      "workbench.action.reloadWindow",
      "flow.logging.statusBarClick",
    ]);
  });

  it.each([...HOST_COMMAND_ALLOW_LIST])(
    "runs allowed command %s",
    async (command) => {
      await send({ command });
      expect(executeCommand).toHaveBeenCalledWith(command);
      expect(mockLogWarn).not.toHaveBeenCalled();
    },
  );

  it("passes serialisable args through", async () => {
    await send({
      command: "flow.fixBrokenLinks",
      args: ["docs", 2, true, null],
    });
    expect(executeCommand).toHaveBeenCalledWith(
      "flow.fixBrokenLinks",
      "docs",
      2,
      true,
      null,
    );
  });

  it.each([
    ["a command not on the list", { command: "workbench.action.terminal.new" }],
    ["a look-alike id", { command: "flow.fixBrokenLinks " }],
    ["a prototype key", { command: "constructor" }],
    ["a missing command", {}],
    ["a non-string command", { command: 42 }],
  ])("logs and ignores %s", async (_name, payload) => {
    await send(payload);
    expect(executeCommand).not.toHaveBeenCalled();
    expect(mockLogWarn).toHaveBeenCalledTimes(1);
    expect(mockLogWarn.mock.calls[0][0]).toBe("[Flow][HostCommand]");
  });

  it("ignores an allowed command with non-serialisable or malformed args", async () => {
    await send({
      command: "flow.fixBrokenLinks",
      args: [{ fsPath: "/etc" }],
    });
    await send({
      command: "flow.fixBrokenLinks",
      args: "not-an-array",
    });
    expect(executeCommand).not.toHaveBeenCalled();
    expect(mockLogWarn).toHaveBeenCalledTimes(2);
  });

  it("logs a command that fails instead of throwing", async () => {
    executeCommand.mockRejectedValueOnce(new Error("boom"));
    await expect(
      send({ command: "flow.linkHealth.rescan" }),
    ).resolves.toBeUndefined();
    expect(mockLogWarn).toHaveBeenCalledWith(
      "[Flow][HostCommand]",
      expect.stringContaining("boom"),
    );
  });
});
