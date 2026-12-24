import { plugin } from "../../../editor/handlers/aiHandler";
import { MessageType } from "../../../shared/messageTypes";
import type { HostPluginContext } from "../../../editor/hostPlugin";
import type {
  HandlerContext,
  MessageRouter,
} from "../../../editor/messageRouter";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

const mockRefine = jest.fn();
const mockCancelRefine = jest.fn();
const mockExplain = jest.fn();
const mockStop = jest.fn();
const mockFollowup = jest.fn();
const mockImageAsk = jest.fn();
const mockLoadPrompts = jest.fn();

jest.mock("../../../features/ai/refineHandler", () => ({
  handleAiRefineRequest: (...args: unknown[]) => mockRefine(...args),
  cancelAiRefineRequest: (...args: unknown[]) => mockCancelRefine(...args),
}));
jest.mock("../../../features/ai/explainHandler", () => ({
  handleAiExplainRequest: (...args: unknown[]) => mockExplain(...args),
  stopAiExplainRequest: (...args: unknown[]) => mockStop(...args),
  handleAiFollowupRequest: (...args: unknown[]) => mockFollowup(...args),
}));
jest.mock("../../../features/ai/imageAskHandler", () => ({
  handleImageAskRequest: (...args: unknown[]) => mockImageAsk(...args),
}));
jest.mock("../../../features/ai/prompts", () => ({
  loadQuickPrompts: (...args: unknown[]) => mockLoadPrompts(...args),
}));

const extensionContext = { subscriptions: [] };

function setup() {
  const router = makeRouter();
  plugin.register(
    router as unknown as MessageRouter,
    {
      extensionContext,
    } as unknown as HostPluginContext,
  );
  const ctx = buildTestContext();
  return { router, ctx: ctx as unknown as HandlerContext, test: ctx };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("aiHandler", () => {
  it("registers all seven AI message types", () => {
    const { router } = setup();

    expect([...router.handlers.keys()].sort()).toEqual(
      [
        MessageType.AI_REFINE,
        MessageType.AI_REFINE_CANCEL,
        MessageType.AI_EXPLAIN,
        MessageType.AI_EXPLAIN_STOP,
        MessageType.AI_EXPLAIN_FOLLOWUP,
        MessageType.GET_AI_PROMPTS,
        MessageType.IMAGE_ASK,
      ].sort(),
    );
  });

  it("AI_REFINE forwards the selection fields to the refine feature", async () => {
    const { router, ctx, test } = setup();

    await router.dispatch(
      MessageType.AI_REFINE,
      { mode: "rewrite", selectedText: "hi", from: 1, to: 3, promptText: "p" },
      ctx,
    );

    expect(mockRefine).toHaveBeenCalledWith(test.webview, {
      mode: "rewrite",
      selectedText: "hi",
      from: 1,
      to: 3,
      promptText: "p",
    });
  });

  it("AI_REFINE forwards the system prompt and document context", async () => {
    const { router, ctx, test } = setup();

    await router.dispatch(
      MessageType.AI_REFINE,
      {
        mode: "rewrite",
        selectedText: "hi",
        from: 1,
        to: 3,
        systemPromptText: "be terse",
        documentContent: "# Doc",
        documentTitle: "Doc",
      },
      ctx,
    );

    expect(mockRefine).toHaveBeenCalledWith(
      test.webview,
      expect.objectContaining({
        systemPromptText: "be terse",
        documentContent: "# Doc",
        documentTitle: "Doc",
      }),
    );
  });

  it("AI_REFINE forwards the request id so late replies can be matched", async () => {
    const { router, ctx, test } = setup();

    await router.dispatch(
      MessageType.AI_REFINE,
      { mode: "rewrite", selectedText: "hi", from: 1, to: 3, requestId: "r9" },
      ctx,
    );

    expect(mockRefine).toHaveBeenCalledWith(
      test.webview,
      expect.objectContaining({ requestId: "r9" }),
    );
  });

  it("AI_REFINE_CANCEL aborts the matching refine request", async () => {
    const { router, ctx } = setup();

    await router.dispatch(
      MessageType.AI_REFINE_CANCEL,
      { requestId: "r9" },
      ctx,
    );

    expect(mockCancelRefine).toHaveBeenCalledWith("r9");
  });

  it("AI_EXPLAIN forwards the document and extension context", async () => {
    const { router, ctx, test } = setup();

    await router.dispatch(
      MessageType.AI_EXPLAIN,
      { documentText: "# Doc", actionId: "summarize", promptName: "n" },
      ctx,
    );

    expect(mockExplain).toHaveBeenCalledWith(
      test.webview,
      { documentText: "# Doc", actionId: "summarize", promptName: "n" },
      extensionContext,
    );
  });

  it("AI_EXPLAIN_STOP stops the running explain request", async () => {
    const { router, ctx } = setup();

    await router.dispatch(MessageType.AI_EXPLAIN_STOP, {}, ctx);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it("AI_EXPLAIN_FOLLOWUP forwards the query and history", async () => {
    const { router, ctx, test } = setup();
    const history = [{ role: "user", content: "q1" }];

    await router.dispatch(
      MessageType.AI_EXPLAIN_FOLLOWUP,
      { query: "why?", history },
      ctx,
    );

    expect(mockFollowup).toHaveBeenCalledWith(test.webview, {
      query: "why?",
      history,
    });
  });

  it("AI_EXPLAIN_FOLLOWUP defaults history to an empty list", async () => {
    const { router, ctx, test } = setup();

    await router.dispatch(MessageType.AI_EXPLAIN_FOLLOWUP, { query: "q" }, ctx);

    expect(mockFollowup).toHaveBeenCalledWith(test.webview, {
      query: "q",
      history: [],
    });
  });

  it("GET_AI_PROMPTS replies with AI_PROMPTS", async () => {
    const { router, ctx, test } = setup();
    mockLoadPrompts.mockResolvedValue([{ name: "Fix" }]);

    await router.dispatch(MessageType.GET_AI_PROMPTS, {}, ctx);

    expect(mockLoadPrompts).toHaveBeenCalledWith(extensionContext);
    expect(test.sent).toEqual([
      { type: MessageType.AI_PROMPTS, prompts: [{ name: "Fix" }] },
    ]);
  });

  it("GET_AI_PROMPTS leaves out disabled prompts", async () => {
    const { router, ctx, test } = setup();
    mockLoadPrompts.mockResolvedValue([
      { name: "On" },
      { name: "Off", enabled: false },
    ]);

    await router.dispatch(MessageType.GET_AI_PROMPTS, {}, ctx);

    expect(test.sent).toEqual([
      { type: MessageType.AI_PROMPTS, prompts: [{ name: "On" }] },
    ]);
  });

  it("IMAGE_ASK forwards the request and the active document", async () => {
    const { router, ctx, test } = setup();

    await router.dispatch(
      MessageType.IMAGE_ASK,
      {
        action: "describe",
        imageSrc: "a.png",
        imageAlt: "alt",
        customPrompt: "c",
      },
      ctx,
    );

    expect(mockImageAsk).toHaveBeenCalledWith(
      test.webview,
      {
        action: "describe",
        imageSrc: "a.png",
        imageAlt: "alt",
        customPrompt: "c",
      },
      test.document,
    );
  });
});
