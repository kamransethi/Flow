/** @jest-environment node */
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
} from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { Readable } from "stream";
import {
  handleMcpMessage,
  MCP_TOOL_NAMES,
  parseMcpArgs,
  runMcpServer,
} from "../../cli/mcp";
import { CLI_VERSION } from "../../cli/version";
import {
  annotationsFor,
  CAPABILITY_BY_STEM,
  mcpCapabilities,
  toolNameOf,
} from "../../shared/toolRegistry";
import { buildSideBundles } from "../helpers/sideBundles";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function fixture(): { ws: string; storageRoot: string } {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "flow-mcp-test-")),
  );
  roots.push(root);
  const ws = path.join(root, "vault");
  fs.mkdirSync(path.join(ws, "projects"), { recursive: true });
  fs.mkdirSync(path.join(ws, "templates"), { recursive: true });
  fs.writeFileSync(
    path.join(ws, "AGENTS.md"),
    "# Vault agents\n\nUse titles for every note.\n",
  );
  fs.writeFileSync(
    path.join(ws, "alpha.md"),
    "---\ntype: Project\ntags: [one]\n---\n# Alpha\n\nLinks to [[beta]] and [[missing]]. Unique body word. %% Dana: Confirm the date. %%\n",
  );
  fs.writeFileSync(
    path.join(ws, "beta.md"),
    "---\ntype: Note\n---\n# Beta\n\nSecond note. %% Priya: Add a source. %%\n",
  );
  fs.writeFileSync(path.join(ws, "projects", "gamma.md"), "# Gamma\n");
  fs.writeFileSync(
    path.join(ws, "templates", "guide.md"),
    "# {{title}}\n\nIntro.\n",
  );
  return { ws, storageRoot: path.join(root, "store") };
}

async function rpc(
  message: Record<string, unknown>,
  ws: string,
  storageRoot: string,
  activeVaults?: Map<string, string>,
  env: NodeJS.ProcessEnv = {},
  stderr?: (text: string) => void,
): Promise<Record<string, unknown> | null> {
  const raw = await handleMcpMessage(JSON.stringify(message), {
    cwd: ws,
    env,
    storageRoot,
    activeVaults,
    stderr,
  });
  return raw === null ? null : (JSON.parse(raw) as Record<string, unknown>);
}

function toolText(result: Record<string, unknown> | null): {
  text: string;
  isError?: boolean;
} {
  const r = result?.result as {
    content: Array<{ text: string }>;
    isError?: boolean;
  };
  return { text: r.content[0].text, isError: r.isError };
}

async function call(
  name: string,
  args: Record<string, unknown>,
  ws: string,
  storageRoot: string,
): Promise<{ text: string; isError?: boolean; json: unknown }> {
  const res = await rpc(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    },
    ws,
    storageRoot,
  );
  const out = toolText(res);
  let json: unknown;
  try {
    json = JSON.parse(out.text);
  } catch {
    json = undefined;
  }
  return { ...out, json };
}

const snapshot = (ws: string): Record<string, string> => {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else out[path.relative(ws, abs)] = fs.readFileSync(abs, "utf8");
    }
  };
  walk(ws);
  return out;
};

let restoreDist: string | undefined;
beforeAll(() => {
  buildSideBundles();
  restoreDist = process.env.FLOW_DIST_DIR;
});

afterAll(() => {
  if (restoreDist === undefined) delete process.env.FLOW_DIST_DIR;
  else process.env.FLOW_DIST_DIR = restoreDist;
});

