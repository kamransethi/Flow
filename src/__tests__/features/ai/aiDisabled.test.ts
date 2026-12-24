/**
 * Spec 124 FR-015: while a provider is Disabled, every AI handler replies with
 * the plain AI_DISABLED_MESSAGE through its existing error path and never
 * reaches a model or an availability probe.
 */

import { handleAiRefineRequest } from "../../../features/ai/refineHandler";
import {
  handleAiExplainRequest,
  handleAiFollowupRequest,
} from "../../../features/ai/explainHandler";
import { handleImageAskRequest } from "../../../features/ai/imageAskHandler";
import * as providerFactory from "../../../features/llm/providerFactory";
import * as providerAvailability from "../../../features/llm/providerAvailability";
import * as oneShotLlm from "../../../features/llm/oneShotLlm";
import { MessageType } from "../../../shared/messageTypes";
import { AI_DISABLED_MESSAGE } from "../../../shared/aiAvailability";
import { setAiProviders } from "../../helpers/aiProviderConfig";

jest.mock("../../../features/llm/providerFactory");
jest.mock("../../../features/llm/oneShotLlm");
jest.mock("../../../features/llm/providerAvailability", () => ({
  assertProviderAvailable: jest.fn().mockResolvedValue(true),
}));
jest.mock("../../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));

const factory = jest.mocked(providerFactory);
const assertAvailable =
  jest.mocked(providerAvailability).assertProviderAvailable;
const generateOnce = jest.mocked(oneShotLlm).generateOnce;

function makeWebview() {
  const postMessage = jest.fn();
  return { postMessage, webview: { postMessage } as never };
}

function expectNoModelCall(): void {
  expect(factory.createLlmProvider).not.toHaveBeenCalled();
  expect(factory.createImageLlmProvider).not.toHaveBeenCalled();
  expect(generateOnce).not.toHaveBeenCalled();
  expect(assertAvailable).not.toHaveBeenCalled();
}

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

describe("text AI handlers with Provider = Disabled", () => {
  beforeEach(() => setAiProviders("disabled", "Ollama"));

  it("refine replies with the plain error, keeping range and request id", async () => {
    const { postMessage, webview } = makeWebview();
    await handleAiRefineRequest(webview, {
      mode: "rephrase",
      selectedText: "text",
      from: 2,
      to: 6,
      requestId: "r1",
    });
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.AI_REFINE_RESULT,
      success: false,
      error: AI_DISABLED_MESSAGE,
      from: 2,
      to: 6,
      requestId: "r1",
    });
    expectNoModelCall();
  });

  it("explain replies with the plain error", async () => {
    const { postMessage, webview } = makeWebview();
    await handleAiExplainRequest(webview, { documentText: "# Doc" });
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.AI_EXPLAIN_RESULT,
      success: false,
      error: AI_DISABLED_MESSAGE,
    });
    expectNoModelCall();
  });

  it("explain follow-up replies with the plain error", async () => {
    const { postMessage, webview } = makeWebview();
    await handleAiFollowupRequest(webview, { query: "why?", history: [] });
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.AI_EXPLAIN_RESULT,
      success: false,
      error: AI_DISABLED_MESSAGE,
    });
    expectNoModelCall();
  });
});

describe("image ask with Vision provider = Disabled", () => {
  it("replies with the plain error even while text AI is on", async () => {
    setAiProviders("ideAgent", "Disabled");
    const { postMessage, webview } = makeWebview();
    await handleImageAskRequest(
      webview,
      { action: "describe", imageSrc: "data:image/png;base64,AAAA" },
      {} as never,
    );
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.IMAGE_ASK_RESULT,
      success: false,
      action: "describe",
      error: AI_DISABLED_MESSAGE,
    });
    expectNoModelCall();
  });

  it("runs with the Ollama-compatible endpoint and image analysis on", async () => {
    setAiProviders("ollama", "Ollama");
    async function* vision() {
      yield "a cat";
    }
    factory.createImageLlmProvider.mockReturnValue({
      generate: vision,
      generateWithVision: vision,
    });
    factory.getImageModelDisplayName.mockReturnValue("Ollama / llava");
    const { postMessage, webview } = makeWebview();
    await handleImageAskRequest(
      webview,
      {
        action: "describe",
        imageSrc: `data:image/png;base64,${"A".repeat(200)}`,
      },
      {} as never,
    );
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, response: "a cat" }),
    );
  });
});
