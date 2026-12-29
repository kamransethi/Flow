/**
 * `flow mcp` — stdio MCP adapter over the CLI command runner (spec 216).
 *
 * Minimal newline-delimited JSON-RPC 2.0 loop (initialize, ping, tools/list,
 * tools/call). Keeping every tool on `runCli` means the MCP surface cannot
 * drift from the CLI commands; no MCP SDK dependency is needed.
 */

import {
  defaultActiveVaults,
  runCliCapture,
  resolveWorkspace,
  textResult,
  type ActiveVaults,
  type McpCallContext,
  type McpProp,
  type McpToolSpec,
} from "./mcpTypes";
import {
  ADDITIVE_WRITE_ANNOTATIONS,
  DESTRUCTIVE_WRITE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
  type ToolAnnotations,
} from "../shared/toolHints";
import { TOLARIA_TOOLS } from "./mcpTolaria";
import { CLI_VERSION } from "./version";

export interface McpServerIo {
  stdin: NodeJS.ReadableStream & {
    setEncoding?: (encoding: BufferEncoding) => void;
  };
  stdout: (line: string) => void;
  stderr?: (text: string) => void;
  cwd: string;
  env: NodeJS.ProcessEnv;
  storageRoot?: string;
  activeVaults?: ActiveVaults;
}

const WORKSPACE: McpProp = {
  type: "string",
  description: "Vault root (Tolaria's vaultPath is accepted as an alias).",
};

function str(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key];
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return undefined;
}

function validateArgs(spec: McpToolSpec, args: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(args)) {
    if (value === undefined || value === null) continue;
    const prop = spec.properties[key];
    if (!prop) continue;
    if (
      prop.type === "number" &&
      (typeof value !== "number" || !Number.isFinite(value))
    ) {
      throw new Error(`${key} must be a number`);
    }
    if (prop.type === "boolean" && typeof value !== "boolean") {
      throw new Error(`${key} must be a boolean`);
    }
    if (prop.type === "string" && typeof value !== "string") {
      throw new Error(`${key} must be a string`);
    }
  }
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
  const value = args[key];
  if (value === undefined) return [];
  if (typeof value !== "boolean") {
    throw new Error(`${key} must be a boolean`);
  }
  return value ? [flag] : [];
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
  annotations: ToolAnnotations,
  description: string,
  command: string,
  properties: Record<string, McpProp>,
  required: string[],
  toArgs: (args: Record<string, unknown>) => string[],
): McpToolSpec {
  return {
    name,
    description,
    annotations,
    command,
    properties: { ...properties, workspace: WORKSPACE, vaultPath: WORKSPACE },
    required,
    toArgs,
  };
}

const PAGING: Record<string, McpProp> = {
  limit: { type: "number", description: "Maximum results to return." },
  offset: { type: "number", description: "Results to skip." },
};

