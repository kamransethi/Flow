/** @jest-environment jsdom */
/**
 * AI refine inline status state machine (E-25): idle -> running -> error /
 * cancelled. Before the fix failures were only console.error'd, there was no
 * Stop, and the loading text exposed the internal `custom:<prompt>` mode.
 */
import type { Editor } from "@tiptap/core";
import { MessageType } from "../../shared/messageTypes";
import { AI_DISABLED_MESSAGE } from "../../shared/aiAvailability";
import {
  cancelAiRefine,
  dismissAiRefineStatus,
  getAiRefineState,
  handleAiRefineResult,
  initAiRefineUI,
  requestAiRefine,
} from "../../webview/features/aiRefineUI";

const posted: Array<Record<string, unknown>> = [];

function makeEditor() {
  const run = jest.fn();
  const insertContentAt = jest.fn(() => ({ run }));
  const chain = {
    focus: () => chain,
    insertContentAt,
  };
  const editor = {
    chain: () => chain,
    state: {
      doc: {
        content: { size: 100 },
        resolve: () => ({ depth: 0, node: () => ({ type: { name: "doc" } }) }),
      },
    },
  } as unknown as Editor;
  return { editor, insertContentAt, run };
}

function lastRequestId(): string {
  const req = [...posted]
    .reverse()
    .find((m) => m.type === MessageType.AI_REFINE);
  return req?.requestId as string;
}

function status(): HTMLElement | null {
  return document.querySelector(".ai-refine-status");
}

function button(label: string): HTMLButtonElement {
  const btn = Array.from(
    document.querySelectorAll<HTMLButtonElement>(".ai-refine-status button"),
  ).find((b) => b.textContent?.includes(label));
  if (!btn) throw new Error(`No "${label}" button`);
  return btn;
}

beforeEach(() => {
  posted.length = 0;
  document.body.innerHTML = "";
  initAiRefineUI({
    postMessage: (m: Record<string, unknown>) => posted.push(m),
  });
  dismissAiRefineStatus();
});

