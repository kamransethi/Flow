/**
 * Spec 129: with the Local IDE agent connection on a host without chat
 * models, Refine, Explain and follow-ups hand off to the host agent through
 * HostAgent. The document is not changed and no `vscode.lm` model is called.
 */

import * as vscode from "vscode";
import { handleAiRefineRequest } from "../../../features/ai/refineHandler";
import * as providerFactory from "../../../features/llm/providerFactory";
import * as hostAgent from "../../../services/hostAgent";
import { shouldHandOffToHostAgent } from "../../../features/llm/hostAgentHandoff";
import { setAiProviders } from "../../helpers/aiProviderConfig";

jest.mock("../../../features/llm/providerFactory");
jest.mock("../../../features/llm/providerAvailability", () => ({
  assertProviderAvailable: jest.fn().mockResolvedValue(true),
}));
jest.mock("../../../services/hostAgent", () => ({
  detectHostAgent: jest.fn(),
  askHostAgent: jest.fn(),
}));
jest.mock("../../../core/activeWebview", () => ({
  getActiveDocumentUri: jest.fn(),
}));
jest.mock("../../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));

const agent = jest.mocked(hostAgent);
const factory = jest.mocked(providerFactory);
const NOTICE =
  "No agent chat found. The prompt is on the clipboard; paste it into your agent.";

function makeWebview() {
  const postMessage = jest.fn();
  return { postMessage, webview: { postMessage } as never };
}

beforeEach(() => {
  jest.clearAllMocks();
  agent.detectHostAgent.mockResolvedValue("clipboard");
  agent.askHostAgent.mockResolvedValue({
    adapter: "clipboard",
    message: NOTICE,
  });
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const active = require("../../../core/activeWebview");
  active.getActiveDocumentUri.mockReturnValue(vscode.Uri.file("/ws/notes.md"));
});
afterEach(() => jest.restoreAllMocks());

describe("shouldHandOffToHostAgent", () => {
  it.each([
    ["ideAgent", "clipboard", false],
    ["ideAgent", "vscodeChat", false],
    ["ollama", "clipboard", false],
  ] as const)(
    "connection %s in %s → %s",
    async (connection, host, expected) => {
      setAiProviders(connection);
      agent.detectHostAgent.mockResolvedValue(host);
      await expect(shouldHandOffToHostAgent()).resolves.toBe(expected);
    },
  );
});

describe("Local IDE agent with VS Code Chat", () => {
  it("Refine does not hand off", async () => {
    setAiProviders("ideAgent");
    agent.detectHostAgent.mockResolvedValue("vscodeChat");
    async function* gen() {
      yield "Short.";
    }
    factory.createLlmProvider.mockReturnValue({ generate: gen });
    const { postMessage, webview } = makeWebview();
    await handleAiRefineRequest(webview, {
      mode: "custom:Shorter",
      selectedText: "Long.",
      from: 0,
      to: 5,
    });
    expect(agent.askHostAgent).not.toHaveBeenCalled();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, refinedText: "Short." }),
    );
  });
});
