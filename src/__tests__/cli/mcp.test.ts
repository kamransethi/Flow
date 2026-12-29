/** @jest-environment node */
import { afterEach, describe, expect, it } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { Readable } from "stream";
import {
  handleMcpMessage,
  MCP_TOOL_NAMES,
  parseMcpArgs,
  runMcpServer,
  toolsListPayload,
} from "../../cli/mcp";
import { CLI_VERSION } from "../../cli/version";
import { TOOL_CATALOG, type ToolName } from "../../shared/toolCatalog";
import type { ToolAnnotations } from "../../shared/toolHints";

const RO: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const EXPECTED_MCP_ANNOTATIONS: Record<string, ToolAnnotations> = {
  search_notes: RO,
  get_vault_context: RO,
  list_vaults: RO,
  attach_vault: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  get_note: RO,
  create_note: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  update_note: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  append_to_note: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  flow_overview: RO,
  flow_list: RO,
  flow_search: RO,
  flow_doc: RO,
  flow_comments: RO,
  flow_neighbourhood: RO,
  flow_blast: RO,
  flow_issues: RO,
  flow_orphans: RO,
  flow_unlinked: RO,
  flow_suggest: RO,
  flow_fix_link: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_add_tag: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_set_property: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  flow_link: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
};

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function fixture(): { ws: string; storageRoot: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "flow-mcp-test-"));
  roots.push(root);
  const ws = path.join(root, "vault");
  fs.mkdirSync(path.join(ws, "projects"), { recursive: true });
  fs.writeFileSync(
    path.join(ws, "AGENTS.md"),
    "# Vault agents\n\nUse titles for every note.\n",
  );
  fs.writeFileSync(
    path.join(ws, "alpha.md"),
    "---\ntype: Project\ntags: [one]\n---\n# Alpha\n\nLinks to [[beta]]. Unique body word.\n",
  );
  fs.writeFileSync(
    path.join(ws, "beta.md"),
    "---\ntype: Note\n---\n# Beta\n\nSecond note.\n",
  );
  fs.writeFileSync(path.join(ws, "projects", "gamma.md"), "# Gamma\n");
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

