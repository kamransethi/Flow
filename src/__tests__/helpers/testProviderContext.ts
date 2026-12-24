/**
 * Reusable test fixture for handler unit tests.
 *
 * Provides:
 *   - buildTestContext(overrides?) — minimal HandlerContext with captured postMessage
 *   - makeRouter()                 — lightweight router stub that captures handlers
 *
 * Usage:
 *   const ctx = buildTestContext();
 *   await myHandler({ type: 'FOO' }, ctx);
 *   expect(ctx.sent).toEqual([{ type: 'FOO_RESULT', ... }]);
 */

import type { HandlerContext } from "../../editor/messageRouter";
import { Uri } from "../../__mocks__/vscode";

/** HandlerContext extended with test helpers. */
export interface TestContext extends HandlerContext {
  /** All messages posted to the webview in order. */
  sent: unknown[];
  /** The jest.fn() used as webview.postMessage — useful for toHaveBeenCalledWith. */
  postMessage: jest.Mock;
}

/**
 * Build a minimal HandlerContext suitable for unit tests.
 *
 * @param overrides — Optional partial overrides for any field.
 */
export function buildTestContext(
  overrides?: Partial<HandlerContext>,
): TestContext {
  const sent: unknown[] = [];
  const postMessage = jest.fn((msg: unknown) => {
    sent.push(msg);
  });

  const defaultDocument: HandlerContext["document"] = {
    uri: Uri.file("/workspace/test.md") as any,
    getText: jest.fn(() => "# Test\n\nContent"),
    languageId: "markdown",
    fileName: "/workspace/test.md",
    lineCount: 3,
    lineAt: jest.fn((line: number) => ({ text: "", lineNumber: line })),
    positionAt: jest.fn((offset: number) => ({ line: 0, character: offset })),
    scheme: "file",
  } as any;

  const defaultWebview: HandlerContext["webview"] = {
    postMessage,
    asWebviewUri: jest.fn((uri: unknown) => uri),
    cspSource: "vscode-webview:",
  } as any;

  // Typed wrapper so the generic signature is satisfied
  const getConfig: HandlerContext["getConfig"] =
    overrides?.getConfig ??
    (<T>(_key: string, defaultValue: T): T => defaultValue);

  const createLlmProvider: HandlerContext["createLlmProvider"] =
    overrides?.createLlmProvider ?? (() => ({ generate: jest.fn() }) as any);

  return {
    document: overrides?.document ?? defaultDocument,
    webview: overrides?.webview ?? defaultWebview,
    getConfig,
    createLlmProvider,
    sent,
    postMessage,
  };
}

/** Lightweight router stub used in handler tests. */
export interface TestRouter {
  register(
    type: string,
    handler: (msg: unknown, ctx: unknown) => Promise<void> | void,
  ): void;
  dispatch(type: string, msg: unknown, ctx: unknown): Promise<void>;
  handlers: Map<string, (msg: unknown, ctx: unknown) => Promise<void> | void>;
}

export function makeRouter(): TestRouter {
  const handlers = new Map<
    string,
    (msg: unknown, ctx: unknown) => Promise<void> | void
  >();
  return {
    register(
      type: string,
      handler: (msg: unknown, ctx: unknown) => Promise<void> | void,
    ) {
      handlers.set(type, handler);
    },
    async dispatch(type: string, msg: unknown, ctx: unknown) {
      const h = handlers.get(type);
      if (h) await h(msg, ctx);
    },
    handlers,
  };
}
