/** @jest-environment node */
import { plugin } from "../../../editor/handlers/editorContextHandler";
import { MessageType } from "../../../shared/messageTypes";
import { makeRouter } from "../../helpers/testProviderContext";

jest.mock("../../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));

describe("editorContextHandler", () => {
  it("registers the changed and cleared messages", () => {
    const router = makeRouter();
    plugin.register(router as never, {} as never);
    expect(router.handlers.has(MessageType.EDITOR_CONTEXT_CHANGED)).toBe(true);
    expect(router.handlers.has(MessageType.EDITOR_CONTEXT_CLEARED)).toBe(true);
  });
});
