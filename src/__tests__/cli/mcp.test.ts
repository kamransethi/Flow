/** @jest-environment node */
import { afterEach, describe, expect, it } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { handleMcpMessage, MCP_TOOL_NAMES } from "../../cli/mcp";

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
  fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(
    path.join(ws, "alpha.md"),
    "---\ntags: [one]\n---\n# Alpha\n\nLinks to [[beta]]. Unique body word.\n",
  );
  fs.writeFileSync(path.join(ws, "beta.md"), "# Beta\n\nSecond note.\n");
  return { ws, storageRoot: path.join(root, "store") };
}

async function rpc(
  message: Record<string, unknown>,
  ws: string,
  storageRoot: string,
): Promise<Record<string, unknown> | null> {
  const raw = await handleMcpMessage(JSON.stringify(message), {
    cwd: ws,
    env: {},
    storageRoot,
  });
  return raw === null ? null : (JSON.parse(raw) as Record<string, unknown>);
}

describe("flow mcp adapter", () => {
  it("answers initialize, ignores notifications, and lists tools", async () => {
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
        serverInfo: { name: "flow" },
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
        "flow_doc",
        "flow_update_note",
        "flow_append_note",
      ]),
    );
  });

  it("calls read and write tools through the CLI runner", async () => {
    const { ws, storageRoot } = fixture();
    const doc = await rpc(
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "flow_doc", arguments: { note: "alpha" } },
      },
      ws,
      storageRoot,
    );
    const text = (
      doc?.result as { content: Array<{ text: string }>; isError?: boolean }
    ).content[0].text;
    expect(JSON.parse(text)).toMatchObject({
      found: true,
      content: expect.stringContaining("Unique body word."),
    });

    const appended = await rpc(
      {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "flow_append_note",
          arguments: { note: "beta", content: "\nAppended by MCP.\n" },
        },
      },
      ws,
      storageRoot,
    );
    expect((appended?.result as { isError?: boolean }).isError).toBeUndefined();
    expect(fs.readFileSync(path.join(ws, "beta.md"), "utf8")).toContain(
      "Appended by MCP.",
    );
  });

  it("passes frontmatter and leading-dash values through MCP safely", async () => {
    const { ws, storageRoot } = fixture();
    const content = "---\ntitle: Frontmatter\n---\n# Alpha\n\nBody.\n";
    const updated = await rpc(
      {
        jsonrpc: "2.0",
        id: 41,
        method: "tools/call",
        params: {
          name: "flow_update_note",
          arguments: { note: "alpha", content, dry_run: false },
        },
      },
      ws,
      storageRoot,
    );
    expect((updated?.result as { isError?: boolean }).isError).toBeUndefined();
    expect(fs.readFileSync(path.join(ws, "alpha.md"), "utf8")).toBe(content);
    const search = await rpc(
      {
        jsonrpc: "2.0",
        id: 42,
        method: "tools/call",
        params: { name: "flow_search", arguments: { query: "--dash" } },
      },
      ws,
      storageRoot,
    );
    expect((search?.result as { isError?: boolean }).isError).toBeUndefined();
  });

  it("returns isError for unknown tools and CLI failures", async () => {
    const { ws, storageRoot } = fixture();
    const unknown = await rpc(
      {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "nope", arguments: {} },
      },
      ws,
      storageRoot,
    );
    expect((unknown?.result as { isError?: boolean }).isError).toBe(true);
    const missing = await rpc(
      {
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: { name: "flow_doc", arguments: { note: "missing" } },
      },
      ws,
      storageRoot,
    );
    expect((missing?.result as { isError?: boolean }).isError).toBe(true);
  });
});
