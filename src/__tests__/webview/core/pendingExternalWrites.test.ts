import { MessageType } from "../../../shared/messageTypes";
import {
  flushAllPending,
  hasDirtyExternalDrafts,
  hasPendingFlushes,
  registerPendingFlush,
  resetExternalDraftsForTests,
  saveAllExternalDrafts,
  saveExternalDraft,
  stageExternalDraft,
  subscribeExternalDraft,
  unregisterExternalDraft,
  unregisterPendingFlush,
} from "../../../webview/core/pendingExternalWrites";

describe("pendingExternalWrites", () => {
  beforeEach(() => resetExternalDraftsForTests());

  it("retains the legacy flush registration behavior", async () => {
    const flushA = jest.fn();
    const flushB = jest.fn();
    registerPendingFlush("a", flushA);
    registerPendingFlush("b", flushB);

    expect(hasPendingFlushes()).toBe(true);
    await flushAllPending();

    expect(flushA).toHaveBeenCalledTimes(1);
    expect(flushB).toHaveBeenCalledTimes(1);
    expect(hasPendingFlushes()).toBe(true);
  });

  it("unregisters a legacy flush without invoking it", async () => {
    const flush = jest.fn();
    registerPendingFlush("c", flush);
    unregisterPendingFlush("c");
    await flushAllPending();
    expect(flush).not.toHaveBeenCalled();
  });

  it("saves one text draft and clears it only after host acknowledgement", async () => {
    const events: CustomEvent[] = [];
    window.addEventListener("linkedContent:writeFile", (event) => {
      events.push(event as CustomEvent);
    });
    const states: string[] = [];
    stageExternalDraft("block-1", {
      filePath: "./diagram.bpmn",
      payload: { kind: "text", content: "<bpmn/>" },
      revision: "rev-1",
    });
    subscribeExternalDraft("block-1", (draft) => states.push(draft.state));

    const saving = saveExternalDraft("block-1");
    expect(events).toHaveLength(1);
    expect(events[0].detail).toEqual(
      expect.objectContaining({
        filePath: "./diagram.bpmn",
        content: "<bpmn/>",
        expectedRevision: "rev-1",
      }),
    );
    expect(hasDirtyExternalDrafts()).toBe(true);

    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_WRITE_RESULT,
          filePath: "./diagram.bpmn",
          requestId: events[0].detail.requestId,
          status: "ok",
          revision: "rev-2",
        },
      }),
    );

    await expect(saving).resolves.toEqual({ status: "ok" });
    expect(states).toContain("saving");
    expect(states.at(-1)).toBe("clean");
    expect(hasDirtyExternalDrafts()).toBe(false);
  });

  it("keeps a failed or conflicting draft dirty", async () => {
    const events: CustomEvent[] = [];
    window.addEventListener("linkedContent:writeFile", (event) => {
      events.push(event as CustomEvent);
    });
    stageExternalDraft("block-2", {
      filePath: "./plan.dmn",
      payload: { kind: "text", content: "<dmn/>" },
      revision: "old",
    });

    const saving = saveExternalDraft("block-2");
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_WRITE_RESULT,
          filePath: "./plan.dmn",
          requestId: events[0].detail.requestId,
          status: "conflict",
          revision: "new",
        },
      }),
    );

    await expect(saving).resolves.toEqual({ status: "conflict" });
    expect(hasDirtyExternalDrafts()).toBe(true);
  });

  it("routes xlsx drafts through the binary write event", async () => {
    const events: CustomEvent[] = [];
    window.addEventListener("linkedContent:writeXlsx", (event) => {
      events.push(event as CustomEvent);
    });
    stageExternalDraft("sheet-1", {
      filePath: "./budget.xlsx",
      payload: { kind: "binary", base64: "bytes" },
    });

    const saving = saveExternalDraft("sheet-1");
    expect(events[0].detail.icBase64).toBe("bytes");
    window.dispatchEvent(
      new MessageEvent("message", {
        data: {
          type: MessageType.LINKED_FILE_WRITE_RESULT,
          filePath: "./budget.xlsx",
          requestId: events[0].detail.requestId,
          status: "ok",
          revision: "xlsx-rev",
        },
      }),
    );

    await expect(saving).resolves.toEqual({ status: "ok" });
  });

  it("reports every failed filename from saveAll and leaves them dirty", async () => {
    const events: CustomEvent[] = [];
    window.addEventListener("linkedContent:writeFile", (event) => {
      events.push(event as CustomEvent);
    });
    stageExternalDraft("one", {
      filePath: "./one.bpmn",
      payload: { kind: "text", content: "one" },
    });
    stageExternalDraft("two", {
      filePath: "./two.dmn",
      payload: { kind: "text", content: "two" },
    });

    const saving = saveAllExternalDrafts();
    for (const event of events) {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: MessageType.LINKED_FILE_WRITE_RESULT,
            filePath: event.detail.filePath,
            requestId: event.detail.requestId,
            status: event.detail.filePath.includes("one") ? "ok" : "error",
            revision: "next",
            message: "disk full",
          },
        }),
      );
    }

    await expect(saving).resolves.toEqual({
      saved: ["./one.bpmn"],
      failed: ["./two.dmn"],
    });
    expect(hasDirtyExternalDrafts()).toBe(true);
    unregisterExternalDraft("two");
    expect(hasDirtyExternalDrafts()).toBe(false);
  });

  it("does not write divergent drafts that target the same sidecar", async () => {
    const writes = jest.fn();
    window.addEventListener("linkedContent:writeFile", writes);
    stageExternalDraft("first-copy", {
      filePath: "./shared.bpmn",
      payload: { kind: "text", content: "first" },
    });
    stageExternalDraft("second-copy", {
      filePath: "./shared.bpmn",
      payload: { kind: "text", content: "second" },
    });

    await expect(saveAllExternalDrafts()).resolves.toEqual({
      saved: [],
      failed: ["./shared.bpmn"],
    });
    expect(writes).not.toHaveBeenCalled();
  });
});
