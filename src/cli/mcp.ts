/**
 * `flow mcp` — stdio MCP adapter over the CLI command runner (spec 216).
 *
 * Minimal newline-delimited JSON-RPC 2.0 loop (initialize, ping, tools/list,
 * tools/call). Keeping every tool on `runCli` means the MCP surface cannot
 * drift from the CLI commands; no MCP SDK dependency is needed.
 */

import { runCli } from "./program";

export interface McpServerIo {
  stdin: NodeJS.ReadableStream & {
    setEncoding?: (encoding: BufferEncoding) => void;
  };
  stdout: (line: string) => void;
  stderr?: (text: string) => void;
  cwd: string;
  env: NodeJS.ProcessEnv;
  storageRoot?: string;
}

interface Prop {
  type: "string" | "number" | "boolean";
  description: string;
}

interface ToolSpec {
  name: string;
  description: string;
  properties: Record<string, Prop>;
  required: string[];
  command: string;
  /** Map the JSON argument object to trailing CLI argv after the command. */
  toArgs: (args: Record<string, unknown>) => string[];
}

const WORKSPACE: Prop = {
  type: "string",
  description: "Vault root (optional; defaults to FLOW_WORKSPACE_PATH or cwd).",
};

function str(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key];
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return undefined;
}

function valueFlag(
  args: Record<string, unknown>,
  key: string,
  flag: string,
): string[] {
  const value = str(args, key);
  // `--flag=value` keeps values that start with `--` (e.g. YAML frontmatter)
  // valid; parseArgv rejects a separate token beginning with `--`.
  return value === undefined ? [] : [`${flag}=${value}`];
}

function boolFlag(
  args: Record<string, unknown>,
  key: string,
  flag: string,
): string[] {
  return args[key] === true ? [flag] : [];
}

