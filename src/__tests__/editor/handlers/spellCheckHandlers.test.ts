/**
 * Tests for spellCheckHandlers.ts — covers handleSpellCheckRequest.
 */

import { registerSpellCheckHandlers } from "../../../editor/handlers/spellCheckHandlers";
import { MessageType } from "../../../shared/messageTypes";
import { workspace } from "vscode";

jest.mock("../../../features/spellcheck/spellChecker", () => ({
  checkSegments: jest
    .fn()
    .mockResolvedValue([{ from: 0, to: 4, word: "wrng" }]),
  addWordToSpeller: jest.fn().mockResolvedValue(undefined),
  ignoreWordForSession: jest.fn(),
}));

import {
  checkSegments,
  addWordToSpeller,
  ignoreWordForSession,
} from "../../../features/spellcheck/spellChecker";

function makeRouter() {
  const handlers = new Map<
    string,
    (msg: unknown, ctx: unknown) => Promise<void>
  >();
  return {
    register: (
      type: string,
      handler: (msg: unknown, ctx: unknown) => Promise<void>,
    ) => {
      handlers.set(type, handler);
    },
    dispatch: async (type: string, msg: unknown, ctx: unknown) => {
      const h = handlers.get(type);
      if (h) await h(msg, ctx);
    },
    handlers,
  };
}

function makeCtx(postMessage = jest.fn()) {
  return { webview: { postMessage } };
}

function mockSpellCheckEnabled(enabled: boolean) {
  (workspace.getConfiguration as jest.Mock).mockReturnValueOnce({
    get: jest.fn((_key: string, def: unknown) =>
      _key === "spellCheck.enabled" ? enabled : def,
    ),
  });
}

function mockConfigWithDictionary(userDictionary: string[] = []) {
  const updateMock = jest.fn().mockResolvedValue(undefined);
  (workspace.getConfiguration as jest.Mock).mockReturnValue({
    get: jest.fn((key: string, def: unknown) => {
      if (key === "spellCheck.enabled") return true;
      if (key === "spellCheck.userDictionary") return userDictionary;
      return def;
    }),
    update: updateMock,
  });
  return updateMock;
}

describe("registerSpellCheckHandlers", () => {
  it("registers SPELL_CHECK_REQUEST handler", () => {
    const router = makeRouter();
    registerSpellCheckHandlers(router as never);
    expect(router.handlers.has(MessageType.SPELL_CHECK_REQUEST)).toBe(true);
  });

  it("registers SPELL_CHECK_IGNORE_WORD handler", () => {
    const router = makeRouter();
    registerSpellCheckHandlers(router as never);
    expect(router.handlers.has(MessageType.SPELL_CHECK_IGNORE_WORD)).toBe(true);
  });

  it("registers SPELL_CHECK_ADD_WORD handler", () => {
    const router = makeRouter();
    registerSpellCheckHandlers(router as never);
    expect(router.handlers.has(MessageType.SPELL_CHECK_ADD_WORD)).toBe(true);
  });
});

