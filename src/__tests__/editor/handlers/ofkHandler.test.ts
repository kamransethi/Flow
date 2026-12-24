/** OFK_RENDER and EDIT_OFK_SOURCE host handlers (spec 168). */

import * as vscode from "vscode";
import {
  OFK_FENCE_OPEN,
  findOfkFence,
  plugin,
} from "../../../editor/handlers/ofkHandler";
import type { HostPluginContext } from "../../../editor/hostPlugin";
import type { MessageRouter } from "../../../editor/messageRouter";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

jest.mock("../../../core/logger", () => ({
  logWarn: jest.fn(),
  logInfo: jest.fn(),
  logError: jest.fn(),
}));

const render = jest.fn();
const convertMermaid = jest.fn();
const scene = jest.fn();
const loadOfkEngine = jest.fn((_dir: string) => ({
  render,
  convertMermaid,
  scene,
}));
const openFenceOnCanvas = jest.fn();
jest.mock("../../../editor/ofkFenceCanvas", () => ({
  openFenceOnCanvas: (o: unknown) => openFenceOnCanvas(o),
}));
jest.mock("../../../core/graph/ofkEngine", () => ({
  loadOfkEngine: (dir: string) => loadOfkEngine(dir),
}));

function setup() {
  const router = makeRouter();
  plugin.register(
    router as unknown as MessageRouter,
    {
      extensionContext: {
        extensionUri: { fsPath: "/ext" },
        globalStorageUri: { fsPath: "/storage" },
      },
    } as unknown as HostPluginContext,
  );
  return router;
}

beforeEach(() => jest.clearAllMocks());

