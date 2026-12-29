/** @jest-environment node */
/**
 * Spec 140 AC10, LM side: write tools confirm before they act (prepareInvocation
 * confirmationMessages name the file and the change) and do exactly what their
 * names say (shared scenarios in helpers/writeToolScenarios).
 */
import * as fs from "fs";
import * as path from "path";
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
import { resolveGraphJsonPath } from "../../../core/graph/storagePaths";

jest.mock("../../../core/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));

const WRITE_TOOLS = [
  "flow_fix_broken_link",
  "flow_add_related_link",
  "flow_add_tag",
  "flow_set_property",
  "flow_create_note",
  "flow_update_note",
  "flow_append_note",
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
    (
      vscode.workspace as unknown as { workspaceFolders: unknown }
    ).workspaceFolders = [{ uri: { fsPath: fx.ws }, name: "vault", index: 0 }];
    tools = captureLmTools();
  });

  it("registers all seven write tools", () => {
    for (const n of WRITE_TOOLS) expect(tools.has(n)).toBe(true);
  });

  const INPUTS: Record<string, Record<string, unknown>> = {
    flow_fix_broken_link: {
      file: "roadmap.md",
      target: "q3-plan",
      replacement: "okrs",
      workspace: "",
    },
    flow_add_related_link: {
      file: "lonely.md",
      target: "roadmap.md",
      workspace: "",
    },
    flow_add_tag: { file: "roadmap.md", tag: "urgent", workspace: "" },
    flow_set_property: {
      file: "roadmap.md",
      key: "status",
      value: "draft",
      workspace: "",
    },
    flow_create_note: {
      path: "q3-plan.md",
      title: "Q3 plan",
      workspace: "",
    },
    flow_update_note: {
      file: "roadmap.md",
      content: "# Replaced\n",
      workspace: "",
    },
    flow_append_note: {
      file: "roadmap.md",
      content: "\nMore.\n",
      workspace: "",
    },
  };
  const MENTION: Record<string, string[]> = {
    flow_fix_broken_link: ["roadmap.md", "q3-plan", "okrs"],
    flow_add_related_link: ["lonely.md", "roadmap.md"],
    flow_add_tag: ["roadmap.md", "urgent"],
    flow_set_property: ["roadmap.md", "status", "draft"],
    flow_create_note: ["q3-plan.md"],
    flow_update_note: ["roadmap.md"],
    flow_append_note: ["roadmap.md"],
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

  it("dry-run tools skip confirmation and write nothing", async () => {
    const dryInputs: Array<[string, Record<string, unknown>]> = [
      [
        "flow_fix_broken_link",
        { ...INPUTS.flow_fix_broken_link, file: "roadmap.md" },
      ],
      ["flow_add_related_link", INPUTS.flow_add_related_link],
      ["flow_add_tag", INPUTS.flow_add_tag],
      ["flow_set_property", INPUTS.flow_set_property],
      [
        "flow_create_note",
        { path: "new-dry.md", template: "roadmap.md", title: "Dry" },
      ],
      ["flow_update_note", INPUTS.flow_update_note],
      ["flow_append_note", INPUTS.flow_append_note],
    ];
    for (const [name, input] of dryInputs) {
      const prepared = await prepareLm(tools, name, {
        ...input,
        dry_run: true,
        workspace: fx.ws,
      });
      expect(prepared.confirmationMessages).toBeUndefined();
      const before = fx.snapshot();
      const res = await invokeLm(tools, name, {
        ...input,
        dry_run: true,
        workspace: fx.ws,
      });
      expect(res.json).toMatchObject({ dryRun: true });
      expect(res.json).toHaveProperty("preview");
      expect(fx.snapshot()).toEqual(before);
    }
  });
});

describe("LM bare-name resolution parity (spec 247)", () => {
  let fx: ToolFixture;
  beforeAll(() => {
    fx = createToolFixture();
    (
      vscode.workspace as unknown as { workspaceFolders: unknown }
    ).workspaceFolders = [{ uri: { fsPath: fx.ws }, name: "vault", index: 0 }];
    tools = captureLmTools();
  });
  afterAll(() => fx.cleanup());

  it("resolves unique bare file and template names like CLI/MCP", async () => {
    await invokeLm(tools, "flow_add_tag", {
      file: "roadmap",
      tag: "bare",
      workspace: fx.ws,
    });
    expect(fx.read("roadmap.md")).toContain("bare");
    await invokeLm(tools, "flow_set_property", {
      file: "roadmap",
      key: "status",
      value: "draft",
      workspace: fx.ws,
    });
    expect(fx.read("roadmap.md")).toContain("status: draft");
    const fixed = await invokeLm(tools, "flow_fix_broken_link", {
      file: "roadmap",
      target: "q3-plan",
      replacement: "okrs",
      workspace: fx.ws,
    });
    expect((fixed.json as { error?: string }).error).toBeUndefined();
    expect(fx.read("roadmap.md")).not.toContain("[[q3-plan]]");
    const mtime = fs.statSync(path.join(fx.ws, "okrs.md")).mtimeMs;
    await invokeLm(tools, "flow_update_note", {
      file: "okrs",
      content: "# OKRs\n\nUpdated.\n",
      expected_mtime: mtime,
      workspace: fx.ws,
    });
    await invokeLm(tools, "flow_append_note", {
      file: "okrs",
      content: "\nAppended.\n",
      workspace: fx.ws,
    });
    expect(fx.read("okrs.md")).toBe("# OKRs\n\nUpdated.\n\nAppended.\n");
    const created = await invokeLm(tools, "flow_create_note", {
      path: "from-bare-template.md",
      template: "roadmap",
      title: "Bare Template",
      workspace: fx.ws,
    });
    expect((created.json as { error?: string }).error).toBeUndefined();
    expect(fx.exists("from-bare-template.md")).toBe(true);
  });
});

