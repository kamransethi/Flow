/**
 * `flow mcp` — stdio MCP adapter over the CLI command runner (spec 247).
 * Tool names, descriptions, schemas and annotations are generated from the
 * canonical registry; every shared tool delegates to the same CLI command.
 */

import * as fs from "fs";
import * as path from "path";
import {
  defaultActiveVaults,
  isInside,
  realDir,
  requireString,
  resolveWorkspace,
  runCliCapture,
  textResult,
  type ActiveVaults,
  type McpCallContext,
  type McpToolResult,
  type McpToolSpec,
} from "./mcpTypes";
import {
  annotationsFor,
  cliCommandOf,
  cliFlagName,
  inputSchemaOf,
  mcpCapabilities,
  toolNameOf,
  type Capability,
  type ToolProperty,
} from "../shared/toolRegistry";
import { isVaultPathExcluded } from "../core/graph/vaultConfig";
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

function resultJson(value: unknown): McpToolResult {
  return textResult(JSON.stringify(value, null, 2));
}

function countDocs(vault: string): number {
  let count = 0;
  const visit = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      const rel = path.relative(vault, abs).split(path.sep).join("/");
      if (isVaultPathExcluded(rel, true)) continue;
      if (entry.isDirectory()) visit(abs);
      else if (entry.isFile() && /\.(md|markdown)$/i.test(entry.name)) count++;
    }
  };
  visit(vault);
  return count;
}

async function runAttachVault(
  args: Record<string, unknown>,
  ctx: McpCallContext,
): Promise<McpToolResult> {
  try {
    const rawPath = requireString(args, "path");
    const real = realDir(path.resolve(ctx.cwd, rawPath));
    if (path.parse(real).root === real) {
      return textResult(`Refusing to attach a filesystem root: ${real}`, true);
    }
    for (const existing of ctx.activeVaults.keys()) {
      if (
        existing === real ||
        isInside(existing, real) ||
        isInside(real, existing)
      ) {
        return textResult(
          `Vault is already attached or nested with ${existing}; refusing to attach ${real}.`,
          true,
        );
      }
    }
    const label =
      typeof args.label === "string" && args.label.trim()
        ? args.label.trim()
        : path.basename(real);
    ctx.activeVaults.set(real, label);
    return resultJson({ path: real, label });
  } catch (err) {
    return textResult(err instanceof Error ? err.message : String(err), true);
  }
}

async function runListVaults(
  _args: Record<string, unknown>,
  ctx: McpCallContext,
): Promise<McpToolResult> {
  const vaults = [...ctx.activeVaults.entries()].map(([vault, label]) => {
    const instructions = path.join(vault, "AGENTS.md");
    const has = fs.existsSync(instructions);
    return {
      path: vault,
      label,
      documentCount: countDocs(vault),
      agentInstructionsPath: has ? instructions : null,
      hasAgentInstructions: has,
    };
  });
  return resultJson({ vaults });
}

const CUSTOM_HANDLERS: Record<
  string,
  (args: Record<string, unknown>, ctx: McpCallContext) => Promise<McpToolResult>
> = {
  attach_vault: runAttachVault,
  list_vaults: runListVaults,
};

function buildSpecs(): Array<McpToolSpec & { cap: Capability }> {
  return mcpCapabilities().map((cap) => {
    const annotations = annotationsFor(cap.hints);
    if (!annotations) {
      throw new Error(`MCP tool ${cap.stem} needs annotations`);
    }
    return {
      name: toolNameOf(cap.stem),
      description: cap.description,
      annotations,
      inputSchema: inputSchemaOf(cap),
      ...(CUSTOM_HANDLERS[cap.stem] ? { run: CUSTOM_HANDLERS[cap.stem] } : {}),
      cap,
    };
  });
}

const ALL_TOOLS = buildSpecs();
const TOOL_BY_NAME = new Map(ALL_TOOLS.map((t) => [t.name, t]));

export const MCP_TOOL_NAMES = ALL_TOOLS.map((t) => t.name);

export function toolsListPayload(): {
  tools: Array<{
    name: string;
    description: string;
    annotations: McpToolSpec["annotations"];
    inputSchema: McpToolSpec["inputSchema"];
  }>;
} {
  return {
    tools: ALL_TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
      annotations: t.annotations,
      inputSchema: t.inputSchema,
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

function validateArgs(
  properties: Record<string, ToolProperty>,
  args: Record<string, unknown>,
): void {
  for (const [key, value] of Object.entries(args)) {
    if (value === undefined || value === null) continue;
    const prop = properties[key];
    if (!prop) continue;
    if (
      (prop.type === "number" || prop.type === "integer") &&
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
    if (
      prop.type === "array" &&
      (!Array.isArray(value) || value.some((v) => typeof v !== "string"))
    ) {
      throw new Error(`${key} must be an array of strings`);
    }
    if (prop.enum) {
      const values = Array.isArray(value) ? value : [value];
      if (values.some((v) => !prop.enum?.includes(String(v)))) {
        throw new Error(`${key} must be one of: ${prop.enum.join(", ")}`);
      }
    }
  }
}

function argvFlags(cap: Capability, args: Record<string, unknown>): string[] {
  const flags: string[] = [];
  for (const [key, prop] of Object.entries(cap.inputSchema.properties)) {
    if (key === "workspace") continue;
    const value = args[key];
    if (value === undefined || value === null) continue;
    const flag = cliFlagName(cap, key);
    if (prop.type === "boolean") {
      if (value === true) flags.push(`--${flag}`);
    } else if (prop.type === "array") {
      const list = (value as unknown[]).map((v) => String(v)).join(",");
      flags.push(`--${flag}=${list}`);
    } else {
      flags.push(`--${flag}=${String(value)}`);
    }
  }
  return flags;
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
    validateArgs(spec.inputSchema.properties, args);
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
  let workspace = "";
  if (spec.cap.inputSchema.properties.workspace) {
    try {
      workspace = resolveWorkspace(args, ctx);
    } catch (err) {
      return response(
        id,
        textResult(err instanceof Error ? err.message : String(err), true),
      );
    }
  }
  const cliArgs = [
    cliCommandOf(spec.cap),
    ...argvFlags(spec.cap, args),
    ...(workspace ? [`--workspace=${workspace}`] : []),
    "--json",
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
  if (request.id === undefined) return null;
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
