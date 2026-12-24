/** @jest-environment node */
/**
 * Spec 140 AC10, LM side: write tools confirm before they act (prepareInvocation
 * confirmationMessages name the file and the change) and do exactly what their
 * names say (shared scenarios in helpers/writeToolScenarios).
 */
import * as vscode from "vscode";
import { describeWriteTools } from "../../helpers/writeToolScenarios";
import {
  captureLmTools,
  invokeLm,
  prepareLm,
  type CapturedLmTool,
} from "../../helpers/lmToolHarness";
import {
  createToolFixture,
  type ToolFixture,
} from "../../helpers/flowToolFixture";

jest.mock("../../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));

const WRITE_TOOLS = [
  "flow_fix_broken_link",
  "flow_add_tag",
  "flow_set_property",
  "flow_create_note_from_template",
];

let tools: Map<string, CapturedLmTool>;

describeWriteTools("LM", async (fx) => {
  // Write tools act only on an open workspace folder, never on an argument.
  (
    vscode.workspace as unknown as { workspaceFolders: unknown }
  ).workspaceFolders = [{ uri: { fsPath: fx.ws }, name: "vault", index: 0 }];
  tools = captureLmTools();
  return {
    invoke: async (name, input) => {
      const r = await invokeLm(tools, name, input);
      const failed =
        typeof (r.json as { error?: unknown } | undefined)?.error === "string";
      return { text: r.text, failed };
    },
  };
});

describe("LM write tools: confirmation (spec 140 AC10)", () => {
  let fx: ToolFixture;
  afterAll(() => fx.cleanup());
  beforeAll(() => {
    fx = createToolFixture();
    tools = captureLmTools();
  });

  it("registers all four write tools", () => {
    for (const n of WRITE_TOOLS) expect(tools.has(n)).toBe(true);
  });

  const INPUTS: Record<string, Record<string, unknown>> = {
    flow_fix_broken_link: {
      file: "roadmap.md",
      target: "q3-plan",
      replacement: "okrs",
      workspace: "",
    },
    flow_add_tag: { file: "roadmap.md", tag: "urgent", workspace: "" },
    flow_set_property: {
      file: "roadmap.md",
      key: "status",
      value: "draft",
      workspace: "",
    },
    flow_create_note_from_template: {
      path: "q3-plan.md",
      title: "Q3 plan",
      workspace: "",
    },
  };
  const MENTION: Record<string, string[]> = {
    flow_fix_broken_link: ["roadmap.md", "q3-plan", "okrs"],
    flow_add_tag: ["roadmap.md", "urgent"],
    flow_set_property: ["roadmap.md", "status", "draft"],
    flow_create_note_from_template: ["q3-plan.md"],
  };

  it.each(WRITE_TOOLS)(
    "%s: confirmationMessages state the file and the change",
    async (name) => {
      const prepared = await prepareLm(tools, name, {
        ...INPUTS[name],
        workspace: fx.ws,
      });
      expect(prepared.confirmationMessages).toBeDefined();
      const shown = JSON.stringify(prepared.confirmationMessages);
      for (const needle of MENTION[name]) expect(shown).toContain(needle);
    },
  );

  it.each(WRITE_TOOLS)(
    "%s: preparing the confirmation writes nothing",
    async (name) => {
      const before = fx.snapshot();
      await prepareLm(tools, name, { ...INPUTS[name], workspace: fx.ws });
      expect(fx.snapshot()).toEqual(before);
    },
  );

  it("read-only tools do not ask for confirmation", async () => {
    const prepared = await prepareLm(tools, "flow_search_docs", {
      query: "x",
    });
    expect(prepared.confirmationMessages).toBeUndefined();
  });
});
