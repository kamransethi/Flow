/** @jest-environment jsdom */
/**
 * Spec 129: a Refine handed to the host agent leaves the document as
 * it is and shows where the answer went, then clears itself.
 */
import type { Editor } from "@tiptap/core";
import {
  AI_REFINE_NOTICE_MS,
  dismissAiRefineStatus,
  getAiRefineState,
  handleAiRefineResult,
  initAiRefineUI,
  requestAiRefine,
} from "../../webview/features/aiRefineUI";
import { MessageType } from "../../shared/messageTypes";

const posted: Array<Record<string, unknown>> = [];
const NOTICE =
  "No agent chat found. The prompt is on the clipboard; paste it into your agent.";

function makeEditor() {
  const insertContentAt = jest.fn();
  const editor = {
    chain: () => ({ focus: () => ({ insertContentAt }) }),
    state: { doc: { content: { size: 100 } } },
  } as unknown as Editor;
  return { editor, insertContentAt };
}

beforeEach(() => {
  jest.useFakeTimers();
  posted.length = 0;
  document.body.innerHTML = "";
  initAiRefineUI({
    postMessage: (m: Record<string, unknown>) => posted.push(m),
  });
  dismissAiRefineStatus();
});
afterEach(() => jest.useRealTimers());

it("shows the hand-off notice, does not touch the document, and clears", () => {
  const { editor, insertContentAt } = makeEditor();
  requestAiRefine("rephrase", "Text", 1, 5);
  const requestId = posted.find((m) => m.type === MessageType.AI_REFINE)
    ?.requestId as string;

  handleAiRefineResult(editor, {
    success: true,
    handedOff: true,
    notice: NOTICE,
    from: 1,
    to: 5,
    requestId,
  });

  expect(insertContentAt).not.toHaveBeenCalled();
  expect(getAiRefineState()).toEqual({ kind: "notice", message: NOTICE });
  const status = document.querySelector(".ai-refine-status");
  expect(status?.textContent).toContain(NOTICE);
  expect(status?.querySelector('[role="status"]')).not.toBeNull();

  jest.advanceTimersByTime(AI_REFINE_NOTICE_MS);
  expect(getAiRefineState().kind).toBe("idle");
  expect(document.querySelector(".ai-refine-status")).toBeNull();
});
