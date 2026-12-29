/** @jest-environment node */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as vscode from "vscode";
import {
  CONNECT_MCP_COMMAND,
  INSTALL_CLI_COMMAND,
  MCP_PROVIDER_ID,
  cliCommandsActivator,
  registerCliCommands,
} from "../../features/cliCommands";
import * as cliInstall from "../../services/cliInstall";
import * as mcpConfig from "../../services/mcpClientConfig";
import { runAllDoctorChecks } from "../../services/doctorChecks";

jest.mock("../../services/cliInstall", () => ({
  installCli: jest.fn(),
  inspectCli: jest.fn(),
}));
jest.mock("../../services/mcpClientConfig", () => ({
  MCP_CLIENTS: [
    { id: "claude", label: "Claude Code", shape: "mcpServers" },
    { id: "opencode", label: "OpenCode", shape: "opencode" },
  ],
  mcpClientConfigPath: jest.fn(
    (id: string) => `/home/u/.config/${id}/mcp.json`,
  ),
  upsertMcpClientConfig: jest.fn(),
}));

const installCliMock = cliInstall.installCli as unknown as jest.Mock;
const inspectCliMock = cliInstall.inspectCli as unknown as jest.Mock;
const upsertMock = mcpConfig.upsertMcpClientConfig as unknown as jest.Mock;

function register() {
  const handlers = new Map<string, () => Promise<void>>();
  jest.spyOn(vscode.commands, "registerCommand").mockImplementation(((
    id: string,
    fn: () => Promise<void>,
  ) => {
    handlers.set(id, fn);
    return { dispose: jest.fn() };
  }) as never);
  const context = {
    subscriptions: [] as vscode.Disposable[],
    extensionUri: { fsPath: "/ext" },
    extension: { packageJSON: { version: "1.0.0" } },
  } as unknown as vscode.ExtensionContext;
  registerCliCommands(context);
  return { handlers, context };
}

describe("CLI and MCP commands", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    installCliMock.mockResolvedValue({
      cliDir: "/home/u/.flow/cli",
      cliPath: "/home/u/.flow/cli/flow.cjs",
      binDir: "/home/u/.flow/bin",
      shimPath: "/home/u/.flow/bin/flow",
      changed: false,
      path: { changed: false, method: "test" },
    } as never);
    upsertMock.mockReturnValue({
      path: "/home/u/.config/x/mcp.json",
      changed: true,
      action: "created",
    });
  });

  it("registers both commands", () => {
    const { handlers, context } = register();
    expect([...handlers.keys()]).toEqual([
      INSTALL_CLI_COMMAND,
      CONNECT_MCP_COMMAND,
    ]);
    expect(context.subscriptions).toHaveLength(2);
  });

  it("installs the CLI from the command", async () => {
    const { handlers } = register();
    await handlers.get(INSTALL_CLI_COMMAND)?.();
    expect(installCliMock).toHaveBeenCalledWith(
      expect.objectContaining({
        extensionPath: "/ext",
        version: "1.0.0",
        editorPath: process.execPath,
      }),
    );
  });

  it("connects selected MCP clients only after confirmation", async () => {
    const quick = vscode.window.showQuickPick as jest.Mock;
    const info = vscode.window.showInformationMessage as jest.Mock;
    quick.mockResolvedValue([
      { clientId: "claude" },
      { clientId: "opencode" },
    ] as never);
    info.mockResolvedValue("Connect" as never);
    const { handlers } = register();
    await handlers.get(CONNECT_MCP_COMMAND)?.();
    expect(upsertMock).toHaveBeenCalledTimes(2);
    expect(upsertMock).toHaveBeenCalledWith("claude", {
      runtime: process.execPath,
      cliPath: "/home/u/.flow/cli/flow.cjs",
    });
    expect(upsertMock).toHaveBeenCalledWith("opencode", expect.anything());
  });

  it("does not write configs when the confirmation is cancelled", async () => {
    const quick = vscode.window.showQuickPick as jest.Mock;
    const info = vscode.window.showInformationMessage as jest.Mock;
    quick.mockResolvedValue([{ clientId: "claude" }] as never);
    info.mockResolvedValue(undefined as never);
    const { handlers } = register();
    await handlers.get(CONNECT_MCP_COMMAND)?.();
    expect(upsertMock).not.toHaveBeenCalled();
    expect(installCliMock).not.toHaveBeenCalled();
  });

  it("contributes Flow MCP to the VS Code provider when the API exists", async () => {
    const provided: Array<{ id: string; provider: unknown }> = [];
    const original = (vscode.lm as unknown as Record<string, unknown>)
      .registerMcpServerDefinitionProvider;
    (
      vscode.lm as unknown as Record<string, unknown>
    ).registerMcpServerDefinitionProvider = (id: string, provider: unknown) => {
      provided.push({ id, provider });
      return { dispose: jest.fn() };
    };
    try {
      inspectCliMock.mockResolvedValue({
        installed: true,
        onPath: true,
        cliPath: "/c/flow.cjs",
        shimPath: "/b/flow",
      } as never);
      const { context } = register();
      expect(provided).toHaveLength(1);
      expect(provided[0].id).toBe(MCP_PROVIDER_ID);
      expect(context.subscriptions).toHaveLength(3);
      const provider = provided[0].provider as {
        provideMcpServerDefinitions: () => Promise<unknown[]>;
      };
      const servers = await provider.provideMcpServerDefinitions();
      expect(servers[0]).toMatchObject({
        label: "Flow",
        command: process.execPath,
        args: ["/c/flow.cjs", "mcp"],
        env: { ELECTRON_RUN_AS_NODE: "1" },
      });
      inspectCliMock.mockResolvedValue({ installed: false } as never);
      expect(await provider.provideMcpServerDefinitions()).toEqual([
        expect.objectContaining({
          args: ["/home/u/.flow/cli/flow.cjs", "mcp"],
        }),
      ]);
      installCliMock.mockRejectedValueOnce(
        new Error("no write access") as never,
      );
      expect(await provider.provideMcpServerDefinitions()).toEqual([]);
    } finally {
      (
        vscode.lm as unknown as Record<string, unknown>
      ).registerMcpServerDefinitionProvider = original;
    }
  });

  it("auto-installs on activation and reports Doctor states", async () => {
    cliCommandsActivator.activate({
      extensionContext: {
        subscriptions: [],
        extensionUri: { fsPath: "/ext" },
        extension: { packageJSON: { version: "1.0.0" } },
      } as unknown as vscode.ExtensionContext,
      subscribe: () => undefined,
    });
    await Promise.resolve();
    expect(installCliMock).toHaveBeenCalled();

    inspectCliMock.mockResolvedValue({
      installed: true,
      onPath: true,
      cliPath: "/c/flow.cjs",
      shimPath: "/b/flow",
    } as never);
    let check = (await runAllDoctorChecks()).find((c) => c.id === "flow-cli");
    expect(check?.result.status).toBe("pass");

    inspectCliMock.mockResolvedValue({
      installed: true,
      onPath: false,
      cliPath: "/c/flow.cjs",
      shimPath: "/b/flow",
    } as never);
    check = (await runAllDoctorChecks()).find((c) => c.id === "flow-cli");
    expect(check?.result.status).toBe("warn");

    inspectCliMock.mockResolvedValue({
      installed: false,
      onPath: false,
      cliPath: "/c/flow.cjs",
      shimPath: "/b/flow",
    } as never);
    check = (await runAllDoctorChecks()).find((c) => c.id === "flow-cli");
    expect(check?.result.status).toBe("warn");
  });
});
