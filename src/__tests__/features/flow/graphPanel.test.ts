/**
 * Tests for pure factory functions in features/flow/graphPanel.ts.
 */

jest.mock("../../../core/eventBus", () => ({
  eventBus: { on: jest.fn(), fire: jest.fn() },
}));
jest.mock("../../../core/activeWebview", () => ({
  onDidActiveDocumentChange: jest.fn(),
  onEditorFocused: jest.fn(),
}));
jest.mock("../../../features/flow/graphProjection", () => ({
  buildScopedGraphPayload: jest.fn(),
}));

import {
  __resetGraphPanelForTests,
  createGraphInitMessage,
  createGraphUpdateMessage,
  createGraphErrorMessage,
} from "../../../features/flow/graphPanel";
import type { GraphContractPayload } from "../../../shared/messageTypes";

function makePayload(extra?: Record<string, unknown>): GraphContractPayload {
  return {
    nodes: [],
    links: [],
    style: {} as never,
    groups: [],
    nodeTypeFilters: {},
    ...extra,
  } as unknown as GraphContractPayload;
}

describe("__resetGraphPanelForTests", () => {
  it("runs without throwing", () => {
    expect(() => __resetGraphPanelForTests()).not.toThrow();
  });
});

describe("createGraphInitMessage", () => {
  it("returns message with type graph.init", () => {
    const payload = makePayload();
    const msg = createGraphInitMessage(payload);
    expect(msg.type).toBe("graph.init");
    expect(msg.payload).toBe(payload);
  });
});

describe("createGraphUpdateMessage", () => {
  it("returns message with type graph.update", () => {
    const payload = makePayload();
    const msg = createGraphUpdateMessage(payload);
    expect(msg.type).toBe("graph.update");
    expect(msg.payload).toBe(payload);
  });
});

describe("createGraphErrorMessage", () => {
  it("returns message with type graph.error and the given message", () => {
    const msg = createGraphErrorMessage("Something went wrong");
    expect(msg.type).toBe("graph.error");
    expect((msg.payload as { message: string }).message).toBe(
      "Something went wrong",
    );
  });

  it("sets recoverable=true on the error payload", () => {
    const msg = createGraphErrorMessage("err");
    expect((msg.payload as { recoverable: boolean }).recoverable).toBe(true);
  });
});
