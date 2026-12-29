/** @jest-environment node */
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import {
  CLI_SYNTAX_HELP,
  checkCliDiagram,
  getCliDiagram,
} from "../../../features/llm/cliDiagramChecks";

const renderDiagramWithCli = jest.fn();
jest.mock("../../../core/graph/diagramCli", () => ({
  renderDiagramWithCli: (...args: unknown[]) => renderDiagramWithCli(...args),
}));

beforeEach(() => jest.clearAllMocks());

describe("checkCliDiagram", () => {
  it("returns a valid check when the CLI renders", async () => {
    renderDiagramWithCli.mockResolvedValue({
      ok: true,
      formatId: "d2",
      outputFormat: "svg",
      output: Buffer.from("<svg/>"),
    });
    expect(await checkCliDiagram("d2", "a -> b")).toEqual({
      kind: "d2",
      valid: true,
      diagramType: null,
      issues: [],
    });
  });

  it("maps CLI diagnostics to line-numbered issues", async () => {
    renderDiagramWithCli.mockResolvedValue({
      ok: false,
      error: {
        code: "render-failed",
        message: "D2 could not render this diagram",
        reason: "d2 exited with code 1",
        diagnostics: [{ line: 4, message: "line 4: bad edge" }],
        formatId: "d2",
        cliName: "D2",
        docsUrl: "https://d2lang.com/tour/install",
      },
    });
    const result = await checkCliDiagram("d2", "bad");
    expect(result.valid).toBe(false);
    expect(result.issues).toEqual([
      { line: 4, rule: "cli-diagram", message: "line 4: bad edge" },
    ]);
  });
});

describe("getCliDiagram", () => {
  it("reads a file summary and renders SVG on demand", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "flow-cli-get-"));
    await fs.writeFile(path.join(root, "arch.d2"), "a -> b");
    renderDiagramWithCli.mockResolvedValue({
      ok: true,
      formatId: "d2",
      outputFormat: "svg",
      output: Buffer.from("<svg id='d2'/>"),
    });
    const summary = await getCliDiagram(root, { path: "arch.d2" });
    expect(summary).toMatchObject({ kind: "d2", source: "a -> b" });
    const svg = await getCliDiagram(root, { path: "arch.d2", format: "svg" });
    expect(svg).toMatchObject({ kind: "d2", svg: "<svg id='d2'/>" });

    await fs.writeFile(
      path.join(root, "doc.md"),
      "```d2\nx -> y\n```\n\n```d2\nz -> w\n```\n",
    );
    const fence = await getCliDiagram(root, {
      path: "doc.md",
      kind: "d2",
      index: 2,
    });
    expect(fence).toMatchObject({ index: 2, source: "z -> w" });
  });

  it("rejects a path that is not a registered CLI format", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "flow-cli-get-"));
    await fs.writeFile(path.join(root, "notes.md"), "plain");
    await expect(getCliDiagram(root, { path: "notes.md" })).rejects.toThrow(
      /not a registered CLI diagram/,
    );
  });

  it("provides syntax help for both CLI formats", () => {
    expect(CLI_SYNTAX_HELP.d2).toContain("flow_validate_diagram");
    expect(CLI_SYNTAX_HELP.dot).toContain("digraph");
  });
});
