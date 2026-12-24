import * as path from "path";
import * as vscode from "vscode";
import {
  resolveCommandsForFile,
  runFileCommand,
} from "../../../features/plugins/commandDispatcher";
import type { ExternalPlugin } from "../../../features/plugins/registry";
import * as pythonEnv from "../../../features/plugins/pythonEnv";
import * as nodeRuntime from "../../../features/plugins/nodeRuntime";
import * as reporting from "../../../features/plugins/reporting";
import * as embeddedMedia from "../../../features/plugins/embeddedMedia";
import {
  __resetPluginOutputChannelForTests,
  getPluginOutputChannel,
  OPEN_OUTPUT_ACTION,
  PLUGIN_OUTPUT_CHANNEL_NAME,
} from "../../../features/plugins/pluginOutput";

jest.mock("../../../features/plugins/pythonEnv");
jest.mock("../../../features/plugins/nodeRuntime");
jest.mock("../../../features/plugins/reporting");
jest.mock("../../../config/extensionConfig", () => ({
  getExtensionConfig: jest.fn(() => mockConfig),
}));
jest.mock("../../../features/plugins/embeddedMedia", () => ({
  ...jest.requireActual("../../../features/plugins/embeddedMedia"),
  extractEmbeddedMediaToFolder: jest.fn(async () => 0),
}));

let mockConfig = {
  conversionExtractEmbeddedMedia: true,
  mediaPathBase: "sameNameFolder",
  mediaPath: "media",
};
const mockedExtract = embeddedMedia.extractEmbeddedMediaToFolder as jest.Mock;

const mockedEnsureEnv = pythonEnv.ensurePluginPythonEnvironment as jest.Mock;
const mockedRunScript = pythonEnv.runPluginScript as jest.Mock;
const mockedInvokeNode = nodeRuntime.invokeNodePlugin as jest.Mock;
const mockedRenderResult = reporting.renderResult as jest.Mock;

function pythonPlugin(
  id: string,
  ext: string,
  overrides: Partial<ExternalPlugin["manifest"]> = {},
): ExternalPlugin {
  return {
    source: "bundled",
    manifestDir: `/plugins/${id}`,
    projectDir: `/runtime/${id}`,
    manifest: {
      manifestVersion: 1,
      id,
      displayName: id,
      runtime: "python",
      pythonVersion: "3.12",
      entry: "run.py",
      requirements: "requirements.txt",
      commands: [
        {
          id: "run",
          title: "Run",
          whenExtensions: [ext],
          args: ["run.py", "${input}", "${output}"],
        },
      ],
      ...overrides,
    },
  } as ExternalPlugin;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedEnsureEnv.mockResolvedValue({
    uvPath: "uv",
    projectDir: "/runtime/plugin",
  });
  mockedRunScript.mockResolvedValue({ stdout: "CHARS:10", stderr: "" });
});

describe("resolveCommandsForFile", () => {
  it("matches a command whose whenExtensions includes the file's extension", () => {
    const plugin = pythonPlugin("a", ".pdf");
    const matches = resolveCommandsForFile([plugin], "/tmp/doc.pdf");
    expect(matches).toHaveLength(1);
    expect(matches[0].plugin.manifest.id).toBe("a");
  });

  it("returns no matches for an unrelated extension", () => {
    const plugin = pythonPlugin("a", ".pdf");
    expect(resolveCommandsForFile([plugin], "/tmp/doc.txt")).toHaveLength(0);
  });
});

describe("runFileCommand — single match", () => {
  it("invokes the matching plugin's python script directly, no quick-pick", async () => {
    const plugin = pythonPlugin("a", ".pdf");
    await runFileCommand([plugin], { fsPath: "/tmp/doc.pdf" } as vscode.Uri);

    expect(vscode.window.showQuickPick).not.toHaveBeenCalled();
    expect(mockedEnsureEnv).toHaveBeenCalledTimes(1);
    expect(mockedRunScript).toHaveBeenCalledTimes(1);
  });
});

