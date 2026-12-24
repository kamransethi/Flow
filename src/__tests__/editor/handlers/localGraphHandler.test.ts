/**
 * Spec 143 AC12 (host side): LOCAL_GRAPH_REQUEST answers with the workspace
 * link graph and the open note's node id.
 */
import * as vscode from "vscode";
import { MessageType } from "../../../shared/messageTypes";
import { ALL_HANDLER_PLUGINS } from "../../../editor/handlers";
import { plugin } from "../../../editor/handlers/localGraphHandler";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

jest.mock("../../../features/flow/index", () => ({
  getWikilinkDatabase: jest.fn(() => ({
    getAllDocuments: () => [
      { path: "a.md", title: "A" },
      { path: "b.md", title: "B" },
    ],
    getOutgoingLinks: (p: string) =>
      p === "a.md"
        ? [
            { targetTitle: "B", targetPath: "b.md" },
            { targetTitle: "q3-plan", targetPath: null, rawTarget: "q3-plan" },
          ]
        : [],
    getTagsForDocument: () => [],
    getAllMarkdownLinks: () => [],
  })),
}));

const type = MessageType.LOCAL_GRAPH_REQUEST;

describe("local graph handler", () => {
  it("is part of the plugin barrel and registers LOCAL_GRAPH_REQUEST", () => {
    expect(ALL_HANDLER_PLUGINS).toContain(plugin);
    const router = makeRouter();
    plugin.register(router as never, {} as never);
    expect(router.handlers.has(type)).toBe(true);
  });

  it("replies with nodes, edges and the open note's id", async () => {
    const router = makeRouter();
    plugin.register(router as never, {} as never);
    const ctx = buildTestContext();
    (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue({
      uri: { fsPath: "/ws" },
    });
    (ctx.document.uri as { fsPath: string }).fsPath = "/ws/a.md";
    await router.dispatch(type, { type }, ctx);
    const reply = ctx.sent[0] as {
      type: string;
      currentNodeId: string | null;
      nodes: Array<{ nodeId: string; isMissing?: boolean }>;
      edges: Array<{ source: string; target: string }>;
    };
    expect(reply.type).toBe(MessageType.LOCAL_GRAPH_RESULT);
    expect(reply.currentNodeId).toBe("/ws::a.md");
    expect(reply.nodes.map((n) => n.nodeId)).toEqual(
      expect.arrayContaining(["/ws::a.md", "/ws::b.md"]),
    );
    expect(reply.nodes.some((n) => n.isMissing)).toBe(true);
    expect(reply.edges.length).toBe(2);
  });

  it("replies with an empty graph outside a workspace", async () => {
    const router = makeRouter();
    plugin.register(router as never, {} as never);
    const ctx = buildTestContext();
    (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(
      undefined,
    );
    await router.dispatch(type, { type }, ctx);
    expect(ctx.sent[0]).toMatchObject({
      type: MessageType.LOCAL_GRAPH_RESULT,
      currentNodeId: null,
      nodes: [],
      edges: [],
    });
  });
});
