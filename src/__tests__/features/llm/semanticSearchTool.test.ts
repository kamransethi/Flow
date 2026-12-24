/** @jest-environment node */
/**
 * Spec 165 T20, LM side: flow_semantic_search calls the semantic index
 * service, and reports "not built" when the service is absent (setting off).
 */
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

const query = jest.fn();
let service: { query: typeof query } | undefined;
jest.mock("../../../services/semanticIndex", () => ({
  getSemanticIndexService: () => service,
}));

let semanticEnabled = false;
jest.mock("../../../config/extensionConfig", () => {
  const actual = jest.requireActual<
    typeof import("../../../config/extensionConfig")
  >("../../../config/extensionConfig");
  return {
    ...actual,
    getExtensionConfig: () => ({
      ...actual.getExtensionConfig(),
      indexerSemanticEnabled: semanticEnabled,
    }),
  };
});

let tools: Map<string, CapturedLmTool>;

beforeAll(() => {
  tools = captureLmTools();
});
beforeEach(() => {
  query.mockReset();
  service = undefined;
  semanticEnabled = false;
});

describe("flow_semantic_search (LM)", () => {
  it("returns the 'turn on' error when the setting is off", async () => {
    service = { query };
    const { json } = await invokeLm(tools, "flow_semantic_search", {
      query: "q",
      workspace: "/ws/a",
    });
    expect((json as { error: string }).error).toContain(
      "Semantic index not built for /ws/a",
    );
    expect(query).not.toHaveBeenCalled();
  });

  it("returns the 'turn on' error when the service is absent", async () => {
    semanticEnabled = true;
    const { json } = await invokeLm(tools, "flow_semantic_search", {
      query: "how is the graph built",
      workspace: "/ws/a",
    });
    expect((json as { error: string }).error).toBe(
      "Semantic index not built for /ws/a. Turn on Settings → Index → Semantic search in the editor.",
    );
  });

  it("passes query, clamped limit, expand and workspaces to the service", async () => {
    const hit = {
      path: "a.md",
      title: "A",
      snippet: "s",
      score: 0.5,
      sources: ["vector"],
      workspacePath: "/ws/a",
    };
    query.mockResolvedValue({ results: [hit], staleFiles: 2 });
    service = { query };
    semanticEnabled = true;
    const { json } = await invokeLm(tools, "flow_semantic_search", {
      query: "graph",
      limit: 500,
      expand: true,
      workspaces: ["/ws/a", "/ws/b"],
    });
    expect(query).toHaveBeenCalledWith("graph", {
      workspaces: ["/ws/a", "/ws/b"],
      limit: 50,
      expand: true,
    });
    expect(json).toEqual({ results: [hit], staleFiles: 2 });
  });
});
