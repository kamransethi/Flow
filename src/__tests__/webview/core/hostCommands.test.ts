/** @jest-environment jsdom */
/**
 * runHostCommand (webview side of RUN_HOST_COMMAND, spec 127 L4) posts the
 * typed message; the host checks the allow-list.
 */
import { MessageType } from "../../../shared/messageTypes";
import { runHostCommand } from "../../../webview/core/hostCommands";

let postMessage: jest.Mock;

beforeEach(() => {
  postMessage = jest.fn();
  Object.defineProperty(window, "vscode", {
    value: { postMessage },
    writable: true,
    configurable: true,
  });
});

describe("runHostCommand", () => {
  it("posts RUN_HOST_COMMAND with the command id", () => {
    runHostCommand("flow.fixBrokenLinks");
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.RUN_HOST_COMMAND,
      command: "flow.fixBrokenLinks",
    });
  });

  it("includes args when given", () => {
    runHostCommand("workbench.view.extension.flow", ["x", 1]);
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.RUN_HOST_COMMAND,
      command: "workbench.view.extension.flow",
      args: ["x", 1],
    });
  });
});
