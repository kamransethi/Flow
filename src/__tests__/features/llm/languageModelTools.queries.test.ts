/** @jest-environment node */
/**
 * Spec 140 AC9, LM side: the graph queries added to the Language Model tools
 * return exactly what the core queries return for the same input.
 */
import { getBlastRadius, getDoc, getNeighbourhood } from "../../../core/graph";
import {
  buildGraph,
  createToolFixture,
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
  fx = createToolFixture();
  tools = captureLmTools();
});
afterAll(() => fx.cleanup());

const expected = (
  q: (g: ReturnType<typeof buildGraph>, i: unknown) => unknown,
  input: Record<string, unknown>,
) => JSON.parse(JSON.stringify(q(buildGraph(fx.ws), input)));

describe("flow_get_neighbourhood (LM)", () => {
  it("returns the core neighbourhood result", async () => {
    const input = { doc: "roadmap.md", depth: 1 };
    const { json } = await invokeLm(tools, "flow_get_neighbourhood", {
      ...input,
      workspace: fx.ws,
    });
    expect(json).toEqual(expected(getNeighbourhood, input));
    expect(JSON.stringify(json)).toContain("okrs.md");
  });

  it("reports an unknown doc as not found instead of throwing", async () => {
    const { json } = await invokeLm(tools, "flow_get_neighbourhood", {
      doc: "nope.md",
      workspace: fx.ws,
    });
    expect(json).toMatchObject({ found: false });
  });
});

describe("flow_get_blast_radius (LM)", () => {
  it("returns the core blast-radius result", async () => {
    const input = { doc: "okrs.md" };
    const { json } = await invokeLm(tools, "flow_get_blast_radius", {
      ...input,
      workspace: fx.ws,
    });
    expect(json).toEqual(expected(getBlastRadius, input));
  });
});

describe("flow_get_doc (LM)", () => {
  it("returns the core metadata, outgoing and incoming links", async () => {
    const input = { doc: "roadmap.md" };
    const { json } = await invokeLm(tools, "flow_get_doc", {
      ...input,
      workspace: fx.ws,
    });
    expect(json).toEqual(expected(getDoc, input));
    expect(JSON.stringify(json)).toContain("team-sync.md");
  });
});

describe("flow_validate_markdown (LM)", () => {
  it("is registered and flags an unclosed panels block with a line number", async () => {
    expect(tools.has("flow_validate_markdown")).toBe(true);
    const { text } = await invokeLm(tools, "flow_validate_markdown", {
      content: "# T\n\n::: panels\nbody without a closing fence\n",
    });
    expect(text).not.toMatch(/No issues found/);
    expect(text).toMatch(/\b3\b/);
  });

  it("says so when there is nothing to fix", async () => {
    const { text } = await invokeLm(tools, "flow_validate_markdown", {
      content: "# Fine\n\nPlain text.\n",
    });
    expect(text).toMatch(/No issues found/);
  });
});