describe("LM write tools without graph.json (spec 247 regression)", () => {
  let fx: ToolFixture;
  beforeAll(() => {
    tools = captureLmTools();
  });
  beforeEach(() => {
    fx = createToolFixture(
      {
        "note.md": "# Note\n\n[[old]]\n",
        "replacement.md": "# Replacement\n",
      },
      { writeGraph: false },
    );
    (
      vscode.workspace as unknown as { workspaceFolders: unknown }
    ).workspaceFolders = [{ uri: { fsPath: fx.ws }, name: "vault", index: 0 }];
  });
  afterEach(() => fx.cleanup());

  it("runs explicit-path writes without loading graph.json", async () => {
    expect(fs.existsSync(resolveGraphJsonPath(fx.ws))).toBe(false);
    const tagged = await invokeLm(tools, "flow_add_tag", {
      file: "note.md",
      tag: "explicit",
      workspace: fx.ws,
    });
    expect((tagged.json as { error?: string }).error).toBeUndefined();
    expect(fx.read("note.md")).toContain("explicit");
    const updated = await invokeLm(tools, "flow_update_note", {
      file: "note.md",
      content: "# Updated\n",
      workspace: fx.ws,
    });
    expect((updated.json as { error?: string }).error).toBeUndefined();
    expect(fx.read("note.md")).toBe("# Updated\n");
    expect(fs.existsSync(resolveGraphJsonPath(fx.ws))).toBe(false);
  });

  it("runs dry-run previews without graph.json and writes nothing", async () => {
    const before = fx.snapshot();
    const fix = await invokeLm(tools, "flow_fix_broken_link", {
      file: "note.md",
      target: "old",
      replacement: "replacement.md",
      dry_run: true,
      workspace: fx.ws,
    });
    expect(fix.json).toMatchObject({
      dryRun: true,
      preview: expect.any(String),
    });
    const created = await invokeLm(tools, "flow_create_note", {
      path: "draft.md",
      content: "# Draft\n",
      dry_run: true,
      workspace: fx.ws,
    });
    expect(created.json).toMatchObject({
      dryRun: true,
      absolutePath: path.join(fx.ws, "draft.md"),
      changed: true,
      preview: "# Draft\n",
    });
    const blankTemplate = await invokeLm(tools, "flow_create_note", {
      path: "blank-template.md",
      template: "   ",
      workspace: fx.ws,
    });
    expect((blankTemplate.json as { error?: string }).error).toContain(
      "template must be a non-empty string.",
    );
    expect(fx.snapshot()).toEqual(before);
    expect(fs.existsSync(resolveGraphJsonPath(fx.ws))).toBe(false);
  });
});

describe("LM new write tools (spec 247)", () => {
  let fx: ToolFixture;
  beforeAll(() => {
    fx = createToolFixture();
    (
      vscode.workspace as unknown as { workspaceFolders: unknown }
    ).workspaceFolders = [{ uri: { fsPath: fx.ws }, name: "vault", index: 0 }];
    tools = captureLmTools();
  });
  afterAll(() => fx.cleanup());

  it("adds a related link idempotently", async () => {
    const first = await invokeLm(tools, "flow_add_related_link", {
      file: "lonely.md",
      target: "roadmap",
      workspace: fx.ws,
    });
    expect((first.json as { changed: boolean }).changed).toBe(true);
    expect(fx.read("lonely.md")).toContain("[[roadmap]]");
    const second = await invokeLm(tools, "flow_add_related_link", {
      file: "lonely.md",
      target: "roadmap",
      workspace: fx.ws,
    });
    expect((second.json as { changed: boolean }).changed).toBe(false);
  });

  it("updates and appends with the mtime guard", async () => {
    const before = fx.read("okrs.md");
    const stale = await invokeLm(tools, "flow_update_note", {
      file: "okrs.md",
      content: "new\n",
      expected_mtime: 1,
      workspace: fx.ws,
    });
    expect((stale.json as { error?: string }).error).toContain(
      "changed on disk",
    );
    expect(fx.read("okrs.md")).toBe(before);
    const mtime = fs.statSync(path.join(fx.ws, "okrs.md")).mtimeMs;
    const updated = await invokeLm(tools, "flow_update_note", {
      file: "okrs.md",
      content: "# OKRs\n\nUpdated.\n",
      expected_mtime: mtime,
      workspace: fx.ws,
    });
    expect((updated.json as { error?: string }).error).toBeUndefined();
    const appended = await invokeLm(tools, "flow_append_note", {
      file: "okrs.md",
      content: "\nAppended.\n",
      workspace: fx.ws,
    });
    expect((appended.json as { error?: string }).error).toBeUndefined();
    expect(fx.read("okrs.md")).toBe("# OKRs\n\nUpdated.\n\nAppended.\n");
  });
});