describe("aiRefineUI state machine", () => {
  it("starts idle with nothing on screen", () => {
    expect(getAiRefineState().kind).toBe("idle");
    expect(status()).toBeNull();
  });

  it("running: shows a readable label, inline progress and Stop, never the internal mode", () => {
    requestAiRefine("custom:make it secret-sauce", "text", 1, 5);

    expect(getAiRefineState().kind).toBe("running");
    const el = status();
    expect(el?.textContent).toContain("Refining selection");
    expect(el?.textContent).not.toContain("custom:");
    expect(el?.textContent).not.toContain("secret-sauce");
    expect(el?.querySelector(".ui-inline-progress")).not.toBeNull();
    expect(button("Stop")).toBeTruthy();
  });

  it("running: sends the request with an id", () => {
    requestAiRefine("shorten", "text", 1, 5);
    expect(posted[0]).toMatchObject({
      type: MessageType.AI_REFINE,
      mode: "shorten",
      requestId: expect.any(String),
    });
  });

  it("success applies the text and returns to idle", () => {
    const { editor, insertContentAt } = makeEditor();
    requestAiRefine("shorten", "text", 1, 5);

    handleAiRefineResult(editor, {
      success: true,
      refinedText: "short",
      from: 1,
      to: 5,
      requestId: lastRequestId(),
    });

    expect(insertContentAt).toHaveBeenCalledTimes(1);
    expect(getAiRefineState().kind).toBe("idle");
    expect(status()).toBeNull();
  });

  it("error: shows the reason with Retry and leaves the document untouched", () => {
    const { editor, insertContentAt } = makeEditor();
    requestAiRefine("shorten", "text", 1, 5);

    handleAiRefineResult(editor, {
      success: false,
      error: "Rate limit reached",
      from: 1,
      to: 5,
      requestId: lastRequestId(),
    });

    expect(insertContentAt).not.toHaveBeenCalled();
    expect(getAiRefineState()).toMatchObject({
      kind: "error",
      message: "Rate limit reached",
    });
    expect(status()?.querySelector(".ui-inline-error")).not.toBeNull();
    expect(status()?.textContent).toContain("Couldn't refine the text.");
    expect(status()?.textContent).toContain("Rate limit reached");
    expect(button("Retry")).toBeTruthy();
    expect(button("Dismiss")).toBeTruthy();
    expect(status()?.querySelector(".ui-inline-progress")).toBeNull();
  });

  it("error: the host's AI-disabled reply shows inline with only Retry and Dismiss", () => {
    const { editor, insertContentAt } = makeEditor();
    requestAiRefine("shorten", "text", 1, 5);

    handleAiRefineResult(editor, {
      success: false,
      error: AI_DISABLED_MESSAGE,
      from: 1,
      to: 5,
      requestId: lastRequestId(),
    });

    expect(insertContentAt).not.toHaveBeenCalled();
    expect(status()?.querySelector(".ui-inline-error")).not.toBeNull();
    expect(status()?.textContent).toContain(AI_DISABLED_MESSAGE);
    const labels = Array.from(
      document.querySelectorAll<HTMLButtonElement>(".ai-refine-status button"),
    ).map((b) => b.textContent?.trim() || b.getAttribute("aria-label"));
    expect(labels.every((l) => /Retry|Dismiss/.test(l ?? ""))).toBe(true);
  });

  it("error: an empty successful reply is reported, not silently dropped", () => {
    const { editor, insertContentAt } = makeEditor();
    requestAiRefine("shorten", "text", 1, 5);

    handleAiRefineResult(editor, {
      success: true,
      refinedText: "",
      from: 1,
      to: 5,
      requestId: lastRequestId(),
    });

    expect(insertContentAt).not.toHaveBeenCalled();
    expect(getAiRefineState().kind).toBe("error");
  });

  it("Retry re-sends the same request with a fresh id and goes back to running", () => {
    const { editor } = makeEditor();
    requestAiRefine("shorten", "text", 1, 5, { promptText: "p" });
    const firstId = lastRequestId();
    handleAiRefineResult(editor, {
      success: false,
      error: "boom",
      from: 1,
      to: 5,
      requestId: firstId,
    });

    button("Retry").click();

    const requests = posted.filter((m) => m.type === MessageType.AI_REFINE);
    expect(requests).toHaveLength(2);
    expect(requests[1]).toMatchObject({
      mode: "shorten",
      selectedText: "text",
      from: 1,
      to: 5,
      promptText: "p",
    });
    expect(requests[1].requestId).not.toBe(firstId);
    expect(getAiRefineState().kind).toBe("running");
  });

  it("cancelled: Stop tells the host to abort and clears the status", () => {
    requestAiRefine("shorten", "text", 1, 5);
    const id = lastRequestId();

    button("Stop").click();

    expect(getAiRefineState().kind).toBe("cancelled");
    expect(status()).toBeNull();
    expect(posted).toContainEqual({
      type: MessageType.AI_REFINE_CANCEL,
      requestId: id,
    });
  });

  it("cancelled: a late reply is ignored and the document is untouched", () => {
    const { editor, insertContentAt } = makeEditor();
    requestAiRefine("shorten", "text", 1, 5);
    const id = lastRequestId();
    cancelAiRefine();

    handleAiRefineResult(editor, {
      success: true,
      refinedText: "late",
      from: 1,
      to: 5,
      requestId: id,
    });

    expect(insertContentAt).not.toHaveBeenCalled();
    expect(getAiRefineState().kind).toBe("cancelled");
    expect(status()).toBeNull();
  });

  it("ignores a reply that belongs to an earlier request", () => {
    const { editor, insertContentAt } = makeEditor();
    requestAiRefine("shorten", "text", 1, 5);
    const oldId = lastRequestId();
    cancelAiRefine();
    requestAiRefine("shorten", "text", 1, 5);

    handleAiRefineResult(editor, {
      success: true,
      refinedText: "stale",
      from: 1,
      to: 5,
      requestId: oldId,
    });

    expect(insertContentAt).not.toHaveBeenCalled();
    expect(getAiRefineState().kind).toBe("running");
  });

  it("cancel while idle sends nothing", () => {
    cancelAiRefine();
    expect(posted).toHaveLength(0);
    expect(getAiRefineState().kind).toBe("idle");
  });

  it("dismissing an error returns to idle", () => {
    const { editor } = makeEditor();
    requestAiRefine("shorten", "text", 1, 5);
    handleAiRefineResult(editor, {
      success: false,
      error: "boom",
      from: 1,
      to: 5,
      requestId: lastRequestId(),
    });

    dismissAiRefineStatus();

    expect(getAiRefineState().kind).toBe("idle");
    expect(status()).toBeNull();
  });
});