const TOOLS: McpToolSpec[] = [
  tool(
    "flow_overview",
    READ_ONLY_ANNOTATIONS,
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
    READ_ONLY_ANNOTATIONS,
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
    READ_ONLY_ANNOTATIONS,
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
    READ_ONLY_ANNOTATIONS,
    "Read one note's metadata, tags, properties, raw content, mtimeMs, outgoing links and backlinks.",
    "doc",
    { note: { type: "string", description: "Path, basename or title." } },
    ["note"],
    (a) => [requiredString(a, "note")],
  ),
  tool(
    "flow_comments",
    READ_ONLY_ANNOTATIONS,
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
    READ_ONLY_ANNOTATIONS,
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
    READ_ONLY_ANNOTATIONS,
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
    READ_ONLY_ANNOTATIONS,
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
    READ_ONLY_ANNOTATIONS,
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
    READ_ONLY_ANNOTATIONS,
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
    READ_ONLY_ANNOTATIONS,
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
    DESTRUCTIVE_WRITE_ANNOTATIONS,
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
    ADDITIVE_WRITE_ANNOTATIONS,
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
    DESTRUCTIVE_WRITE_ANNOTATIONS,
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
    "flow_link",
    ADDITIVE_WRITE_ANNOTATIONS,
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

const ALL_TOOLS: McpToolSpec[] = [...TOLARIA_TOOLS, ...TOOLS];
const TOOL_BY_NAME = new Map(ALL_TOOLS.map((t) => [t.name, t]));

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

export const MCP_TOOL_NAMES = ALL_TOOLS.map((t) => t.name);

export function toolsListPayload(): {
  tools: Array<{
    name: string;
    description: string;
    annotations: ToolAnnotations;
    inputSchema: Record<string, unknown>;
  }>;
} {
  return {
    tools: ALL_TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
      annotations: t.annotations,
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
  io: Pick<
    McpServerIo,
    "cwd" | "env" | "storageRoot" | "activeVaults" | "stderr"
  >,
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
  const warn = (message: string) => io.stderr?.(`Warning: ${message}\n`);
  const activeVaults = io.activeVaults ?? defaultActiveVaults(io, warn);
  const ctx: McpCallContext = {
    cwd: io.cwd,
    env: io.env,
    storageRoot: io.storageRoot,
    activeVaults,
    warn,
  };
  try {
    validateArgs(spec, args);
  } catch (err) {
    return response(
      id,
      textResult(err instanceof Error ? err.message : String(err), true),
    );
  }
  if (spec.run) {
    try {
      return response(id, await spec.run(args, ctx));
    } catch (err) {
      return response(
        id,
        textResult(err instanceof Error ? err.message : String(err), true),
      );
    }
  }
  let argv: string[];
  let workspace: string;
  try {
    argv = (spec.toArgs ?? (() => []))(args);
    workspace = resolveWorkspace(args, ctx);
  } catch (err) {
    return response(
      id,
      textResult(err instanceof Error ? err.message : String(err), true),
    );
  }
  const positionalCount =
    spec.positionalCount ?? POSITIONAL_ARGS[spec.command ?? ""] ?? 0;
  const positionals = argv.slice(0, positionalCount);
  const flags = argv.slice(positionalCount);
  // `--` keeps positional values that start with `--` (queries, note names)
  // from being parsed as flags.
  const cliArgs = [
    spec.command ?? "",
    ...flags,
    `--workspace=${workspace}`,
    "--json",
    "--",
    ...positionals,
  ];
  const { code, out, err } = await runCliCapture(cliArgs, ctx);
  const text = out.trim() || err.trim() || "Command failed";
  return response(id, textResult(text, code !== 0));
}

/** Parse arguments after `flow mcp` (help, --workspace; reject the rest). */
export function parseMcpArgs(argv: string[]): {
  help: boolean;
  workspace?: string;
  error?: string;
} {
  let help = false;
  let workspace: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      help = true;
      continue;
    }
    if (arg === "--workspace") {
      const next = argv[i + 1];
      if (next === undefined || next === "" || next.startsWith("--")) {
        return { help, error: "--workspace needs a value." };
      }
      workspace = next;
      i++;
      continue;
    }
    if (arg.startsWith("--workspace=")) {
      const value = arg.slice("--workspace=".length);
      if (!value) return { help, error: "--workspace needs a value." };
      workspace = value;
      continue;
    }
    return { help, error: `Unknown argument "${arg}". Run flow help mcp.` };
  }
  return { help, workspace };
}

/** Handle one JSON-RPC message; returns the response line or null for notifications. */
export async function handleMcpMessage(
  raw: string,
  io: Pick<
    McpServerIo,
    "cwd" | "env" | "storageRoot" | "activeVaults" | "stderr"
  >,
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
      serverInfo: { name: "flow", version: CLI_VERSION },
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
    const serverIo = {
      ...io,
      activeVaults:
        io.activeVaults ??
        defaultActiveVaults(io, (message) =>
          io.stderr?.(`Warning: ${message}\n`),
        ),
    };
    const enqueue = (line: string) => {
      chain = chain.then(async () => {
        const reply = await handleMcpMessage(line, serverIo);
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
