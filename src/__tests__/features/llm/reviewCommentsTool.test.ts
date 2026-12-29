/** @jest-environment node */
import {
  createToolFixture,
  NOTES,
  type ToolFixture,
} from "../../helpers/flowToolFixture";
import {
  captureLmTools,
  invokeLm,
  type CapturedLmTool,
} from "../../helpers/lmToolHarness";

jest.mock("../../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));

let fx: ToolFixture;
let tools: Map<string, CapturedLmTool>;

beforeAll(() => {
  fx = createToolFixture({
    ...NOTES,
    "roadmap.md":
      "# Roadmap\n\nShip in March. %% Dana: Confirm the date. %%\n\n%% Priya: Add a source. %%\n",
  });
  tools = captureLmTools();
});

afterAll(() => fx.cleanup());

describe("flow_review_comments (LM tool)", () => {
  it("lists every doc with comments vault-wide, grouped by file", async () => {
    const { json } = await invokeLm(tools, "flow_review_comments", {
      workspace: fx.ws,
    });
    expect(json).toMatchObject({ totalFiles: 1, totalComments: 2 });
    expect(
      (json as { files: Array<{ file: string; total: number }> }).files,
    ).toEqual([expect.objectContaining({ file: "roadmap.md", total: 2 })]);
  });
  it("returns comments with ids, kind, line, author, text, raw and context", async () => {
    const { json } = await invokeLm(tools, "flow_review_comments", {
      doc: "roadmap.md",
      workspace: fx.ws,
    });
    expect(json).toMatchObject({
      file: "roadmap.md",
      total: 2,
    });
    const comments = (json as { comments: Array<Record<string, unknown>> })
      .comments;
    expect(comments[0]).toMatchObject({
      id: "R1",
      kind: "inline",
      line: 3,
      author: "Dana",
      text: "Confirm the date.",
      raw: "%% Dana: Confirm the date. %%",
    });
    expect(comments[1]).toMatchObject({
      id: "R2",
      kind: "block",
      author: "Priya",
      text: "Add a source.",
    });
  });

  it("returns found:false for a missing doc", async () => {
    const { json } = await invokeLm(tools, "flow_review_comments", {
      doc: "missing.md",
      workspace: fx.ws,
    });
    expect(json).toMatchObject({ found: false });
  });

  it("carries the action contract in the model description", async () => {
    const { TOOL_CATALOG } = await import("../../../shared/toolCatalog");
    const entry = TOOL_CATALOG.find((t) => t.name === "flow_review_comments");
    expect(entry?.annotations.readOnlyHint).toBe(true);
    expect(entry?.modelDescription).toMatch(/delete only/i);
    expect(entry?.modelDescription).toMatch(/report/i);
  });
});