function requiredString(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${key} must be a non-empty string`);
  }
  return value;
}

function tool(
  name: string,
  description: string,
  command: string,
  properties: Record<string, Prop>,
  required: string[],
  toArgs: (args: Record<string, unknown>) => string[],
): ToolSpec {
  return {
    name,
    description,
    command,
    properties: { ...properties, workspace: WORKSPACE },
    required,
    toArgs,
  };
}

const PAGING: Record<string, Prop> = {
  limit: { type: "number", description: "Maximum results to return." },
  offset: { type: "number", description: "Results to skip." },
};

const TOOLS: ToolSpec[] = [
  tool(
    "flow_overview",
    "Vault statistics: documents, links, tags, properties, orphans, broken links.",
    "overview",
    {
      tags: {
        type: "boolean",
        description: "Include tagList and propertyList.",
      },
    },
    [],
    (a) => boolFlag(a, "tags", "--tags"),
  ),
  tool(
    "flow_list",
    "List documents, optionally filtered by tag and/or frontmatter property/value.",
    "list",
    {
      tag: { type: "string", description: "Tag filter." },
      property: { type: "string", description: "Frontmatter property filter." },
      value: {
        type: "string",
        description: "Property value (needs property).",
      },
      ...PAGING,
    },
    [],
    (a) => [
      ...valueFlag(a, "tag", "--tag"),
      ...valueFlag(a, "property", "--property"),
      ...valueFlag(a, "value", "--value"),
      ...valueFlag(a, "limit", "--limit"),
      ...valueFlag(a, "offset", "--offset"),
    ],
  ),
  tool(
    "flow_search",
    "Full-text search over indexed note bodies; returns matching paths and snippets.",
    "search",
    { query: { type: "string", description: "Search text." }, ...PAGING },
    ["query"],
    (a) => [
      requiredString(a, "query"),
      ...valueFlag(a, "limit", "--limit"),
      ...valueFlag(a, "offset", "--offset"),
    ],
  ),
  tool(
    "flow_doc",
    "Read one note's metadata, tags, properties, raw content, mtimeMs, outgoing links and backlinks.",
    "doc",
    { note: { type: "string", description: "Path, basename or title." } },
    ["note"],
    (a) => [requiredString(a, "note")],
  ),
  tool(
    "flow_comments",
    "List review comments in one note.",
    "comments",
    {
      note: { type: "string", description: "Path, basename or title." },
      ...PAGING,
    },
    ["note"],
    (a) => [
      requiredString(a, "note"),
      ...valueFlag(a, "limit", "--limit"),
      ...valueFlag(a, "offset", "--offset"),
    ],
  ),
  tool(
    "flow_neighbourhood",
    "Related notes via outgoing links, backlinks and shared tags.",
    "neighbourhood",
    {
      note: { type: "string", description: "Path, basename or title." },
      depth: { type: "number", description: "1-3 (default 1)." },
      ...PAGING,
    },
    ["note"],
    (a) => [
      requiredString(a, "note"),
      ...valueFlag(a, "depth", "--depth"),
      ...valueFlag(a, "limit", "--limit"),
      ...valueFlag(a, "offset", "--offset"),
    ],
  ),
  tool(
    "flow_blast",
    "Reverse reachability: notes whose links reach this note.",
    "blast",
    {
      note: { type: "string", description: "Path, basename or title." },
      depth: { type: "number", description: "1-3 (default 2)." },
      ...PAGING,
    },
    ["note"],
    (a) => [
      requiredString(a, "note"),
      ...valueFlag(a, "depth", "--depth"),
      ...valueFlag(a, "limit", "--limit"),
      ...valueFlag(a, "offset", "--offset"),
    ],
  ),
  tool(
    "flow_issues",
    "List broken_links (default) or isolated_docs issues.",
    "issues",
    {
      kind: { type: "string", description: "broken_links or isolated_docs." },
      ...PAGING,
      hints: {
        type: "boolean",
        description: "Add similarityHints for isolated_docs.",
      },
    },
    [],
    (a) => [
      ...valueFlag(a, "kind", "--kind"),
      ...valueFlag(a, "limit", "--limit"),
      ...valueFlag(a, "offset", "--offset"),
      ...boolFlag(a, "hints", "--hints"),
    ],
  ),
  tool(
    "flow_orphans",
    "List isolated docs (no links in/out and no tags).",
    "orphans",
    {
      ...PAGING,
      hints: { type: "boolean", description: "Add similarityHints." },
    },
    [],
    (a) => [
      ...valueFlag(a, "limit", "--limit"),
      ...valueFlag(a, "offset", "--offset"),
      ...boolFlag(a, "hints", "--hints"),
    ],
  ),
  tool(
    "flow_unlinked",
    "List notes with no links in or out, regardless of tags.",
    "unlinked",
    PAGING,
    [],
    (a) => [
      ...valueFlag(a, "limit", "--limit"),
      ...valueFlag(a, "offset", "--offset"),
    ],
  ),
  tool(
    "flow_suggest",
    "Rank link candidates for a note by shared tags, title words and neighbours.",
    "suggest",
    {
      note: { type: "string", description: "Path, basename or title." },
      ...PAGING,
    },
    ["note"],
    (a) => [
      requiredString(a, "note"),
      ...valueFlag(a, "limit", "--limit"),
      ...valueFlag(a, "offset", "--offset"),
    ],
  ),
  tool(
    "flow_fix_link",
    "Replace every occurrence of a broken link target in one note (writes unless dry_run).",
    "fix-link",
    {
      file: { type: "string", description: "Note path." },
      target: { type: "string", description: "Broken link target." },
      replacement: {
        type: "string",
        description: "Existing note/file target.",
      },
      dry_run: { type: "boolean", description: "Preview without writing." },
    },
    ["file", "target", "replacement"],
    (a) => [
      requiredString(a, "file"),
      requiredString(a, "target"),
      requiredString(a, "replacement"),
      ...boolFlag(a, "dry_run", "--dry-run"),
    ],
  ),
  tool(
    "flow_add_tag",
    "Add a frontmatter tag to one note (writes unless dry_run).",
    "add-tag",
    {
      file: { type: "string", description: "Note path." },
      tag: { type: "string", description: "Tag, one word." },
      dry_run: { type: "boolean", description: "Preview without writing." },
    },
    ["file", "tag"],
    (a) => [
      requiredString(a, "file"),
      requiredString(a, "tag"),
      ...boolFlag(a, "dry_run", "--dry-run"),
    ],
  ),
  tool(
    "flow_set_property",
    "Set one frontmatter property on a note (writes unless dry_run).",
    "set-property",
    {
      file: { type: "string", description: "Note path." },
      key: { type: "string", description: "Property key." },
      value: { type: "string", description: "Property value." },
      dry_run: { type: "boolean", description: "Preview without writing." },
    },
    ["file", "key", "value"],
    (a) => [
      requiredString(a, "file"),
      requiredString(a, "key"),
      requiredString(a, "value"),
      ...boolFlag(a, "dry_run", "--dry-run"),
    ],
  ),
  tool(
    "flow_create_note",
    "Create a new Markdown note; never overwrites an existing note.",
    "new-note",
    {
      path: { type: "string", description: "Vault-relative path." },
      title: { type: "string", description: "Title for the H1 / {{title}}." },
      template: { type: "string", description: "Template note path." },
      dry_run: { type: "boolean", description: "Preview without writing." },
    },
    ["path"],
    (a) => [
      requiredString(a, "path"),
      ...valueFlag(a, "title", "--title"),
      ...valueFlag(a, "template", "--template"),
      ...boolFlag(a, "dry_run", "--dry-run"),
    ],
  ),
  tool(
    "flow_update_note",
    "Replace a note's full content atomically; optional expected_mtime refuses stale writes.",
    "update-note",
    {
      note: { type: "string", description: "Path, basename or title." },
      content: { type: "string", description: "Full new Markdown content." },
      expected_mtime: { type: "number", description: "mtimeMs from flow_doc." },
      dry_run: { type: "boolean", description: "Preview without writing." },
    },
    ["note", "content"],
    (a) => [
      requiredString(a, "note"),
      ...valueFlag(a, "content", "--content"),
      ...valueFlag(a, "expected_mtime", "--expected-mtime"),
      ...boolFlag(a, "dry_run", "--dry-run"),
    ],
  ),
  tool(
    "flow_append_note",
    "Append Markdown verbatim to a note atomically; optional expected_mtime refuses stale writes.",
    "append-note",
    {
      note: { type: "string", description: "Path, basename or title." },
      content: { type: "string", description: "Markdown to append." },
      expected_mtime: { type: "number", description: "mtimeMs from flow_doc." },
      dry_run: { type: "boolean", description: "Preview without writing." },
    },
    ["note", "content"],
    (a) => [
      requiredString(a, "note"),
      ...valueFlag(a, "content", "--content"),
      ...valueFlag(a, "expected_mtime", "--expected-mtime"),
      ...boolFlag(a, "dry_run", "--dry-run"),
    ],
  ),
  tool(
    "flow_link",
    "Add a wikilink under ## Related in a note; idempotent.",
    "link",
    {
      source: { type: "string", description: "Source note." },
      target: { type: "string", description: "Target note." },
      alias: { type: "string", description: "Link alias." },
      heading: { type: "string", description: "Target heading anchor." },
      dry_run: { type: "boolean", description: "Preview without writing." },
    },
    ["source", "target"],
    (a) => [
      requiredString(a, "source"),
      requiredString(a, "target"),
      ...valueFlag(a, "alias", "--alias"),
      ...valueFlag(a, "heading", "--heading"),
      ...boolFlag(a, "dry_run", "--dry-run"),
    ],
  ),
];

const TOOL_BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

/** Positional argv count per CLI command (toArgs puts positionals before flags). */
const POSITIONAL_ARGS: Record<string, number> = {
  overview: 0,
  list: 0,
  search: 1,
  doc: 1,
  comments: 1,
  neighbourhood: 1,
  blast: 1,
  issues: 0,
  orphans: 0,
  unlinked: 0,
  suggest: 1,
  "fix-link": 3,
  "add-tag": 2,
  "set-property": 3,
  "new-note": 1,
  "update-note": 1,
  "append-note": 1,
  link: 2,
};

export const MCP_TOOL_NAMES = TOOLS.map((t) => t.name);

export function toolsListPayload(): {
  tools: Array<{
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
  }>;
} {
  return {
    tools: TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: {
        type: "object",
        properties: t.properties,
        ...(t.required.length > 0 ? { required: t.required } : {}),
      },
    })),
  };
}

interface RpcRequest {
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

type RpcResponse = Record<string, unknown>;

function response(id: string | number | null, result: unknown): RpcResponse {
  return { jsonrpc: "2.0", id, result };
}

function errorResponse(
  id: string | number | null,
  code: number,
  message: string,
): RpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

async function callTool(
  request: RpcRequest,
  io: Pick<McpServerIo, "cwd" | "env" | "storageRoot">,
): Promise<RpcResponse> {
  const id =
    typeof request.id === "string" || typeof request.id === "number"
      ? request.id
      : null;
  const params = request.params ?? {};
  const name = typeof params.name === "string" ? params.name : "";
  const spec = TOOL_BY_NAME.get(name);
  if (!spec) {
    return response(id, {
      content: [{ type: "text", text: `Unknown tool: ${name}` }],
      isError: true,
    });
  }
  const rawArgs = params.arguments;
  const args =
    rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
      ? (rawArgs as Record<string, unknown>)
      : {};
  let argv: string[];
  try {
    argv = spec.toArgs(args);
  } catch (err) {
    return response(id, {
      content: [
        {
          type: "text",
          text: err instanceof Error ? err.message : String(err),
        },
      ],
      isError: true,
    });
  }
  const positionalCount = POSITIONAL_ARGS[spec.command] ?? 0;
  const positionals = argv.slice(0, positionalCount);
  const flags = argv.slice(positionalCount);
  const workspace = str(args, "workspace");
  const workspaceFlag =
    workspace === undefined ? [] : [`--workspace=${workspace}`];
  // `--` keeps positional values that start with `--` (queries, note names)
  // from being parsed as flags.
  const cliArgs = [
    spec.command,
    ...flags,
    ...workspaceFlag,
    "--json",
    "--",
    ...positionals,
  ];
  let out = "";
  let err = "";
  const code = await runCli(cliArgs, {
    stdout: (text) => {
      out += text;
    },
    stderr: (text) => {
      err += text;
    },
    cwd: io.cwd,
    env: io.env,
    storageRoot: io.storageRoot,
  });
  const text = out.trim() || err.trim() || "Command failed";
  return response(id, {
    content: [{ type: "text", text }],
    ...(code === 0 ? {} : { isError: true }),
  });
}

/** Handle one JSON-RPC message; returns the response line or null for notifications. */
export async function handleMcpMessage(
  raw: string,
  io: Pick<McpServerIo, "cwd" | "env" | "storageRoot">,
): Promise<string | null> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return JSON.stringify(errorResponse(null, -32700, "Parse error"));
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return JSON.stringify(errorResponse(null, -32600, "Invalid Request"));
  }
  const request = parsed as RpcRequest;
  if (request.id === undefined) return null; // notification (e.g. initialized)
  const id =
    typeof request.id === "string" || typeof request.id === "number"
      ? request.id
      : null;
  const method = typeof request.method === "string" ? request.method : "";
  let result: RpcResponse;
  if (method === "initialize") {
    const params = request.params ?? {};
    result = response(id, {
      protocolVersion:
        typeof params.protocolVersion === "string"
          ? params.protocolVersion
          : "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: "flow", version: "1.0.0" },
    });
  } else if (method === "ping") {
    result = response(id, {});
  } else if (method === "tools/list") {
    result = response(id, toolsListPayload());
  } else if (method === "tools/call") {
    result = await callTool(request, io);
  } else {
    result = errorResponse(id, -32601, `Method not found: ${method}`);
  }
  return JSON.stringify(result);
}

/** Run the stdio MCP loop until stdin closes. Resolves with an exit code. */
export function runMcpServer(io: McpServerIo): Promise<number> {
  return new Promise((resolve) => {
    let buffer = "";
    let chain: Promise<void> = Promise.resolve();
    let ended = false;
    const enqueue = (line: string) => {
      chain = chain.then(async () => {
        const reply = await handleMcpMessage(line, io);
        if (reply !== null) io.stdout(`${reply}\n`);
      });
    };
    const finish = (code: number) => {
      if (ended) return;
      ended = true;
      void chain.then(() => resolve(code));
    };
    io.stdin.setEncoding?.("utf8");
    io.stdin.on("data", (chunk: Buffer | string) => {
      buffer += String(chunk);
      let idx = buffer.indexOf("\n");
      while (idx >= 0) {
        const line = buffer.slice(0, idx).replace(/\r$/, "");
        buffer = buffer.slice(idx + 1);
        if (line.trim()) enqueue(line);
        idx = buffer.indexOf("\n");
      }
    });
    io.stdin.on("end", () => {
      if (buffer.trim()) enqueue(buffer.trim());
      buffer = "";
      finish(0);
    });
    io.stdin.on("error", (err: Error) => {
      io.stderr?.(`flow mcp: ${err.message}\n`);
      finish(1);
    });
  });
}
