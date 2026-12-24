/** @jest-environment jsdom */
/**
 * Host→webview messages owned by webview features (ADR 0002). Each feature
 * registers its own handler; core/messageHandler.ts no longer imports them.
 */
import {
  dispatchHostMessage,
  type HostMessageContext,
} from "../../webview/core/hostMessageRouter";
import { MessageType } from "../../shared/messageTypes";
import { installDialogPolyfill } from "../helpers/dialogPolyfill";
import "../../webview/features/deleteImpactDialog";
import "../../webview/features/aiRefineUI";
import "../../webview/features/image/clipboardHandling";
import "../../webview/features/gitSync/gitSyncFlow";

jest.mock("../../webview/core/inspectorHost", () => ({
  openInspector: jest.fn(),
  toggleInspector: jest.fn(),
  isInspectorOpen: jest.fn(() => false),
}));

installDialogPolyfill();

function makeCtx(): HostMessageContext & { posted: unknown[] } {
  const posted: unknown[] = [];
  return {
    posted,
    getEditor: () => null,
    vscode: { postMessage: (m: unknown) => posted.push(m) },
    getCurrentFrontmatter: () => null,
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("feature-owned host messages", () => {
  it("OPEN_DELETE_IMPACT_DIALOG opens the dialog for the deleted path", () => {
    dispatchHostMessage(
      {
        type: MessageType.OPEN_DELETE_IMPACT_DIALOG,
        deletedPath: "notes/old.md",
        affected: [
          { sourcePath: "a.md", lineNumber: 1, context: "[old](old.md)" },
        ],
      },
      makeCtx(),
    );
    expect(document.querySelector(".ui-dialog")?.textContent).toContain(
      "notes/old.md",
    );
  });

  it("OPEN_GIT_SYNC_DIALOG opens the Save to Git dialog", () => {
    dispatchHostMessage({ type: MessageType.OPEN_GIT_SYNC_DIALOG }, makeCtx());
    expect(document.querySelector(".ui-dialog .ui-field input")).not.toBeNull();
  });

  it.each([MessageType.AI_REFINE_RESULT, MessageType.TABLE_NAMES_RESULT])(
    "%s has a registered feature handler",
    (type) => {
      expect(dispatchHostMessage({ type, names: [] }, makeCtx())).toBe(true);
    },
  );
});
