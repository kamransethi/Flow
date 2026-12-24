/** @jest-environment node */
import * as fs from "fs/promises";
import { existsSync } from "fs";
import * as path from "path";
import {
  DIAGRAM_CLI_DESCRIPTORS,
  DiagramCliRunError,
  checkCliAvailability,
  checkDiagramClis,
  parseCliDiagnostics,
  renderDiagramWithCli,
  renderDrawio,
  renderMermaid,
  renderWithCli,
  resetAvailabilityCacheForTest,
  type DiagramCliRunner,
  type DiagramProbe,
} from "../../services/diagramCli";

const foundProbe: DiagramProbe = (command) => ({
  found: true,
  version: "1.0.0",
  resolvedPath: command,
  output: "1.0.0",
});

const missingProbe: DiagramProbe = (command) => ({
  found: false,
  output: `${command} not found on PATH`,
});

beforeEach(() => {
  resetAvailabilityCacheForTest();
});

describe("diagram CLI descriptors", () => {
  it("builds the existing mmdc and draw.io invocations", () => {
    expect(
      DIAGRAM_CLI_DESCRIPTORS.mmdc.buildRenderArgs("in.mmd", "out.png"),
    ).toEqual(["-i", "in.mmd", "-o", "out.png", "-e", "png"]);
    expect(
      DIAGRAM_CLI_DESCRIPTORS.drawio.buildRenderArgs("in.drawio", "out.png"),
    ).toEqual([
      "-x",
      "-f",
      "png",
      "--input",
      "in.drawio",
      "--output",
      "out.png",
    ]);
  });
});

describe("renderWithCli", () => {
  it("writes the source, runs the CLI, returns bytes and cleans the temp dir", async () => {
    let tempDir = "";
    const calls: Array<{
      command: string;
      args: string[];
      timeoutMs: number;
    }> = [];
    const runner: DiagramCliRunner = async (command, args, options) => {
      calls.push({ command, args, timeoutMs: options.timeoutMs });
      const input = args[args.indexOf("-i") + 1];
      const output = args[args.indexOf("-o") + 1];
      tempDir = path.dirname(input);
      expect(await fs.readFile(input, "utf-8")).toBe("graph TD; A-->B");
      await fs.writeFile(output, Buffer.from([1, 2, 3]));
    };

    const png = await renderMermaid("graph TD; A-->B", "mermaid-0", {
      runner,
      probe: foundProbe,
    });

    expect(png).toEqual(Buffer.from([1, 2, 3]));
    expect(calls).toHaveLength(1);
    expect(calls[0].command).toBe("mmdc");
    expect(calls[0].timeoutMs).toBe(DIAGRAM_CLI_DESCRIPTORS.mmdc.timeoutMs);
    expect(calls[0].args).toEqual([
      "-i",
      expect.stringContaining("mermaid-0.mmd"),
      "-o",
      expect.stringContaining("mermaid-0.png"),
      "-e",
      "png",
    ]);
    expect(existsSync(tempDir)).toBe(false);
  });

  it("uses the draw.io descriptor and its command", async () => {
    const runner = jest.fn(async (_command: string, args: string[]) => {
      await fs.writeFile(args[args.indexOf("--output") + 1], "draw");
    });

    const png = await renderDrawio("<mxfile/>", "drawio-0", {
      runner,
      probe: foundProbe,
    });

    expect(png?.toString()).toBe("draw");
    expect(runner).toHaveBeenCalledWith(
      "draw.io",
      [
        "-x",
        "-f",
        "png",
        "--input",
        expect.stringContaining("drawio-0.drawio"),
        "--output",
        expect.stringContaining("drawio-0.png"),
      ],
      expect.objectContaining({
        timeoutMs: DIAGRAM_CLI_DESCRIPTORS.drawio.timeoutMs,
      }),
    );
  });

  it("returns null and cleans the temp dir when the CLI exits non-zero", async () => {
    let tempDir = "";
    const runner: DiagramCliRunner = async (_command, args) => {
      tempDir = path.dirname(args[args.indexOf("-i") + 1]);
      throw new Error("mmdc exited with code 1");
    };

    const png = await renderMermaid("bad", "bad-0", {
      runner,
      probe: foundProbe,
    });

    expect(png).toBeNull();
    expect(tempDir).not.toBe("");
    expect(existsSync(tempDir)).toBe(false);
  });

  it("returns null when the real runner hits the descriptor timeout", async () => {
    const descriptor = {
      ...DIAGRAM_CLI_DESCRIPTORS.mmdc,
      commandCandidates: [process.execPath],
      timeoutMs: 150,
      buildRenderArgs: () => ["-e", "setTimeout(() => {}, 5000)"],
    };

    const png = await renderWithCli(descriptor, "x", "timeout-0", {
      probe: () => ({ found: true, output: "ok" }),
    });

    expect(png).toBeNull();
  });

  it("returns null without spawning when the CLI is missing", async () => {
    const runner = jest.fn();

    const png = await renderMermaid("graph TD; A-->B", "mermaid-0", {
      runner,
      probe: missingProbe,
    });

    expect(png).toBeNull();
    expect(runner).not.toHaveBeenCalled();
  });
});

