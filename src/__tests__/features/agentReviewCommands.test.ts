/** @jest-environment node */

/**
 * Spec 142, AC 12, 13: host side of the agent review — the snapshot
 * documents behind "Open diff", the "Revert agent change" command, and the
 * EXTERNAL_CHANGE_SNAPSHOT / GET_REVIEW_SOURCE handlers.
 */

import { noteAgentHandoff } from "../../services/agentActivity";
import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import {
  REVERT_AGENT_CHANGE_COMMAND,
  createSnapshotContentProvider,
  registerAgentReview,
  revertAgentChange,
} from "../../features/agentReviewCommands";
import {
  setActiveDocumentUri,
  setActiveWebviewPanel,
} from "../../core/activeWebview";
import {
  clearAgentSnapshots,
  plugin,
} from "../../editor/handlers/agentReviewHandler";
import { getSnapshot, snapshotUri } from "../../services/agentReviewSnapshots";
import { resetHostAgentCache } from "../../services/hostAgent";
import { buildTestContext, makeRouter } from "../helpers/testProviderContext";

const registerProvider = jest.fn(() => ({ dispose: jest.fn() }));
Object.assign(vscode.workspace, {
  registerTextDocumentContentProvider: registerProvider,
});

function panelWith(postMessage: jest.Mock): vscode.WebviewPanel {
  return { webview: { postMessage } } as unknown as vscode.WebviewPanel;
}

afterEach(() => {
  setActiveWebviewPanel(undefined);
  clearAgentSnapshots();
  jest.clearAllMocks();
});

describe("agent review host handlers", () => {
  it("keeps the snapshot and the agent's content of the sending document", async () => {
    const router = makeRouter();
    plugin.register(router as never, undefined as never);
    const ctx = buildTestContext();
    await router.dispatch(
      MessageType.EXTERNAL_CHANGE_SNAPSHOT,
      {
        type: MessageType.EXTERNAL_CHANGE_SNAPSHOT,
        snapshot: "A\n",
        agentContent: "B\n",
      },
      ctx,
    );
    expect(getSnapshot(ctx.document.uri)).toEqual({
      snapshot: "A\n",
      agentContent: "B\n",
    });
  });

  it("ignores a malformed snapshot", async () => {
    const router = makeRouter();
    plugin.register(router as never, undefined as never);
    const ctx = buildTestContext();
    await router.dispatch(
      MessageType.EXTERNAL_CHANGE_SNAPSHOT,
      { type: MessageType.EXTERNAL_CHANGE_SNAPSHOT, snapshot: 3 },
      ctx,
    );
    expect(getSnapshot(ctx.document.uri)).toBeUndefined();
  });

  it("answers GET_REVIEW_SOURCE with the host agent's name", async () => {
    resetHostAgentCache();
    (vscode.commands.getCommands as jest.Mock).mockResolvedValueOnce([
      "workbench.action.chat.open",
    ]);
    const router = makeRouter();
    plugin.register(router as never, undefined as never);
    const ctx = buildTestContext();
    noteAgentHandoff([ctx.document.uri.fsPath]);
    await router.dispatch(
      MessageType.GET_REVIEW_SOURCE,
      { type: MessageType.GET_REVIEW_SOURCE },
      ctx,
    );
    expect(ctx.sent).toEqual([
      { type: MessageType.REVIEW_SOURCE, agentName: "VS Code Chat" },
    ]);
  });

  it("answers null when the host has no agent", async () => {
    resetHostAgentCache();
    (vscode.commands.getCommands as jest.Mock).mockResolvedValueOnce([]);
    const router = makeRouter();
    plugin.register(router as never, undefined as never);
    const ctx = buildTestContext();
    await router.dispatch(
      MessageType.GET_REVIEW_SOURCE,
      { type: MessageType.GET_REVIEW_SOURCE },
      ctx,
    );
    expect(ctx.sent).toEqual([
      { type: MessageType.REVIEW_SOURCE, agentName: null },
    ]);
  });
});

describe("snapshot documents", () => {
  it("serve the snapshot of the document the URI points at", async () => {
    const router = makeRouter();
    plugin.register(router as never, undefined as never);
    const ctx = buildTestContext();
    await router.dispatch(
      MessageType.EXTERNAL_CHANGE_SNAPSHOT,
      {
        type: MessageType.EXTERNAL_CHANGE_SNAPSHOT,
        snapshot: "# Before\n",
        agentContent: "# After\n",
      },
      ctx,
    );
    const provider = createSnapshotContentProvider();
    const uri = snapshotUri(ctx.document.uri);
    const query = decodeURIComponent(String(uri).split("?")[1]);
    expect(
      provider.provideTextDocumentContent(
        { query } as vscode.Uri,
        {} as vscode.CancellationToken,
      ),
    ).toBe("# Before\n");
    provider.dispose();
  });

  it("registers the provider and the command", () => {
    const context = { subscriptions: [] } as unknown as vscode.ExtensionContext;
    registerAgentReview(context);
    expect(registerProvider).toHaveBeenCalledWith(
      "flow-agent-snapshot",
      expect.anything(),
    );
    expect(vscode.commands.registerCommand).toHaveBeenCalledWith(
      REVERT_AGENT_CHANGE_COMMAND,
      expect.any(Function),
    );
    expect(context.subscriptions).toHaveLength(3);
  });
});

describe("Revert agent change (AC 13)", () => {
  it("sends the snapshot of the active document to its Flow editor", async () => {
    const ctx = buildTestContext();
    const router = makeRouter();
    plugin.register(router as never, undefined as never);
    await router.dispatch(
      MessageType.EXTERNAL_CHANGE_SNAPSHOT,
      {
        type: MessageType.EXTERNAL_CHANGE_SNAPSHOT,
        snapshot: "A\n",
        agentContent: "B\n",
      },
      ctx,
    );
    const postMessage = jest.fn();
    setActiveWebviewPanel(panelWith(postMessage));
    setActiveDocumentUri(ctx.document.uri);
    await revertAgentChange();
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.REVERT_AGENT_CHANGE,
      snapshot: "A\n",
      agentContent: "B\n",
    });
  });

  it("says so when there is nothing to revert", async () => {
    const postMessage = jest.fn();
    setActiveWebviewPanel(panelWith(postMessage));
    setActiveDocumentUri(vscode.Uri.file("/workspace/other.md") as vscode.Uri);
    await revertAgentChange();
    expect(postMessage).not.toHaveBeenCalled();
    expect(vscode.window.setStatusBarMessage).toHaveBeenCalled();
  });

  it("warns without an active Flow editor", async () => {
    await revertAgentChange();
    expect(vscode.window.showWarningMessage).toHaveBeenCalled();
  });
});
