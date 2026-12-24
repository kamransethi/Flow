/**
 * AI refine error path, cancellation and timeout (E-25). Before the fix the
 * webview swallowed failures and had no way to stop an in-flight request.
 */

import {
  AI_REFINE_TIMEOUT_MS,
  cancelAiRefineRequest,
  handleAiRefineRequest,
} from "../../features/ai/refineHandler";
import * as providerFactory from "../../features/llm/providerFactory";
import { setAiProviders } from "../helpers/aiProviderConfig";

// Provider defaults to Disabled (ADR 0016); these tests exercise an enabled one.
beforeEach(() => setAiProviders("ideAgent"));
afterEach(() => jest.restoreAllMocks());

jest.mock("../../features/llm/providerFactory");
jest.mock("../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));
jest.mock("../../features/llm/providerAvailability", () => ({
  assertProviderAvailable: jest.fn().mockResolvedValue(true),
}));

const mockedFactory = jest.mocked(providerFactory);
const postMessage = jest.fn();
const webview = { postMessage } as unknown as Parameters<
  typeof handleAiRefineRequest
>[0];

const base = { mode: "rephrase", selectedText: "text", from: 1, to: 5 };

/** Provider whose stream stays open until the abort signal fires. */
function hangingProvider(seenSignals: AbortSignal[] = []) {
  return {
    generate: async function* (_m: unknown, signal?: AbortSignal) {
      if (signal) seenSignals.push(signal);
      await new Promise<void>((resolve) =>
        signal?.addEventListener("abort", () => resolve()),
      );
      yield "late";
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("handleAiRefineRequest failure and cancellation", () => {
  it("reports provider errors with the request id and without refined text", async () => {
    mockedFactory.createLlmProvider.mockReturnValue({
      generate: async function* () {
        if (postMessage.mock.calls.length === 0) {
          throw new Error("Rate limit reached");
        }
        yield "";
      },
    } as never);

    await handleAiRefineRequest(webview, { ...base, requestId: "r1" });

    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith({
      type: "aiRefineResult",
      success: false,
      error: "Rate limit reached",
      from: 1,
      to: 5,
      requestId: "r1",
    });
  });

  it("aborts the provider and posts nothing when the request is cancelled", async () => {
    const signals: AbortSignal[] = [];
    mockedFactory.createLlmProvider.mockReturnValue(
      hangingProvider(signals) as never,
    );

    const pending = handleAiRefineRequest(webview, {
      ...base,
      requestId: "r2",
    });
    await new Promise((r) => setTimeout(r, 0));
    cancelAiRefineRequest("r2");
    await pending;

    expect(signals[0].aborted).toBe(true);
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("ignores a cancel for a different request id", async () => {
    const signals: AbortSignal[] = [];
    mockedFactory.createLlmProvider.mockReturnValue(
      hangingProvider(signals) as never,
    );

    const pending = handleAiRefineRequest(webview, {
      ...base,
      requestId: "r3",
    });
    await new Promise((r) => setTimeout(r, 0));
    cancelAiRefineRequest("other");
    expect(signals[0].aborted).toBe(false);
    cancelAiRefineRequest("r3");
    await pending;
  });

  it("reports a timeout error and aborts the provider", async () => {
    jest.useFakeTimers();
    const signals: AbortSignal[] = [];
    mockedFactory.createLlmProvider.mockReturnValue(
      hangingProvider(signals) as never,
    );

    const pending = handleAiRefineRequest(webview, {
      ...base,
      requestId: "r4",
    });
    await jest.advanceTimersByTimeAsync(AI_REFINE_TIMEOUT_MS + 1);
    await pending;

    expect(signals[0].aborted).toBe(true);
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        requestId: "r4",
        error: expect.stringMatching(/timed out/i),
      }),
    );
  });
});