describe("runFileCommand — multiple matches (FR-014)", () => {
  it("shows a disambiguation quick-pick when two plugins claim the same extension", async () => {
    const pluginA = pythonPlugin("a", ".pdf");
    const pluginB = pythonPlugin("b", ".pdf");
    (vscode.window.showQuickPick as jest.Mock).mockResolvedValue(undefined);

    await runFileCommand([pluginA, pluginB], {
      fsPath: "/tmp/doc.pdf",
    } as vscode.Uri);

    expect(vscode.window.showQuickPick).toHaveBeenCalledTimes(1);
    // User dismissed the quick-pick — nothing should have run.
    expect(mockedEnsureEnv).not.toHaveBeenCalled();
  });

  it("runs the chosen command when the user picks one from the quick-pick", async () => {
    const pluginA = pythonPlugin("a", ".pdf");
    const pluginB = pythonPlugin("b", ".pdf");
    (vscode.window.showQuickPick as jest.Mock).mockImplementation(
      async (items: Array<{ match: unknown }>) => items[1],
    );

    await runFileCommand([pluginA, pluginB], {
      fsPath: "/tmp/doc.pdf",
    } as vscode.Uri);

    expect(mockedEnsureEnv).toHaveBeenCalledTimes(1);
    expect(mockedEnsureEnv).toHaveBeenCalledWith(
      expect.objectContaining({ pluginId: "b" }),
    );
  });
});

describe("runFileCommand — error isolation (FR-018)", () => {
  it("catches a thrown error from the python runtime and shows a scoped error message, never rethrowing", async () => {
    mockedRunScript.mockRejectedValue(new Error("boom"));
    const plugin = pythonPlugin("a", ".pdf");

    await expect(
      runFileCommand([plugin], { fsPath: "/tmp/doc.pdf" } as vscode.Uri),
    ).resolves.toBeUndefined();

    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      expect.stringContaining("boom"),
      OPEN_OUTPUT_ACTION,
    );
  });
});

describe("long-running feedback — install log + Open Output", () => {
  it("streams the environment install log into the Flow: Plugins output channel", async () => {
    mockedEnsureEnv.mockImplementation(
      async (opts: { onLog?: (line: string) => void }) => {
        opts.onLog?.("$ uv venv --python 3.12");
        return { uvPath: "uv", projectDir: "/runtime/plugin" };
      },
    );
    const plugin = pythonPlugin("a", ".pdf");
    __resetPluginOutputChannelForTests();

    await runFileCommand([plugin], { fsPath: "/tmp/doc.pdf" } as vscode.Uri);

    expect(vscode.window.createOutputChannel).toHaveBeenCalledWith(
      PLUGIN_OUTPUT_CHANNEL_NAME,
    );
    expect(getPluginOutputChannel().appendLine).toHaveBeenCalledWith(
      "$ uv venv --python 3.12",
    );
  });

  it("logs the failure and opens the output channel when the user clicks Open Output", async () => {
    mockedEnsureEnv.mockRejectedValue(new Error("uv.exe exited with code 2"));
    (vscode.window.showErrorMessage as jest.Mock).mockResolvedValueOnce(
      OPEN_OUTPUT_ACTION,
    );
    const plugin = pythonPlugin("a", ".pdf");

    await runFileCommand([plugin], { fsPath: "/tmp/doc.pdf" } as vscode.Uri);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const channel = getPluginOutputChannel();
    expect(channel.appendLine).toHaveBeenCalledWith(
      expect.stringContaining("uv.exe exited with code 2"),
    );
    expect(channel.show).toHaveBeenCalled();
  });
});