describe("flow mcp adapter", () => {
  it("answers initialize, ignores notifications, and lists Tolaria + Flow tools", async () => {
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
      jsonrpc: "2.0",
      id: 1,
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
      list?.result as { tools: Array<{ name: string }> }
    ).tools.map((t) => t.name);
    expect(tools).toEqual(MCP_TOOL_NAMES);
    expect(tools).toEqual(
      expect.arrayContaining([
        "search_notes",
        "get_vault_context",
        "list_vaults",
        "attach_vault",
        "get_note",
        "create_note",
        "update_note",
        "append_to_note",
        "flow_overview",
        "flow_doc",
        "flow_search",
        "flow_link",
      ]),
    );
  });

  it("emits all four annotations for all 23 tools in tools/list", async () => {
    const { ws, storageRoot } = fixture();
    const list = await rpc(
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      ws,
      storageRoot,
    );
    const tools = (
      list?.result as {
        tools: Array<{ name: string; annotations: Record<string, unknown> }>;
      }
    ).tools;
    expect(tools).toHaveLength(23);
    expect(tools.map((t) => t.name).sort()).toEqual(
      Object.keys(EXPECTED_MCP_ANNOTATIONS).sort(),
    );
    for (const tool of tools) {
      for (const key of [
        "readOnlyHint",
        "destructiveHint",
        "idempotentHint",
        "openWorldHint",
      ]) {
        expect(typeof tool.annotations[key]).toBe("boolean");
      }
      expect(tool.annotations).toEqual(EXPECTED_MCP_ANNOTATIONS[tool.name]);
    }
    expect(
      tools.find((t) => t.name === "attach_vault")?.annotations,
    ).toMatchObject({ idempotentHint: false });
  });

  it("matches hint values on the four overlapping write tools across surfaces", () => {
    const mcpByName = new Map(toolsListPayload().tools.map((t) => [t.name, t]));
    const pairs: Array<[ToolName, string]> = [
      ["flow_fix_broken_link", "flow_fix_link"],
      ["flow_add_tag", "flow_add_tag"],
      ["flow_set_property", "flow_set_property"],
      ["flow_create_note_from_template", "create_note"],
    ];
    for (const [lmName, mcpName] of pairs) {
      const lm = TOOL_CATALOG.find((t) => t.name === lmName);
      const mcp = mcpByName.get(mcpName);
      expect(lm).toBeDefined();
      expect(mcp).toBeDefined();
      expect(mcp?.annotations).toEqual(lm?.annotations);
    }
  });

  it("matches Tolaria contracts for search, note read, and vault context", async () => {
    const { ws, storageRoot } = fixture();
    const search = await rpc(
      {
        jsonrpc: "2.0",
        id: 10,
        method: "tools/call",
        params: { name: "search_notes", arguments: { query: "Unique body" } },
      },
      ws,
      storageRoot,
    );
    const searchText = toolText(search);
    expect(searchText.isError).toBeUndefined();
    expect(searchText.text).toContain("**Alpha** (vault / alpha.md)");

    const note = await rpc(
      {
        jsonrpc: "2.0",
        id: 11,
        method: "tools/call",
        params: { name: "get_note", arguments: { path: "alpha.md" } },
      },
      ws,
      storageRoot,
    );
    const noteBody = JSON.parse(toolText(note).text);
    expect(noteBody).toMatchObject({
      path: "alpha.md",
      frontmatter: { type: "Project", tags: ["one"] },
      mtimeMs: expect.any(Number),
      tags: expect.any(Array),
    });
    expect(noteBody.content).toContain("Unique body word.");
    expect(noteBody.content.startsWith("---")).toBe(false);

    const context = await rpc(
      {
        jsonrpc: "2.0",
        id: 12,
        method: "tools/call",
        params: { name: "get_vault_context", arguments: {} },
      },
      ws,
      storageRoot,
    );
    const contextBody = JSON.parse(toolText(context).text);
    expect(contextBody).toMatchObject({
      noteCount: 3,
      types: ["Note", "Project"],
      folders: ["projects"],
      vaultPath: ws,
    });
    expect(contextBody.agentInstructions.content).toContain("Vault agents");
    expect(contextBody.recentNotes[0]).toHaveProperty("path");
  });

  it("creates, updates with expectedMtime, and appends notes", async () => {
    const { ws, storageRoot } = fixture();
    const created = await rpc(
      {
        jsonrpc: "2.0",
        id: 20,
        method: "tools/call",
        params: {
          name: "create_note",
          arguments: {
            path: "projects/new.md",
            title: "New Project",
            type: "Project",
          },
        },
      },
      ws,
      storageRoot,
    );
    const createdBody = JSON.parse(toolText(created).text);
    expect(createdBody).toMatchObject({
      path: "projects/new.md",
      absolutePath: path.resolve(ws, "projects/new.md"),
      vaultPath: ws,
    });
    const initial = fs.readFileSync(
      path.join(ws, "projects", "new.md"),
      "utf8",
    );
    expect(initial).toContain('type: "Project"');
    expect(initial).toContain("# New Project");

    const note = await rpc(
      {
        jsonrpc: "2.0",
        id: 21,
        method: "tools/call",
        params: { name: "get_note", arguments: { path: "beta.md" } },
      },
      ws,
      storageRoot,
    );
    const beta = JSON.parse(toolText(note).text);
    const updated = await rpc(
      {
        jsonrpc: "2.0",
        id: 22,
        method: "tools/call",
        params: {
          name: "update_note",
          arguments: {
            path: "beta.md",
            content: "---\ntitle: Frontmatter\n---\n# Beta\n\nBody.\n",
            expectedMtime: beta.mtimeMs,
          },
        },
      },
      ws,
      storageRoot,
    );
    expect(toolText(updated).isError).toBeUndefined();
    expect(fs.readFileSync(path.join(ws, "beta.md"), "utf8")).toContain(
      "title: Frontmatter",
    );

    const appended = await rpc(
      {
        jsonrpc: "2.0",
        id: 23,
        method: "tools/call",
        params: {
          name: "append_to_note",
          arguments: { path: "beta.md", content: "\nAppended by MCP.\n" },
        },
      },
      ws,
      storageRoot,
    );
    expect(toolText(appended).isError).toBeUndefined();
    expect(fs.readFileSync(path.join(ws, "beta.md"), "utf8")).toContain(
      "Appended by MCP.",
    );
  });

  it("keeps Flow extras working and supports leading-dash values", async () => {
    const { ws, storageRoot } = fixture();
    const doc = await rpc(
      {
        jsonrpc: "2.0",
        id: 30,
        method: "tools/call",
        params: { name: "flow_doc", arguments: { note: "alpha" } },
      },
      ws,
      storageRoot,
    );
    expect(JSON.parse(toolText(doc).text)).toMatchObject({
      found: true,
      content: expect.stringContaining("Unique body word."),
    });
    const content = "---\ntitle: Frontmatter\n---\n# Alpha\n\nBody.\n";
    const realUpdate = await rpc(
      {
        jsonrpc: "2.0",
        id: 31,
        method: "tools/call",
        params: {
          name: "update_note",
          arguments: { path: "alpha", content },
        },
      },
      ws,
      storageRoot,
    );
    expect(toolText(realUpdate).isError).toBeUndefined();
    expect(fs.readFileSync(path.join(ws, "alpha.md"), "utf8")).toBe(content);

    const search = await rpc(
      {
        jsonrpc: "2.0",
        id: 32,
        method: "tools/call",
        params: { name: "flow_search", arguments: { query: "--dash" } },
      },
      ws,
      storageRoot,
    );
    expect(toolText(search).isError).toBeUndefined();
  });

  it("lists and attaches session vaults", async () => {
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
        params: { name: "list_vaults", arguments: {} },
      },
      ws,
      storageRoot,
      activeVaults,
    );
    expect(JSON.parse(toolText(listed).text)).toMatchObject({
      vaults: [
        expect.objectContaining({ path: ws, hasAgentInstructions: true }),
      ],
    });
    const attached = await rpc(
      {
        jsonrpc: "2.0",
        id: 41,
        method: "tools/call",
        params: {
          name: "attach_vault",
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
    expect(activeVaults.size).toBe(2);
    const relisted = await rpc(
      {
        jsonrpc: "2.0",
        id: 411,
        method: "tools/call",
        params: { name: "list_vaults", arguments: {} },
      },
      ws,
      storageRoot,
      activeVaults,
    );
    expect(JSON.parse(toolText(relisted).text)).toMatchObject({
      vaults: [
        expect.objectContaining({ path: ws }),
        expect.objectContaining({
          path: fs.realpathSync(other),
          label: "Other",
        }),
      ],
    });
    const searched = await rpc(
      {
        jsonrpc: "2.0",
        id: 412,
        method: "tools/call",
        params: {
          name: "search_notes",
          arguments: { query: "Other", vaultPath: other },
        },
      },
      ws,
      storageRoot,
      activeVaults,
    );
    expect(toolText(searched).text).toContain("(Other / note.md)");
    const nested = await rpc(
      {
        jsonrpc: "2.0",
        id: 42,
        method: "tools/call",
        params: {
          name: "attach_vault",
          arguments: { path: path.join(ws, "projects") },
        },
      },
      ws,
      storageRoot,
      activeVaults,
    );
    expect(toolText(nested).isError).toBe(true);
    const missing = await rpc(
      {
        jsonrpc: "2.0",
        id: 43,
        method: "tools/call",
        params: {
          name: "attach_vault",
          arguments: { path: path.join(ws, "absent") },
        },
      },
      ws,
      storageRoot,
      activeVaults,
    );
    expect(toolText(missing).isError).toBe(true);
    const attachedRead = await rpc(
      {
        jsonrpc: "2.0",
        id: 44,
        method: "tools/call",
        params: {
          name: "get_note",
          arguments: { path: "note.md", vaultPath: other },
        },
      },
      ws,
      storageRoot,
      activeVaults,
    );
    expect(toolText(attachedRead).isError).toBeUndefined();
    const inactive = await rpc(
      {
        jsonrpc: "2.0",
        id: 45,
        method: "tools/call",
        params: {
          name: "get_note",
          arguments: { path: "note.md", vaultPath: other },
        },
      },
      ws,
      storageRoot,
    );
    expect(toolText(inactive).isError).toBe(true);
    const traversal = await rpc(
      {
        jsonrpc: "2.0",
        id: 46,
        method: "tools/call",
        params: { name: "create_note", arguments: { path: "../escape.md" } },
      },
      ws,
      storageRoot,
    );
    expect(toolText(traversal).isError).toBe(true);

    // Default cwd vault is listed and cannot be shadowed by a nested attach.
    const defaultList = await rpc(
      {
        jsonrpc: "2.0",
        id: 47,
        method: "tools/call",
        params: { name: "list_vaults", arguments: {} },
      },
      ws,
      storageRoot,
    );
    expect(JSON.parse(toolText(defaultList).text)).toMatchObject({
      vaults: [expect.objectContaining({ path: fs.realpathSync(ws) })],
    });
    const nestedCwd = await rpc(
      {
        jsonrpc: "2.0",
        id: 48,
        method: "tools/call",
        params: {
          name: "attach_vault",
          arguments: { path: path.join(ws, "projects") },
        },
      },
      ws,
      storageRoot,
    );
    expect(toolText(nestedCwd).isError).toBe(true);
  });

  it("enforces the active-vault guard for Flow extras and prefers vaultPath", async () => {
    const { ws, storageRoot } = fixture();
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "flow-mcp-outside-"));
    roots.push(outside);
    fs.writeFileSync(path.join(outside, "secret.md"), "# Secret\n");
    const other = fs.mkdtempSync(path.join(os.tmpdir(), "flow-mcp-other-"));
    roots.push(other);
    fs.writeFileSync(path.join(other, "note.md"), "# Other\n");

    for (const call of [
      { name: "flow_doc", arguments: { note: "secret", workspace: outside } },
      { name: "flow_overview", arguments: { vaultPath: outside } },
      {
        name: "flow_add_tag",
        arguments: { file: "secret", tag: "x", workspace: outside },
      },
      { name: "search_notes", arguments: { query: "x", vaultPath: outside } },
      { name: "create_note", arguments: { path: "x.md", vaultPath: outside } },
      {
        name: "update_note",
        arguments: { path: "secret.md", content: "x", workspace: outside },
      },
      {
        name: "append_to_note",
        arguments: { path: "secret.md", content: "x", vaultPath: outside },
      },
    ]) {
      const res = await rpc(
        { jsonrpc: "2.0", id: 60, method: "tools/call", params: call },
        ws,
        storageRoot,
      );
      expect(toolText(res).isError).toBe(true);
      expect(toolText(res).text).toContain("not active in this MCP session");
    }

    const both = await rpc(
      {
        jsonrpc: "2.0",
        id: 61,
        method: "tools/call",
        params: {
          name: "flow_doc",
          arguments: {
            note: "alpha",
            workspace: other,
            vaultPath: ws,
          },
        },
      },
      ws,
      storageRoot,
    );
    expect(toolText(both).isError).toBeUndefined();
    expect(JSON.parse(toolText(both).text)).toMatchObject({ found: true });
  });

  it("parses BOM notes and validates MCP argument types", async () => {
    const { ws, storageRoot } = fixture();
    fs.writeFileSync(
      path.join(ws, "bom.md"),
      "\uFEFF---\ntitle: BOM Note\ntags: [orig]\n---\n# BOM\n\nBody.\n",
    );
    const note = await rpc(
      {
        jsonrpc: "2.0",
        id: 70,
        method: "tools/call",
        params: { name: "get_note", arguments: { path: "bom.md" } },
      },
      ws,
      storageRoot,
    );
    const body = JSON.parse(toolText(note).text);
    expect(body.frontmatter).toMatchObject({ title: "BOM Note" });
    expect(body.content).toContain("# BOM");
    expect(body.content.startsWith("---")).toBe(false);

    for (const call of [
      { name: "flow_overview", arguments: { tags: "yes" } },
      { name: "flow_list", arguments: { limit: "2" } },
      { name: "create_note", arguments: { path: "." } },
    ]) {
      const res = await rpc(
        { jsonrpc: "2.0", id: 71, method: "tools/call", params: call },
        ws,
        storageRoot,
      );
      expect(toolText(res).isError).toBe(true);
    }
  });

  it("uses FLOW_WORKSPACE_PATH as the default active vault", async () => {
    const { ws, storageRoot } = fixture();
    const other = fs.mkdtempSync(path.join(os.tmpdir(), "flow-mcp-env-"));
    roots.push(other);
    fs.writeFileSync(path.join(other, "note.md"), "# Env vault\n");
    const context = await rpc(
      {
        jsonrpc: "2.0",
        id: 80,
        method: "tools/call",
        params: { name: "get_vault_context", arguments: {} },
      },
      ws,
      storageRoot,
      undefined,
      { FLOW_WORKSPACE_PATH: other },
    );
    expect(JSON.parse(toolText(context).text)).toMatchObject({
      vaultPath: fs.realpathSync(other),
      noteCount: 1,
    });
  });

  it("starts without a default vault in a container cwd and allows attach", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "flow-mcp-container-"));
    roots.push(root);
    fs.writeFileSync(path.join(root, "body.md"), "# Body\n");
    const child = path.join(root, "vault");
    fs.mkdirSync(path.join(child, ".vscode"), { recursive: true });
    fs.writeFileSync(path.join(child, ".vscode", "settings.json"), "{}");
    fs.writeFileSync(path.join(child, "note.md"), "# Note\n");
    const storageRoot = path.join(root, "store");
    const activeVaults = new Map<string, string>();

    const refused = await rpc(
      {
        jsonrpc: "2.0",
        id: 90,
        method: "tools/call",
        params: { name: "flow_overview", arguments: {} },
      },
      root,
      storageRoot,
      activeVaults,
    );
    expect(toolText(refused).isError).toBe(true);
    expect(toolText(refused).text).toContain("No active vault");
    const listed = await rpc(
      {
        jsonrpc: "2.0",
        id: 91,
        method: "tools/call",
        params: { name: "list_vaults", arguments: {} },
      },
      root,
      storageRoot,
      activeVaults,
    );
    expect(JSON.parse(toolText(listed).text)).toEqual({ vaults: [] });
    const attached = await rpc(
      {
        jsonrpc: "2.0",
        id: 92,
        method: "tools/call",
        params: { name: "attach_vault", arguments: { path: child } },
      },
      root,
      storageRoot,
      activeVaults,
    );
    expect(toolText(attached).isError).toBeUndefined();
    const context = await rpc(
      {
        jsonrpc: "2.0",
        id: 93,
        method: "tools/call",
        params: { name: "get_vault_context", arguments: {} },
      },
      root,
      storageRoot,
      activeVaults,
    );
    expect(JSON.parse(toolText(context).text)).toMatchObject({
      vaultPath: fs.realpathSync(child),
      noteCount: 1,
    });
  });

  it("warns about malformed workspace settings on stderr in MCP", async () => {
    const { ws, storageRoot } = fixture();
    fs.mkdirSync(path.join(ws, ".vscode"), { recursive: true });
    fs.writeFileSync(
      path.join(ws, ".vscode", "settings.json"),
      '{ "flow.indexer.indexedFileTypes": [ broken',
    );
    let warnings = "";
    const context = await rpc(
      {
        jsonrpc: "2.0",
        id: 95,
        method: "tools/call",
        params: { name: "get_vault_context", arguments: {} },
      },
      ws,
      storageRoot,
      undefined,
      {},
      (text) => {
        warnings += text;
      },
    );
    expect(toolText(context).isError).toBeUndefined();
    expect(warnings).toContain("malformed workspace settings");
  });

  it("runs the stdio handshake and tools over newline-delimited JSON-RPC", async () => {
    const { ws, storageRoot } = fixture();
    const lines = [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2024-11-05" },
      },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "flow_doc", arguments: { note: "alpha" } },
      },
    ].map((message) => `${JSON.stringify(message)}\n`);
    const output: string[] = [];
    const code = await runMcpServer({
      stdin: Readable.from(lines),
      stdout: (line) => {
        output.push(line);
      },
      stderr: () => undefined,
      cwd: ws,
      env: {},
      storageRoot,
    });
    expect(code).toBe(0);
    expect(output).toHaveLength(3);
    const replies = output.map(
      (line) =>
        JSON.parse(line) as { id: number; result: Record<string, unknown> },
    );
    expect(replies[0]).toMatchObject({
      id: 1,
      result: { serverInfo: { name: "flow", version: CLI_VERSION } },
    });
    expect(
      (replies[1].result.tools as Array<{ name: string }>).map((t) => t.name),
    ).toEqual(MCP_TOOL_NAMES);
    expect(replies[2].id).toBe(3);
    expect(replies[2].result.isError).toBeUndefined();
  });

  it("parses mcp arguments and rejects unknown ones", () => {
    expect(parseMcpArgs([])).toEqual({ help: false, workspace: undefined });
    expect(parseMcpArgs(["--help"])).toEqual({
      help: true,
      workspace: undefined,
    });
    expect(parseMcpArgs(["--workspace", "vault"])).toEqual({
      help: false,
      workspace: "vault",
    });
    expect(parseMcpArgs(["--workspace=vault", "--help"])).toEqual({
      help: true,
      workspace: "vault",
    });
    expect(parseMcpArgs(["--workspace"]).error).toContain("needs a value");
    expect(parseMcpArgs(["--workspace", "--json"]).error).toContain(
      "needs a value",
    );
    expect(parseMcpArgs(["--bogus"]).error).toContain("Unknown argument");
  });

  it("returns isError for unknown tools and CLI failures", async () => {
    const { ws, storageRoot } = fixture();
    const unknown = await rpc(
      {
        jsonrpc: "2.0",
        id: 50,
        method: "tools/call",
        params: { name: "nope", arguments: {} },
      },
      ws,
      storageRoot,
    );
    expect(toolText(unknown).isError).toBe(true);
    const missing = await rpc(
      {
        jsonrpc: "2.0",
        id: 51,
        method: "tools/call",
        params: { name: "flow_doc", arguments: { note: "missing" } },
      },
      ws,
      storageRoot,
    );
    expect(toolText(missing).isError).toBe(true);
    const missingTolaria = await rpc(
      {
        jsonrpc: "2.0",
        id: 52,
        method: "tools/call",
        params: { name: "get_note", arguments: { path: "missing.md" } },
      },
      ws,
      storageRoot,
    );
    expect(toolText(missingTolaria).isError).toBe(true);
  });
});
