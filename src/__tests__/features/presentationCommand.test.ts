/** @jest-environment node */
import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import {
  START_PRESENTATION_COMMAND,
  registerPresentationCommand,
} from "../../features/presentationCommand";
import { setActiveWebviewPanel } from "../../core/activeWebview";

describe("registerPresentationCommand (spec 125 WP-D)", () => {
  afterEach(() => {
    setActiveWebviewPanel(undefined);
    jest.restoreAllMocks();
  });

  function register() {
    const handlers = new Map<string, () => void>();
    jest.spyOn(vscode.commands, "registerCommand").mockImplementation(((
      id: string,
      fn: () => void,
    ) => {
      handlers.set(id, fn);
      return { dispose: jest.fn() };
    }) as never);
    const context = { subscriptions: [] } as unknown as vscode.ExtensionContext;
    registerPresentationCommand(context);
    return { handlers, context };
  }

  it("registers flow.startPresentation", () => {
    const { handlers, context } = register();
    expect(START_PRESENTATION_COMMAND).toBe("flow.startPresentation");
    expect([...handlers.keys()]).toEqual([START_PRESENTATION_COMMAND]);
    expect(context.subscriptions).toHaveLength(1);
  });

  it("posts START_PRESENTATION to the active Flow editor webview", () => {
    const { handlers } = register();
    const postMessage = jest.fn().mockResolvedValue(true);
    setActiveWebviewPanel({ webview: { postMessage } } as never);

    handlers.get(START_PRESENTATION_COMMAND)?.();

    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.START_PRESENTATION,
    });
  });

  it("warns instead of failing when no Flow editor is active", () => {
    const { handlers } = register();
    const warn = jest
      .spyOn(vscode.window, "showWarningMessage")
      .mockResolvedValue(undefined as never);

    handlers.get(START_PRESENTATION_COMMAND)?.();

    expect(warn).toHaveBeenCalledWith(expect.stringContaining("editor first"));
  });
});
