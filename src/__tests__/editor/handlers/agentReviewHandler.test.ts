/**
 * Spec 142, AC 12, 13, 20: host side. Contract: src/editor/handlers/agentReviewHandler.ts
 * exports `plugin: HostPlugin` and `setAgentSnapshot(docUri, text)`, handling
 * MessageType entries named like OPEN_AGENT_DIFF (open diff) and
 * REVERT_AGENT_CHANGE.
 */
import * as vscode from "vscode";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";
import {
  noteAgentHandoff,
  resetAgentActivity,
} from "../../../services/agentActivity";
import { resetHostAgentCache } from "../../../services/hostAgent";
import {
  clearAgentSnapshots,
  plugin,
  setAgentSnapshot,
} from "../../../editor/handlers/agentReviewHandler";

const keys = Object.keys(MessageType);
const find = (re: RegExp) => keys.find((k) => re.test(k));
const diffKey = () =>
  MessageType[
    find(/OPEN_AGENT_DIFF|AGENT_REVIEW_DIFF/) as keyof typeof MessageType
  ];
const diffCalls = () =>
  (vscode.commands.executeCommand as jest.Mock).mock.calls.filter(
    (c) => c[0] === "vscode.diff",
  );

describe("agent review host handler", () => {
  beforeEach(() => {
    (vscode.commands.executeCommand as jest.Mock).mockClear();
    // Snapshots live for the window (AC 13), so each test starts empty.
    clearAgentSnapshots();
    resetAgentActivity();
    resetHostAgentCache();
    (vscode.commands.getCommands as jest.Mock).mockResolvedValue([
      "workbench.action.chat.open",
    ]);
  });

  const reviewSource = async (ctx: ReturnType<typeof buildTestContext>) => {
    const router = makeRouter();
    plugin.register(router as never, undefined as never);
    await router.dispatch(
      MessageType.GET_REVIEW_SOURCE,
      { type: MessageType.GET_REVIEW_SOURCE },
      ctx,
    );
    return ctx.sent[ctx.sent.length - 1] as { agentName: string | null };
  };

  it("an external change with no Flow hand-off is an unknown source (spec 153 B1)", async () => {
    expect((await reviewSource(buildTestContext())).agentName).toBeNull();
  });

  it("a recent hand-off for the file names the host agent (spec 153 B1)", async () => {
    const ctx = buildTestContext();
    noteAgentHandoff([ctx.document.uri.fsPath]);
    expect((await reviewSource(ctx)).agentName).toBe("VS Code Chat");
  });

  it("declares the new message types in MessageType (AC 20)", () => {
    expect(find(/OPEN_AGENT_DIFF|AGENT_REVIEW_DIFF/)).toBeDefined();
    expect(find(/REVERT_AGENT_CHANGE/)).toBeDefined();
  });

  it("Open diff runs vscode.diff, snapshot vs file, titled '<name> (before agent) <-> now'", async () => {
    const router = makeRouter();
    plugin.register(router as never, undefined as never);
    const ctx = buildTestContext();
    setAgentSnapshot(ctx.document.uri, "# Before\n");
    await router.dispatch(diffKey(), { type: diffKey() }, ctx);
    const calls = diffCalls();
    expect(calls).toHaveLength(1);
    const [, left, right, title] = calls[0];
    expect(String(left)).not.toEqual(String(right));
    expect(String(right)).toBe(String(ctx.document.uri));
    expect(title).toBe("test.md (before agent) <-> now");
  });

  it("Open diff without a snapshot does not open a diff", async () => {
    const router = makeRouter();
    plugin.register(router as never, undefined as never);
    const ctx = buildTestContext();
    await router.dispatch(diffKey(), { type: diffKey() }, ctx);
    expect(diffCalls()).toHaveLength(0);
  });
});