describe("runFileCommand — chainsTo (Open as Markdown)", () => {
  it("opens the resulting file after the chained command succeeds", async () => {
    const plugin = pythonPlugin("a", ".pdf", {
      commands: [
        {
          id: "convertFile",
          title: "Convert",
          whenExtensions: [".pdf"],
          args: ["run.py", "${input}", "${output}"],
        },
        {
          id: "openAsMarkdown",
          title: "Open",
          whenExtensions: [".pdf"],
          chainsTo: "convertFile",
        },
      ],
    });
    // Only the openAsMarkdown command should match .pdf here since both do —
    // pick the chaining one explicitly to exercise the chain path.
    const matches = resolveCommandsForFile([plugin], "/tmp/doc.pdf");
    const openAsMarkdown = matches.find(
      (m) => m.command.id === "openAsMarkdown",
    )!;

    // Re-invoke through the same private path via runFileCommand by stubbing quick-pick
    (vscode.window.showQuickPick as jest.Mock).mockResolvedValue({
      match: openAsMarkdown,
    });
    await runFileCommand([plugin], { fsPath: "/tmp/doc.pdf" } as vscode.Uri);

    expect(vscode.workspace.openTextDocument).toHaveBeenCalled();
    expect(vscode.window.showTextDocument).toHaveBeenCalled();
  });
});

describe("runFileCommand — node runtime", () => {
  it("delegates to invokeNodePlugin for a node-runtime plugin", async () => {
    const plugin: ExternalPlugin = {
      source: "external",
      manifestDir: "/plugins/hello",
      projectDir: "/plugins/hello",
      manifest: {
        manifestVersion: 1,
        id: "hello",
        displayName: "Hello",
        runtime: "node",
        entry: "index.js",
        commands: [
          { id: "sayHello", title: "Say Hello", whenExtensions: [".txt"] },
        ],
      },
    };

    await runFileCommand([plugin], { fsPath: "/tmp/doc.txt" } as vscode.Uri);

    expect(mockedInvokeNode).toHaveBeenCalledWith(
      plugin,
      "sayHello",
      "/tmp/doc.txt",
      expect.any(Function),
      expect.any(Function),
    );
  });
});

describe("runFileCommand — reporting protocol (spec 111)", () => {
  it("renders a plugin's structured result instead of the default toast", async () => {
    mockedRunScript.mockResolvedValue({
      stdout: "",
      stderr: "",
      result: {
        type: "result",
        status: "success",
        message: "Converted doc.pdf",
        actions: [{ label: "Open", kind: "openFile", target: "/tmp/doc.md" }],
      },
    });
    const plugin = pythonPlugin("a", ".pdf");

    await runFileCommand([plugin], { fsPath: "/tmp/doc.pdf" } as vscode.Uri);

    expect(mockedRenderResult).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "success",
        message: "Converted doc.pdf",
      }),
      "a",
    );
    // Default fallback toast must NOT also fire when a result was rendered.
    expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
  });

  it("falls back to the default 'created' toast when no result is emitted", async () => {
    mockedRunScript.mockResolvedValue({ stdout: "", stderr: "" }); // no result
    const plugin = pythonPlugin("a", ".pdf");

    await runFileCommand([plugin], { fsPath: "/tmp/doc.pdf" } as vscode.Uri);

    expect(mockedRenderResult).not.toHaveBeenCalled();
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      expect.stringContaining("created"),
    );
  });

  it("routes streamed progress messages to the status bar", async () => {
    mockedRunScript.mockImplementation(
      async (
        _projectDir: string,
        _scriptPath: string,
        _args: string[],
        options?: {
          onMessage?: (m: { type: string; message?: string }) => void;
        },
      ) => {
        options?.onMessage?.({ type: "progress", message: "Extracting…" });
        return { stdout: "", stderr: "" };
      },
    );
    const plugin = pythonPlugin("a", ".pdf");

    await runFileCommand([plugin], { fsPath: "/tmp/doc.pdf" } as vscode.Uri);

    expect(vscode.window.setStatusBarMessage).toHaveBeenCalledWith(
      expect.stringContaining("Extracting…"),
    );
  });

  it("does not show the result action toast for a chaining command (opens directly)", async () => {
    mockedRunScript.mockResolvedValue({
      stdout: "",
      stderr: "",
      result: {
        type: "result",
        status: "success",
        message: "Converted",
        actions: [{ label: "Open", kind: "openFile", target: "/tmp/doc.md" }],
      },
    });
    const plugin = pythonPlugin("a", ".pdf", {
      commands: [
        {
          id: "convertFile",
          title: "Convert",
          whenExtensions: [".pdf"],
          args: ["run.py", "${input}", "${output}"],
        },
        {
          id: "openAsMarkdown",
          title: "Open",
          whenExtensions: [".pdf"],
          chainsTo: "convertFile",
        },
      ],
    });
    const matches = resolveCommandsForFile([plugin], "/tmp/doc.pdf");
    const openAsMarkdown = matches.find(
      (m) => m.command.id === "openAsMarkdown",
    )!;
    (vscode.window.showQuickPick as jest.Mock).mockResolvedValue({
      match: openAsMarkdown,
    });

    await runFileCommand([plugin], { fsPath: "/tmp/doc.pdf" } as vscode.Uri);

    expect(vscode.window.showTextDocument).toHaveBeenCalled(); // opened directly
    expect(mockedRenderResult).not.toHaveBeenCalled(); // no redundant action toast
  });
});

