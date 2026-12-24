import { MessageType } from "../../../shared/messageTypes";
import {
  handleOpenflowCanvasMessage,
  type OpenflowCanvasSink,
} from "../../../editor/handlers/openflowCanvasHandler";

function makeSink() {
  return {
    ready: jest.fn(),
    changed: jest.fn(),
    agentResult: jest.fn(),
    agentHello: jest.fn(),
    applyToNote: jest.fn(),
  } satisfies OpenflowCanvasSink;
}

describe("handleOpenflowCanvasMessage", () => {
  it("routes ready, changed, result and hello to the sink", () => {
    const sink = makeSink();
    expect(
      handleOpenflowCanvasMessage({ type: MessageType.OFK_CANVAS_READY }, sink),
    ).toBe(true);
    handleOpenflowCanvasMessage(
      { type: MessageType.OFK_CANVAS_CHANGED, text: "{}" },
      sink,
    );
    const result = { id: "1", ok: true, output: 3 };
    handleOpenflowCanvasMessage(
      { type: MessageType.OFK_CANVAS_AGENT_RESULT, result },
      sink,
    );
    handleOpenflowCanvasMessage(
      { type: MessageType.OFK_CANVAS_AGENT_HELLO, document: { name: "a" } },
      sink,
    );
    handleOpenflowCanvasMessage(
      { type: MessageType.OFK_CANVAS_APPLY_TO_NOTE },
      sink,
    );
    expect(sink.ready).toHaveBeenCalledTimes(1);
    expect(sink.changed).toHaveBeenCalledWith("{}");
    expect(sink.agentResult).toHaveBeenCalledWith(result);
    expect(sink.agentHello).toHaveBeenCalledWith({ name: "a" });
    expect(sink.applyToNote).toHaveBeenCalledTimes(1);
  });

  it("drops malformed payloads and ignores foreign messages", () => {
    const sink = makeSink();
    handleOpenflowCanvasMessage(
      { type: MessageType.OFK_CANVAS_CHANGED, text: 5 },
      sink,
    );
    handleOpenflowCanvasMessage(
      { type: MessageType.OFK_CANVAS_AGENT_RESULT, result: { id: 1 } },
      sink,
    );
    expect(sink.changed).not.toHaveBeenCalled();
    expect(sink.agentResult).not.toHaveBeenCalled();
    expect(handleOpenflowCanvasMessage({ type: "other" }, sink)).toBe(false);
    expect(handleOpenflowCanvasMessage(null, sink)).toBe(false);
  });
});