describe("ofkHandler", () => {
  it("registers its message types", () => {
    const { handlers } = setup();
    for (const t of [
      MessageType.OFK_RENDER,
      MessageType.OFK_CONVERT_MERMAID,
      MessageType.OFK_TO_DRAWING,
      MessageType.EDIT_OFK_SOURCE,
      MessageType.OFK_EDIT_ON_CANVAS,
    ]) {
      expect(handlers.has(t)).toBe(true);
    }
  });

  it("renders with view and theme and replies with the request id", async () => {
    const result = { svg: "<svg/>", views: [], problems: [] };
    render.mockResolvedValue(result);
    const ctx = buildTestContext();
    await setup().dispatch(
      MessageType.OFK_RENDER,
      { requestId: "r1", source: "a -> b", view: "V", theme: "dark" },
      ctx,
    );
    expect(render).toHaveBeenCalledWith("a -> b", { view: "V", theme: "dark" });
    expect(loadOfkEngine).toHaveBeenCalledWith(
      expect.stringContaining("side-bundles"),
    );
    expect(ctx.sent).toEqual([
      { type: MessageType.OFK_RENDERED, requestId: "r1", result },
    ]);
  });

  it("loads the engine once", async () => {
    render.mockResolvedValue({});
    const router = setup();
    const ctx = buildTestContext();
    const msg = { requestId: "x", source: "", view: null, theme: "light" };
    await router.dispatch(MessageType.OFK_RENDER, msg, ctx);
    await router.dispatch(MessageType.OFK_RENDER, msg, ctx);
    expect(loadOfkEngine).toHaveBeenCalledTimes(1);
  });

  it("answers an unavailable result when the engine throws", async () => {
    render.mockRejectedValue(new Error("boom"));
    const ctx = buildTestContext();
    await setup().dispatch(
      MessageType.OFK_RENDER,
      { requestId: "r2", source: "x", view: null, theme: "light" },
      ctx,
    );
    const reply = ctx.sent[0] as {
      requestId: string;
      result: { svg: null; unavailable: string };
    };
    expect(reply.requestId).toBe("r2");
    expect(reply.result.svg).toBeNull();
    expect(reply.result.unavailable).toContain("boom");
  });

  it("opens the note beside at the fence for EDIT_OFK_SOURCE (spec 170)", async () => {
    const ctx = buildTestContext();
    (ctx.document.getText as jest.Mock).mockReturnValue(
      "# t\n\n```ofk\nx -> y\n```\n\n```ofk\na -> b\n```\n",
    );
    await setup().dispatch(
      MessageType.EDIT_OFK_SOURCE,
      { code: "a -> b" },
      ctx,
    );
    expect(vscode.workspace.openTextDocument).not.toHaveBeenCalled();
    const call = (vscode.commands.executeCommand as jest.Mock).mock.calls.find(
      (c) => c[0] === "vscode.openWith",
    );
    expect(call?.[1]).toBe(ctx.document.uri);
    expect(call?.[3].viewColumn).toBe(vscode.ViewColumn.Beside);
    expect(call?.[3].selection.start.line).toBe(6);
  });

  it("opens the fence on the canvas for OFK_EDIT_ON_CANVAS (spec 174 P4)", async () => {
    const ctx = buildTestContext();
    await setup().dispatch(
      MessageType.OFK_EDIT_ON_CANVAS,
      { code: "a -> b" },
      ctx,
    );
    expect(openFenceOnCanvas).toHaveBeenCalledWith(
      expect.objectContaining({
        fenceText: "a -> b",
        noteUri: ctx.document.uri,
      }),
    );
  });

  it("OFK_CONVERT_MERMAID returns the conversion with losses", async () => {
    convertMermaid.mockResolvedValue({
      ok: true,
      dsl: "flowchart\n a -> b",
      losses: [{ line: 2, message: "style dropped" }],
    });
    const ctx = buildTestContext();
    await setup().dispatch(
      MessageType.OFK_CONVERT_MERMAID,
      { requestId: "c1", source: "flowchart LR\n a-->b" },
      ctx,
    );
    const reply = ctx.sent[0] as {
      conversion: { ok: boolean; losses: { line: number }[] };
    };
    expect(reply.conversion.ok).toBe(true);
    expect(reply.conversion.losses).toHaveLength(1);
  });

  it("OFK_CONVERT_MERMAID reports unsupported types as not ok", async () => {
    convertMermaid.mockResolvedValue({
      ok: false,
      losses: [],
      message: "gantt is not supported",
    });
    const ctx = buildTestContext();
    await setup().dispatch(
      MessageType.OFK_CONVERT_MERMAID,
      { requestId: "c2", source: "gantt\n title x" },
      ctx,
    );
    const reply = ctx.sent[0] as {
      conversion: { ok: boolean; message: string };
    };
    expect(reply.conversion.ok).toBe(false);
    expect(reply.conversion.message).toContain("gantt");
  });

  it("OFK_TO_DRAWING returns the mapped scene JSON", async () => {
    scene.mockResolvedValue({
      pageId: "p1",
      view: null,
      document: {
        pages: [
          {
            id: "p1",
            nodes: [
              {
                id: "a",
                kind: "process",
                parentId: null,
                transform: { translation: { x: 1, y: 2 } },
                size: { width: 10, height: 10 },
                content: { label: "A" },
              },
            ],
            connectors: [],
          },
        ],
      },
    });
    render.mockResolvedValue({ svg: null });
    const ctx = buildTestContext();
    await setup().dispatch(
      MessageType.OFK_TO_DRAWING,
      { requestId: "d1", source: "x", view: null },
      ctx,
    );
    const reply = ctx.sent[0] as { scene: string | null; error?: string };
    expect(reply.error).toBeUndefined();
    const parsed = JSON.parse(reply.scene as string) as {
      elements: { id: string }[];
    };
    expect(parsed.elements.map((e) => e.id)).toContain("ofk-a");
  });

  it("OFK_TO_DRAWING reports an undrawable diagram", async () => {
    scene.mockResolvedValue(null);
    const ctx = buildTestContext();
    await setup().dispatch(
      MessageType.OFK_TO_DRAWING,
      { requestId: "d2", source: "x", view: null },
      ctx,
    );
    const reply = ctx.sent[0] as { scene: string | null; error?: string };
    expect(reply.scene).toBeNull();
    expect(reply.error).toBeTruthy();
  });

  it("fence regex accepts a view info string", () => {
    expect(OFK_FENCE_OPEN.test('```ofk view="Main \\"x\\""')).toBe(true);
    expect(OFK_FENCE_OPEN.test("```ofk")).toBe(true);
    expect(OFK_FENCE_OPEN.test("```ofkx")).toBe(false);
    const text = '# t\n\n```ofk view="V"\na -> b\n```\n';
    expect(findOfkFence(text, "a -> b")?.body ?? null).toBe("a -> b");
    expect(findOfkFence(text, "zzz")?.body ?? null).toBeNull();
  });

  it("closes a fence only on backticks at least as long as the opening", () => {
    const text = "````ofk\na\n```\nb\n````\n";
    expect(findOfkFence(text, "a\n```\nb")?.body ?? null).toBe("a\n```\nb");
    const inline = "```ofk\na\n```js\nb\n```\n";
    expect(findOfkFence(inline, "a\n```js\nb")?.body ?? null).toBe(
      "a\n```js\nb",
    );
  });

  it("handles tilde fences", () => {
    expect(OFK_FENCE_OPEN.test("~~~ofk")).toBe(true);
    const text = "~~~ofk\na -> b\n```\nc\n~~~\n";
    expect(findOfkFence(text, "a -> b\n```\nc")?.body ?? null).toBe(
      "a -> b\n```\nc",
    );
  });

  describe("source size cap", () => {
    const big = "x".repeat(262145);

    it("OFK_RENDER refuses an oversized source with a problem", async () => {
      const ctx = buildTestContext();
      await setup().dispatch(
        MessageType.OFK_RENDER,
        { requestId: "big", source: big, view: null, theme: "light" },
        ctx,
      );
      expect(render).not.toHaveBeenCalled();
      const reply = ctx.sent[0] as {
        result: { svg: null; unavailable: string };
      };
      expect(reply.result.svg).toBeNull();
      expect(reply.result.unavailable).toContain("262144");
    });

    it("OFK_CONVERT_MERMAID refuses an oversized source", async () => {
      const ctx = buildTestContext();
      await setup().dispatch(
        MessageType.OFK_CONVERT_MERMAID,
        { requestId: "big", source: big },
        ctx,
      );
      expect(convertMermaid).not.toHaveBeenCalled();
      const reply = ctx.sent[0] as {
        conversion: { ok: boolean; message: string };
      };
      expect(reply.conversion.ok).toBe(false);
      expect(reply.conversion.message).toContain("262144");
    });

    it("OFK_TO_DRAWING refuses an oversized source", async () => {
      const ctx = buildTestContext();
      await setup().dispatch(
        MessageType.OFK_TO_DRAWING,
        { requestId: "big", source: big, view: null },
        ctx,
      );
      expect(scene).not.toHaveBeenCalled();
      const reply = ctx.sent[0] as { scene: string | null; error?: string };
      expect(reply.scene).toBeNull();
      expect(reply.error).toContain("262144");
    });
  });
});