describe("embedded media extraction (conversion.extractEmbeddedMedia)", () => {
  const input = path.join("/no-such-flow-dir", "docs", "report.docx");
  const output = path.join("/no-such-flow-dir", "docs", "report.md");

  function mediaPlugin(): ExternalPlugin {
    const plugin = pythonPlugin("m", ".docx");
    plugin.manifest.commands[0].embeddedMediaArgs = ["keep-data-uris"];
    return plugin;
  }

  afterEach(() => {
    mockConfig = {
      conversionExtractEmbeddedMedia: true,
      mediaPathBase: "sameNameFolder",
      mediaPath: "media",
    };
  });

  it("appends the command's embeddedMediaArgs and extracts into the media folder", async () => {
    await runFileCommand([mediaPlugin()], { fsPath: input } as vscode.Uri);

    expect(mockedRunScript.mock.calls[0][2]).toEqual([
      "run.py",
      input,
      output,
      "keep-data-uris",
    ]);
    expect(mockedExtract).toHaveBeenCalledWith(
      output,
      path.join("/no-such-flow-dir", "docs", "report"),
    );
  });

  it("uses the configured media subfolder for relativeToDocument", async () => {
    mockConfig = { ...mockConfig, mediaPathBase: "relativeToDocument" };
    await runFileCommand([mediaPlugin()], { fsPath: input } as vscode.Uri);
    expect(mockedExtract).toHaveBeenCalledWith(
      output,
      path.join("/no-such-flow-dir", "docs", "media"),
    );
  });

  it("does neither when the setting is off", async () => {
    mockConfig = { ...mockConfig, conversionExtractEmbeddedMedia: false };
    await runFileCommand([mediaPlugin()], { fsPath: input } as vscode.Uri);

    expect(mockedRunScript.mock.calls[0][2]).toEqual(["run.py", input, output]);
    expect(mockedExtract).not.toHaveBeenCalled();
  });

  it("reports an extraction failure without losing the converted file", async () => {
    mockedExtract.mockRejectedValueOnce(new Error("disk full"));
    mockedRunScript.mockResolvedValueOnce({
      stderr: "",
      result: { type: "result", status: "success", message: "Converted" },
    });
    await runFileCommand([mediaPlugin()], { fsPath: input } as vscode.Uri);

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining("disk full"),
      OPEN_OUTPUT_ACTION,
    );
    expect(vscode.window.showErrorMessage).not.toHaveBeenCalled();
    expect(mockedRenderResult).toHaveBeenCalled();
  });
});