describe("checkCliAvailability", () => {
  it("probes each descriptor once and re-probes after the cache is reset", async () => {
    const calls: string[] = [];
    const probe: DiagramProbe = (command) => {
      calls.push(command);
      return command === "mmdc"
        ? { found: true, resolvedPath: "mmdc", output: "1.0" }
        : { found: false, output: "missing" };
    };

    expect(await checkCliAvailability({ probe })).toEqual({
      mmdc: true,
      drawio: false,
      d2: false,
      dot: false,
    });
    expect(calls).toEqual(["mmdc", "draw.io", "drawio", "d2", "dot"]);

    expect(await checkCliAvailability({ probe })).toEqual({
      mmdc: true,
      drawio: false,
      d2: false,
      dot: false,
    });
    expect(calls).toHaveLength(5);

    resetAvailabilityCacheForTest();
    await checkCliAvailability({ probe });
    expect(calls).toHaveLength(10);
  });
});

describe("registry CLI rendering", () => {
  it("renders d2 through the registry descriptor and returns structured SVG", async () => {
    const runner = jest.fn(async (command: string, args: string[]) => {
      expect(command).toBe("d2");
      expect(args[0]).toContain(".d2");
      await fs.writeFile(args[1], "<svg id='d2'/>");
    });
    const result = await renderDiagramWithCli("d2", "a -> b", "n1", {
      runner,
      probe: foundProbe,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.outputFormat).toBe("svg");
    expect(result.output.toString("utf8")).toBe("<svg id='d2'/>");
    expect(runner).toHaveBeenCalledTimes(1);
  });

  it("renders dot with the -Tsvg -o template", async () => {
    const runner = jest.fn(async (_command: string, args: string[]) => {
      expect(args[0]).toBe("-Tsvg");
      expect(args[1]).toBe("-o");
      await fs.writeFile(args[2], "<svg id='dot'/>");
    });
    const result = await renderDiagramWithCli(
      "dot",
      "digraph { a -> b }",
      "n1",
      {
        runner,
        probe: (command) => ({
          found: true,
          resolvedPath: command,
          output: "dot version 16.1.3",
        }),
      },
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.output.toString("utf8")).toContain("dot");
  });

  it("caches successful renders by content hash", async () => {
    const runner = jest.fn(async (_command: string, args: string[]) => {
      await fs.writeFile(args[1], "<svg/>");
    });
    const options = { runner, probe: foundProbe };
    await renderDiagramWithCli("d2", "a -> b", "first", options);
    await renderDiagramWithCli("d2", "a -> b", "second", options);
    expect(runner).toHaveBeenCalledTimes(1);
  });

  it("maps a missing CLI to not-installed with its download page", async () => {
    const runner = jest.fn();
    const result = await renderDiagramWithCli("d2", "a -> b", "n1", {
      runner,
      probe: missingProbe,
    });
    expect(runner).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("not-installed");
    expect(result.error.docsUrl).toContain("d2lang.com");
    expect(result.error).not.toHaveProperty("canInstall");
  });

  it("maps runner diagnostics, timeouts and oversized input", async () => {
    const failure = await renderDiagramWithCli("d2", "bad", "n1", {
      runner: async () => {
        throw new DiagramCliRunError(
          "d2 exited with code 1",
          "Error: line 3: unexpected token",
          false,
          1,
        );
      },
      probe: foundProbe,
    });
    expect(failure.ok).toBe(false);
    if (!failure.ok) {
      expect(failure.error.code).toBe("render-failed");
      expect(failure.error.diagnostics[0]).toEqual({
        line: 3,
        message: "Error: line 3: unexpected token",
      });
    }

    const timedOut = await renderDiagramWithCli("dot", "digraph {}", "n2", {
      runner: async () => {
        throw new DiagramCliRunError("timed out", "", true, null);
      },
      probe: foundProbe,
    });
    expect(timedOut.ok).toBe(false);
    if (!timedOut.ok) expect(timedOut.error.code).toBe("timeout");

    const tooLarge = await renderDiagramWithCli(
      "d2",
      "x".repeat(262145),
      "n3",
      { probe: foundProbe, runner: jest.fn() },
    );
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) expect(tooLarge.error.code).toBe("input-too-large");
  });

  it("extracts line-numbered diagnostics from CLI output", () => {
    expect(
      parseCliDiagnostics("Error: syntax error in line 4 near 'a'"),
    ).toEqual([{ line: 4, message: "Error: syntax error in line 4 near 'a'" }]);
    expect(parseCliDiagnostics("file.dot:12: expected ';'")).toEqual([
      { line: 12, message: "file.dot:12: expected ';'" },
    ]);
  });
});

describe("checkDiagramClis", () => {
  it("reports CLIs found on PATH and points missing ones to the download page", async () => {
    const probe: DiagramProbe = (command) =>
      command === "d2"
        ? {
            found: true,
            version: "0.12.0",
            resolvedPath: "/usr/bin/d2",
            output: "v0.12.0",
          }
        : { found: false, output: `${command} was not found` };
    const result = await checkDiagramClis({ probe });
    expect(result.status).toBe("warn");
    expect(result.tools?.find((t) => t.name === "d2")).toMatchObject({
      status: "pass",
      path: "/usr/bin/d2",
    });
    expect(result.fixHint).toContain("download page");
    expect(result.fixHint).toContain("Check again");
  });
});
