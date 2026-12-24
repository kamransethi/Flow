/** CLI diagram fence handler: render, recheck and open-docs messages. */
import * as vscode from "vscode";
import {
  plugin,
  registerCliDiagramHandlers,
} from "../../../editor/handlers/cliDiagramHandler";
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
  getOutputChannel: jest.fn(() => ({ show: jest.fn() })),
}));

const renderDiagramWithCli = jest.fn();
const invalidateDiagramCliAvailability = jest.fn();
jest.mock("../../../services/diagramCli", () => ({
  renderDiagramWithCli: (...args: unknown[]) => renderDiagramWithCli(...args),
  invalidateDiagramCliAvailability: (...args: unknown[]) =>
    invalidateDiagramCliAvailability(...args),
}));

function setup() {
  const router = makeRouter();
  registerCliDiagramHandlers(router as unknown as MessageRouter);
  return router;
}

beforeEach(() => {
  jest.clearAllMocks();
  (vscode.env as unknown as { openExternal: jest.Mock }).openExternal = jest.fn(
    async () => true,
  );
});

describe("cliDiagramHandler", () => {
  it("registers its message types and is in the handler barrel", () => {
    const { handlers } = setup();
    for (const t of [
      MessageType.CLI_DIAGRAM_RENDER,
      MessageType.CLI_DIAGRAM_OPEN_DOCS,
    ]) {
      expect(handlers.has(t)).toBe(true);
    }
    expect(handlers.has("cliDiagramInstall")).toBe(false);
    expect(typeof plugin.register).toBe("function");
  });

  it("replies with rendered SVG correlated by requestId", async () => {
    renderDiagramWithCli.mockResolvedValue({
      ok: true,
      formatId: "d2",
      outputFormat: "svg",
      output: Buffer.from("<svg id='d2'/>"),
    });
    const ctx = buildTestContext();
    await setup().dispatch(
      MessageType.CLI_DIAGRAM_RENDER,
      { requestId: "r1", formatId: "d2", source: "a -> b" },
      ctx,
    );
    expect(renderDiagramWithCli).toHaveBeenCalledWith(
      "d2",
      "a -> b",
      expect.any(String),
    );
    expect(ctx.sent).toEqual([
      {
        type: MessageType.CLI_DIAGRAM_RENDERED,
        requestId: "r1",
        result: { ok: true, svg: "<svg id='d2'/>" },
      },
    ]);
  });

  it("recheck clears CLI availability before rendering", async () => {
    renderDiagramWithCli.mockResolvedValue({
      ok: true,
      formatId: "d2",
      outputFormat: "svg",
      output: Buffer.from("<svg/>"),
    });
    await setup().dispatch(
      MessageType.CLI_DIAGRAM_RENDER,
      {
        requestId: "r2",
        formatId: "d2",
        source: "a -> b",
        recheck: true,
      },
      buildTestContext(),
    );
    expect(invalidateDiagramCliAvailability).toHaveBeenCalledWith("d2");
  });

  it("opens the registered install docs page", async () => {
    await setup().dispatch(
      MessageType.CLI_DIAGRAM_OPEN_DOCS,
      { formatId: "d2" },
      buildTestContext(),
    );
    expect(
      (vscode.env as unknown as { openExternal: jest.Mock }).openExternal,
    ).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: "https://d2lang.com/tour/install" }),
    );
  });

  it("ignores an unknown format for open docs", async () => {
    await setup().dispatch(
      MessageType.CLI_DIAGRAM_OPEN_DOCS,
      { formatId: "nope" },
      buildTestContext(),
    );
    expect(
      (vscode.env as unknown as { openExternal: jest.Mock }).openExternal,
    ).not.toHaveBeenCalled();
  });

  it("plugin.register wires the handler", () => {
    const router = makeRouter();
    plugin.register(
      router as unknown as MessageRouter,
      {} as HostPluginContext,
    );
    expect(router.handlers.has(MessageType.CLI_DIAGRAM_RENDER)).toBe(true);
  });
});
