/**
 * The @flow chat participant answers with the model picked in the Chat view
 * and is not gated on Flow's own AI connection (ADR 0016).
 */

import * as vscode from "vscode";
import { registerChatParticipant } from "../../../features/llm/chatParticipant";
import { AI_DISABLED_MESSAGE } from "../../../shared/aiAvailability";
import { setAiProviders } from "../../helpers/aiProviderConfig";

jest.mock("../../../core/activeWebview", () => ({
  getActiveDocumentUri: jest.fn(() => undefined),
  getSelectedText: jest.fn(() => ""),
}));

type Stream = { markdown: jest.Mock; reference: jest.Mock };
type Handler = (
  request: { prompt: string; model?: unknown },
  context: unknown,
  stream: Stream,
  token: unknown,
) => Promise<void>;

function register(): Handler {
  let handler: Handler | undefined;
  const createChatParticipant = jest.fn((_id: string, fn: Handler) => {
    handler = fn;
    return { iconPath: undefined, dispose: jest.fn() };
  });
  Object.assign(vscode, { chat: { createChatParticipant } });
  registerChatParticipant({
    subscriptions: [],
    extensionUri: vscode.Uri.file("/ext"),
  } as never);
  if (!handler) throw new Error("participant handler not registered");
  return handler;
}

function chatModel(reply: string) {
  return {
    id: "picked",
    sendRequest: jest.fn(async () => ({
      text: (async function* () {
        yield reply;
      })(),
    })),
  };
}

const markdownDoc = {
  languageId: "markdown",
  isClosed: false,
  getText: () => "# Notes",
  uri: vscode.Uri.file("/ws/n.md"),
};

beforeEach(() => {
  Object.assign(vscode.workspace, { textDocuments: [markdownDoc] });
  Object.assign(vscode, {
    LanguageModelChatMessage: { User: (content: string) => ({ content }) },
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  Object.assign(vscode, { chat: undefined });
  Object.assign(vscode.workspace, { textDocuments: [] });
});

describe("@flow chat participant", () => {
  it("uses the model picked in Chat even while Flow's AI connection is Disabled", async () => {
    setAiProviders("disabled");
    const model = chatModel("Answer");
    const stream = { markdown: jest.fn(), reference: jest.fn() };

    await register()({ prompt: "summarise", model }, {}, stream, {});

    expect(model.sendRequest).toHaveBeenCalledTimes(1);
    expect(stream.markdown).toHaveBeenCalledWith("Answer");
    expect(stream.markdown).not.toHaveBeenCalledWith(AI_DISABLED_MESSAGE);
    expect(vscode.lm.selectChatModels).not.toHaveBeenCalled();
  });

  it("says no model is available when the host offers none", async () => {
    setAiProviders("ideAgent");
    (vscode.lm.selectChatModels as jest.Mock).mockResolvedValueOnce([]);
    const stream = { markdown: jest.fn(), reference: jest.fn() };

    await register()({ prompt: "summarise" }, {}, stream, {});

    expect(stream.markdown).toHaveBeenCalledWith(
      expect.stringContaining("No chat models are available"),
    );
  });
});
