/** @jest-environment node */
/**
 * Spec 140 AC8, LM side: flow_get_editor_context reads the host-written state
 * file and adds 1-hop neighbours; with no or stale state it says plainly that
 * no Flow editor is active.
 */
import * as fs from "fs";
import * as path from "path";
import {
  createToolFixture,
  type ToolFixture,
} from "../../helpers/flowToolFixture";
import {
  sampleState,
  writeStateFile,
  EDITOR_CONTEXT_FILE,
} from "../../helpers/editorContextState";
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

beforeEach(() => {
  fx = createToolFixture();
  tools = captureLmTools();
});
afterEach(() => fx.cleanup());

const call = () =>
  invokeLm(tools, "flow_get_editor_context", { workspace: fx.ws });

const DAY_MS = 24 * 3600 * 1000;

describe("flow_get_editor_context (LM)", () => {
  it("is registered", () => {
    expect(tools.has("flow_get_editor_context")).toBe(true);
  });

  it("returns the active doc, selection, heading path, cursor line and neighbours", async () => {
    writeStateFile(fx.flowDir, sampleState(fx.ws));
    const { text, json } = await call();
    expect(json).toBeDefined();
    expect(text).toContain("roadmap.md");
    expect(text).toContain("See [[q3-plan]]");
    expect(text).toContain("Q3");
    expect(text).toContain("Roadmap");
    expect(text).toMatch(/\b6\b/);
    // 1-hop neighbours from the graph: okrs links both ways, team-sync links in.
    expect(text).toContain("okrs.md");
    expect(text).toContain("team-sync.md");
    expect(text).not.toContain("lonely.md");
  });

  it("with no state file says there is no active Flow editor", async () => {
    const { text } = await call();
    expect(text).toMatch(/no active Flow editor/i);
  });

  it("with stale state (a day old) says there is no active Flow editor", async () => {
    writeStateFile(
      fx.flowDir,
      sampleState(fx.ws, {
        updatedAt: new Date(Date.now() - DAY_MS).toISOString(),
      }),
    );
    const { text } = await call();
    expect(text).toMatch(/no active Flow editor/i);
    expect(text).not.toContain("See [[q3-plan]]");
  });

  it("with a corrupt state file says so clearly and does not throw", async () => {
    fs.mkdirSync(fx.flowDir, { recursive: true });
    fs.writeFileSync(path.join(fx.flowDir, EDITOR_CONTEXT_FILE), "{not json");
    const { text } = await call();
    expect(text).toMatch(/no active Flow editor/i);
  });

  it("works for a document the graph does not know (no crash)", async () => {
    writeStateFile(
      fx.flowDir,
      sampleState(fx.ws, { file: path.join(fx.ws, "brand-new.md") }),
    );
    const { text } = await call();
    expect(text).toContain("brand-new.md");
  });
});