describe("flow mcp adapter (canonical registry)", () => {
  it("answers initialize, ignores notifications and lists 23 canonical tools", async () => {
    const { ws, storageRoot } = fixture();
    const init = await rpc(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2024-11-05" },
      },
      ws,
      storageRoot,
    );
    expect(init).toMatchObject({
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "flow", version: CLI_VERSION },
      },
    });
    expect(
      await rpc(
        { jsonrpc: "2.0", method: "notifications/initialized" },
        ws,
        storageRoot,
      ),
    ).toBeNull();
    const list = await rpc(
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      ws,
      storageRoot,
    );
    const tools = (
      list?.result as {
        tools: Array<{
          name: string;
          description: string;
          annotations: Record<string, boolean>;
          inputSchema: { properties: Record<string, unknown> };
        }>;
      }
    ).tools;
    expect(tools.map((t) => t.name)).toEqual(MCP_TOOL_NAMES);
    expect(tools).toHaveLength(23);
    expect(tools.map((t) => t.name)).toEqual(
      mcpCapabilities().map((c) => toolNameOf(c.stem)),
    );
    for (const tool of tools) {
      const cap = CAPABILITY_BY_STEM.get(tool.name.replace(/^flow_/, ""))!;
      expect(tool.description).toBe(cap.description);
      expect(tool.annotations).toEqual(annotationsFor(cap.hints));
      expect(tool.inputSchema.properties).toEqual({
        ...cap.inputSchema.properties,
      });
    }
    expect(
      tools.find((t) => t.name === "flow_attach_vault")?.annotations,
    ).toMatchObject({
      idempotentHint: false,
      readOnlyHint: false,
    });
  });

  it("reads vault overview context, docs, search, comments and suggestions", async () => {
    const { ws, storageRoot } = fixture();
    const overview = await call(
      "flow_vault_overview",
      { include: ["tags", "properties", "context"] },
      ws,
      storageRoot,
    );
    expect(overview.isError).toBeUndefined();
    expect(overview.json).toMatchObject({
      documents: 5,
      context: {
        instructions: { path: "AGENTS.md" },
        folders: expect.arrayContaining([{ path: "projects", documents: 1 }]),
      },
    });
    expect(
      (overview.json as { context: { recentDocs: Array<{ path: string }> } })
        .context.recentDocs.length,
    ).toBeGreaterThan(0);
    expect(JSON.stringify(overview.json)).toContain("Vault agents");

    const search = await call(
      "flow_search_docs",
      { query: "Unique body" },
      ws,
      storageRoot,
    );
    expect(JSON.stringify(search.json)).toContain("alpha.md");

    const doc = await call("flow_get_doc", { doc: "alpha" }, ws, storageRoot);
    expect(doc.json).toMatchObject({
      found: true,
      mtimeMs: expect.any(Number),
    });

    const one = await call(
      "flow_review_comments",
      { doc: "alpha" },
      ws,
      storageRoot,
    );
    expect(one.json).toMatchObject({ file: "alpha.md", total: 1 });
    const all = await call("flow_review_comments", {}, ws, storageRoot);
    expect(all.json).toMatchObject({ totalFiles: 2, totalComments: 2 });
    expect(
      (all.json as { files: Array<{ file: string; total: number }> }).files,
    ).toEqual([
      expect.objectContaining({ file: "alpha.md", total: 1 }),
      expect.objectContaining({ file: "beta.md", total: 1 }),
    ]);

    const suggestions = await call(
      "flow_suggest_links",
      { doc: "alpha" },
      ws,
      storageRoot,
    );
    expect(suggestions.json).toMatchObject({ found: true });
  });

  it("previews every write with dry_run and applies with mtime guards", async () => {
    const { ws, storageRoot } = fixture();
    await call("flow_vault_overview", {}, ws, storageRoot);
    const before = snapshot(ws);
    const storageBefore = snapshot(storageRoot);
    const writes: Array<[string, Record<string, unknown>]> = [
      [
        "flow_fix_broken_link",
        { file: "alpha.md", target: "missing", replacement: "beta" },
      ],
      ["flow_add_related_link", { file: "beta.md", target: "alpha" }],
      ["flow_add_tag", { file: "alpha.md", tag: "reviewed" }],
      [
        "flow_set_property",
        { file: "alpha.md", key: "status", value: "draft" },
      ],
      [
        "flow_create_note",
        {
          path: "projects/new.md",
          template: "templates/guide.md",
          title: "New Guide",
        },
      ],
      [
        "flow_update_note",
        { file: "alpha.md", content: "# Alpha\n\nRewritten.\n" },
      ],
      ["flow_append_note", { file: "beta.md", content: "\nMore.\n" }],
    ];
    for (const [name, args] of writes) {
      const preview = await call(
        name,
        { ...args, dry_run: true },
        ws,
        storageRoot,
      );
      expect(preview.isError).toBeUndefined();
      expect(preview.json).toMatchObject({ dryRun: true });
      expect(preview.json).toHaveProperty("preview");
      expect(snapshot(ws)).toEqual(before);
      expect(snapshot(storageRoot)).toEqual(storageBefore);
    }
    const bareTag = await call(
      "flow_add_tag",
      { file: "alpha", tag: "reviewed" },
      ws,
      storageRoot,
    );
    expect(bareTag.isError).toBeUndefined();
    expect(fs.readFileSync(path.join(ws, "alpha.md"), "utf8")).toContain(
      "reviewed",
    );

    const created = await call(
      "flow_create_note",
      {
        path: "projects/new.md",
        template: "templates/guide.md",
        title: "New Guide",
      },
      ws,
      storageRoot,
    );
    expect(created.isError).toBeUndefined();
    expect(fs.readFileSync(path.join(ws, "projects", "new.md"), "utf8")).toBe(
      "# New Guide\n\nIntro.\n",
    );
    const overwrite = await call(
      "flow_create_note",
      { path: "projects/new.md", content: "x" },
      ws,
      storageRoot,
    );
    expect(overwrite.isError).toBe(true);
    expect(
      fs.readFileSync(path.join(ws, "projects", "new.md"), "utf8"),
    ).toContain("New Guide");

    const doc = await call("flow_get_doc", { doc: "beta.md" }, ws, storageRoot);
    const mtime = (doc.json as { mtimeMs: number }).mtimeMs;
    const stale = await call(
      "flow_update_note",
      { file: "beta.md", content: "stale\n", expected_mtime: mtime - 1 },
      ws,
      storageRoot,
    );
    expect(stale.isError).toBe(true);
    expect(stale.text).toContain("changed on disk");
    const updated = await call(
      "flow_update_note",
      {
        file: "beta.md",
        content: "---\ntitle: B\n---\n# Beta\n",
        expected_mtime: mtime,
      },
      ws,
      storageRoot,
    );
    expect(updated.isError).toBeUndefined();
    const appended = await call(
      "flow_append_note",
      { file: "beta.md", content: "\nAppended.\n" },
      ws,
      storageRoot,
    );
    expect(appended.isError).toBeUndefined();
    expect(fs.readFileSync(path.join(ws, "beta.md"), "utf8")).toContain(
      "Appended.",
    );

    const linked = await call(
      "flow_add_related_link",
      { file: "beta.md", target: "alpha" },
      ws,
      storageRoot,
    );
    expect(linked.isError).toBeUndefined();
    const again = await call(
      "flow_add_related_link",
      { file: "beta.md", target: "alpha" },
      ws,
      storageRoot,
    );
    expect(again.json).toMatchObject({ changed: false });

    const fixed = await call(
      "flow_fix_broken_link",
      { file: "beta.md", target: "alpha", replacement: "projects/gamma" },
      ws,
      storageRoot,
    );
    expect(fixed.isError).toBeUndefined();
    expect(fs.readFileSync(path.join(ws, "beta.md"), "utf8")).toContain(
      "projects/gamma",
    );
  });

  it("ports validation, reading, icons and syntax tools to MCP", async () => {
    const { ws, storageRoot } = fixture();
    fs.writeFileSync(path.join(ws, "bad.md"), "# Bad\n\n==highlight==\n");
    const issues = await call(
      "flow_find_issues",
      { kind: "unlinked_docs" },
      ws,
      storageRoot,
    );
    expect(issues.json).toMatchObject({ kind: "unlinked_docs" });
    const isolated = await call(
      "flow_find_issues",
      { kind: "isolated_docs", include_similarity_hints: true },
      ws,
      storageRoot,
    );
    expect(isolated.json).toMatchObject({ kind: "isolated_docs" });

    const markdown = await call(
      "flow_validate_markdown",
      { content: "Ship ==Friday==\n" },
      ws,
      storageRoot,
    );
    expect(markdown.json).toMatchObject({
      issues: [expect.objectContaining({ code: "FM001" })],
    });

    const diagram = await call(
      "flow_validate_diagram",
      { kind: "mermaid", source: "flowchart LR\n  A --> B" },
      ws,
      storageRoot,
    );
    expect(diagram.json).toMatchObject({ kind: "mermaid", valid: true });

    fs.writeFileSync(path.join(ws, "arch.d2"), "a -> b");
    const summary = await call(
      "flow_get_diagram",
      { path: "arch.d2" },
      ws,
      storageRoot,
    );
    expect(summary.json).toMatchObject({ kind: "d2", source: "a -> b" });

    const syntax = await call(
      "flow_diagram_syntax",
      { kind: "d2" },
      ws,
      storageRoot,
    );
    expect((syntax.json as { text: string }).text).toContain("D2 source");

    // A fixture dist so the icon search commands need no build output.
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), "flow-mcp-dist-"));
    roots.push(dist);
    fs.mkdirSync(path.join(dist, "icons"), { recursive: true });
    fs.writeFileSync(
      path.join(dist, "icons", "index.json"),
      JSON.stringify({
        version: 1,
        icons: [["codicon", "rocket", "launch", "general", 0]],
      }),
    );
    fs.mkdirSync(path.join(dist, "side-bundles", "ofk-data"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(dist, "side-bundles", "ofk-data", "icons.json"),
      "[]",
    );
    process.env.FLOW_DIST_DIR = dist;
    const icons = await call(
      "flow_search_icons",
      { query: "rocket", target: "markdown" },
      ws,
      storageRoot,
    );
    expect(icons.json).toMatchObject({
      results: [expect.objectContaining({ name: "rocket" })],
    });
  });

  it("lists and attaches session vaults with doc counts and workspace addressing", async () => {
    const { ws, storageRoot } = fixture();
    const other = fs.mkdtempSync(path.join(os.tmpdir(), "flow-mcp-vault-"));
    roots.push(other);
    fs.writeFileSync(path.join(other, "note.md"), "# Other\n");
    const activeVaults = new Map<string, string>([[ws, path.basename(ws)]]);
    const listed = await rpc(
      {
        jsonrpc: "2.0",
        id: 40,
        method: "tools/call",
        params: { name: "flow_list_vaults", arguments: {} },
      },
      ws,
      storageRoot,
      activeVaults,
    );
    expect(JSON.parse(toolText(listed).text)).toMatchObject({
      vaults: [
        expect.objectContaining({
          path: ws,
          hasAgentInstructions: true,
          documentCount: 5,
        }),
      ],
    });
    const attached = await rpc(
      {
        jsonrpc: "2.0",
        id: 41,
        method: "tools/call",
        params: {
          name: "flow_attach_vault",
          arguments: { path: other, label: "Other" },
        },
      },
      ws,
      storageRoot,
      activeVaults,
    );
    expect(JSON.parse(toolText(attached).text)).toMatchObject({
      path: fs.realpathSync(other),
      label: "Other",
    });
    const nested = await rpc(
      {
        jsonrpc: "2.0",
        id: 42,
        method: "tools/call",
        params: { name: "flow_attach_vault", arguments: { path: other } },
      },
      ws,
      storageRoot,
      activeVaults,
    );
    expect(toolText(nested).isError).toBe(true);
    const searched = await rpc(
      {
        jsonrpc: "2.0",
        id: 43,
        method: "tools/call",
        params: {
          name: "flow_search_docs",
          arguments: { query: "Other", workspace: other },
        },
      },
      ws,
      storageRoot,
      activeVaults,
    );
    expect(toolText(searched).text).toContain("note.md");
  });

  it("reports errors for unknown tools, bad arguments, missing vaults and failed commands", async () => {
    const { ws, storageRoot } = fixture();
    const unknown = await rpc(
      {
        jsonrpc: "2.0",
        id: 50,
        method: "tools/call",
        params: { name: "search_notes", arguments: { query: "x" } },
      },
      ws,
      storageRoot,
    );
    expect(toolText(unknown).isError).toBe(true);
    expect(toolText(unknown).text).toContain("Unknown tool");
    const badType = await call(
      "flow_list_docs",
      { limit: "many" },
      ws,
      storageRoot,
    );
    expect(badType.isError).toBe(true);
    expect(badType.text).toContain("limit must be a number");
    const missing = await call(
      "flow_get_doc",
      { doc: "nope.md" },
      ws,
      storageRoot,
    );
    expect(missing.isError).toBe(true);
    expect(missing.text).toContain('"found": false');
    const dash = await call(
      "flow_search_docs",
      { query: "--dash" },
      ws,
      storageRoot,
    );
    expect(dash.isError).toBeUndefined();
    const container = await rpc(
      {
        jsonrpc: "2.0",
        id: 51,
        method: "tools/call",
        params: { name: "flow_list_docs", arguments: {} },
      },
      path.dirname(ws),
      storageRoot,
    );
    expect(toolText(container).isError).toBe(true);
    expect(toolText(container).text).toContain("No active vault");
  });

  it("warns on malformed workspace settings", async () => {
    const { ws, storageRoot } = fixture();
    fs.mkdirSync(path.join(ws, ".vscode"), { recursive: true });
    fs.writeFileSync(path.join(ws, ".vscode", "settings.json"), "{ broken");
    let err = "";
    const res = await rpc(
      {
        jsonrpc: "2.0",
        id: 60,
        method: "tools/call",
        params: { name: "flow_vault_overview", arguments: {} },
      },
      ws,
      storageRoot,
      undefined,
      {},
      (t) => {
        err += t;
      },
    );
    expect(toolText(res).isError).toBeUndefined();
    expect(err).toContain("malformed workspace settings");
  });

  it("runs the stdio handshake and preserves leading-dash positional values", async () => {
    const { ws, storageRoot } = fixture();
    const input = Readable.from(
      `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })}\n` +
        `${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" })}\n`,
    );
    const lines: string[] = [];
    const code = await runMcpServer({
      stdin: input as never,
      stdout: (line) => lines.push(line),
      cwd: ws,
      env: { FLOW_WORKSPACE_PATH: ws },
      storageRoot,
    });
    expect(code).toBe(0);
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[1]).result.tools).toHaveLength(23);
  });

  it("parses mcp arguments and rejects unknown ones", () => {
    expect(parseMcpArgs(["--help"])).toEqual({ help: true });
    expect(parseMcpArgs(["--workspace", "/tmp/v"])).toEqual({
      help: false,
      workspace: "/tmp/v",
    });
    expect(parseMcpArgs(["--workspace=/tmp/v"]).workspace).toBe("/tmp/v");
    expect(parseMcpArgs(["--nope"]).error).toContain("Unknown argument");
    expect(parseMcpArgs(["--workspace"]).error).toContain("needs a value");
  });

  it("rejects unknown tools and CLI failures as isError", async () => {
    const { ws, storageRoot } = fixture();
    const bad = await rpc(
      {
        jsonrpc: "2.0",
        id: 70,
        method: "tools/call",
        params: {
          name: "flow_fix_broken_link",
          arguments: { file: "../x.md", target: "a", replacement: "b" },
        },
      },
      ws,
      storageRoot,
    );
    expect(toolText(bad).isError).toBe(true);
  });
});