describe("handleSpellCheckRequest", () => {
  it("posts empty errors array when spell check is disabled", async () => {
    const router = makeRouter();
    registerSpellCheckHandlers(router as never);
    const postMessage = jest.fn();
    mockSpellCheckEnabled(false);

    await router.dispatch(
      MessageType.SPELL_CHECK_REQUEST,
      { type: MessageType.SPELL_CHECK_REQUEST, segments: [] },
      makeCtx(postMessage),
    );

    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.SPELL_CHECK_RESULTS,
        errors: [],
      }),
    );
    expect(checkSegments).not.toHaveBeenCalled();
  });

  it("calls checkSegments and posts errors when enabled", async () => {
    const router = makeRouter();
    registerSpellCheckHandlers(router as never);
    const postMessage = jest.fn();
    mockSpellCheckEnabled(true);

    await router.dispatch(
      MessageType.SPELL_CHECK_REQUEST,
      {
        type: MessageType.SPELL_CHECK_REQUEST,
        segments: [{ text: "wrng word", startPos: 0 }],
      },
      makeCtx(postMessage),
    );

    expect(checkSegments).toHaveBeenCalled();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.SPELL_CHECK_RESULTS,
      }),
    );
  });

  it("passes the user's ignore rules from settings to checkSegments", async () => {
    const router = makeRouter();
    registerSpellCheckHandlers(router as never);
    (workspace.getConfiguration as jest.Mock).mockReturnValueOnce({
      get: jest.fn((key: string, def: unknown) => {
        if (key === "spellCheck.enabled") return true;
        if (key === "spellCheck.ignoreRules.camelCase") return false;
        if (key === "spellCheck.ignoreRules.wordsWithDigits") return false;
        if (key === "spellCheck.ignoreRules.allCaps") return false;
        return def;
      }),
    });

    await router.dispatch(
      MessageType.SPELL_CHECK_REQUEST,
      { type: MessageType.SPELL_CHECK_REQUEST, segments: [] },
      makeCtx(),
    );

    expect(checkSegments).toHaveBeenLastCalledWith([], {
      camelCase: false,
      wordsWithDigits: false,
      allCaps: false,
    });
  });

  it("posts empty errors when checkSegments throws", async () => {
    (checkSegments as jest.Mock).mockRejectedValueOnce(new Error("dict fail"));
    const router = makeRouter();
    registerSpellCheckHandlers(router as never);
    const postMessage = jest.fn();
    mockSpellCheckEnabled(true);

    await router.dispatch(
      MessageType.SPELL_CHECK_REQUEST,
      { type: MessageType.SPELL_CHECK_REQUEST, segments: [] },
      makeCtx(postMessage),
    );

    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.SPELL_CHECK_RESULTS,
        errors: [],
      }),
    );
  });
});

describe("handleIgnoreWord", () => {
  it("calls ignoreWordForSession with the word", async () => {
    const router = makeRouter();
    registerSpellCheckHandlers(router as never);

    await router.dispatch(
      MessageType.SPELL_CHECK_IGNORE_WORD,
      { type: MessageType.SPELL_CHECK_IGNORE_WORD, word: "colour" },
      makeCtx(),
    );

    expect(ignoreWordForSession).toHaveBeenCalledWith("colour");
  });

  it("does nothing when word is missing", async () => {
    const router = makeRouter();
    registerSpellCheckHandlers(router as never);

    await router.dispatch(
      MessageType.SPELL_CHECK_IGNORE_WORD,
      { type: MessageType.SPELL_CHECK_IGNORE_WORD },
      makeCtx(),
    );

    expect(ignoreWordForSession).not.toHaveBeenCalled();
  });
});

describe("handleAddWord", () => {
  it("calls addWordToSpeller and persists to settings", async () => {
    const updateMock = mockConfigWithDictionary([]);
    const router = makeRouter();
    registerSpellCheckHandlers(router as never);

    await router.dispatch(
      MessageType.SPELL_CHECK_ADD_WORD,
      { type: MessageType.SPELL_CHECK_ADD_WORD, word: "refactor" },
      makeCtx(),
    );

    expect(addWordToSpeller).toHaveBeenCalledWith("refactor");
    expect(updateMock).toHaveBeenCalledWith(
      "spellCheck.userDictionary",
      ["refactor"],
      expect.anything(),
    );
  });

  it("does not duplicate a word already in the dictionary", async () => {
    const updateMock = mockConfigWithDictionary(["refactor"]);
    const router = makeRouter();
    registerSpellCheckHandlers(router as never);

    await router.dispatch(
      MessageType.SPELL_CHECK_ADD_WORD,
      { type: MessageType.SPELL_CHECK_ADD_WORD, word: "refactor" },
      makeCtx(),
    );

    expect(addWordToSpeller).toHaveBeenCalledWith("refactor");
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("does nothing when word is missing", async () => {
    const router = makeRouter();
    registerSpellCheckHandlers(router as never);

    await router.dispatch(
      MessageType.SPELL_CHECK_ADD_WORD,
      { type: MessageType.SPELL_CHECK_ADD_WORD },
      makeCtx(),
    );

    expect(addWordToSpeller).not.toHaveBeenCalled();
  });
});
