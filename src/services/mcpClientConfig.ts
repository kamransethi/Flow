/**
 * MCP client config registration for `flow mcp` (spec 216).
 *
 * Only the user's explicit "Connect agents (MCP)" command calls these
 * functions. Each edit changes only Flow's own entry, preserves JSONC comments
 * and formatting through jsonc-parser modify/applyEdits, and refuses to write
 * when the existing config cannot be parsed.
 */

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { applyEdits, modify, parse, type ParseError } from "jsonc-parser";

export type McpClientId =
  "claude" | "cursor" | "opencode" | "factory" | "devin" | "generic";

export interface McpClientInfo {
  id: McpClientId;
  label: string;
  shape: "mcpServers" | "opencode";
}

export const MCP_CLIENTS: readonly McpClientInfo[] = [
  { id: "claude", label: "Claude Code", shape: "mcpServers" },
  { id: "cursor", label: "Cursor", shape: "mcpServers" },
  { id: "opencode", label: "OpenCode", shape: "opencode" },
  { id: "factory", label: "Factory AI", shape: "mcpServers" },
  { id: "devin", label: "Devin Desktop", shape: "mcpServers" },
  { id: "generic", label: "Generic mcpServers config", shape: "mcpServers" },
];

export interface McpEntryInput {
  /** Editor executable that runs the CLI bundle as Node. */
  runtime: string;
  /** Stable installed flow.cjs path. */
  cliPath: string;
}

export interface McpConfigOptions {
  home?: string;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
}

function configDir(options: Required<McpConfigOptions>): string {
  if (options.platform === "win32") {
    return (
      options.env.APPDATA || path.win32.join(options.home, "AppData", "Roaming")
    );
  }
  if (options.platform === "darwin") {
    return path.posix.join(options.home, "Library", "Application Support");
  }
  return (
    options.env.XDG_CONFIG_HOME || path.posix.join(options.home, ".config")
  );
}

function normalizeOptions(
  options: McpConfigOptions,
): Required<McpConfigOptions> {
  return {
    home: options.home ?? os.homedir(),
    platform: options.platform ?? process.platform,
    env: options.env ?? process.env,
  };
}

/** Config path for one client, per OS. */
export function mcpClientConfigPath(
  client: McpClientId,
  options: McpConfigOptions = {},
): string {
  const opts = normalizeOptions(options);
  if (client === "claude") return path.join(opts.home, ".claude.json");
  if (client === "cursor") return path.join(opts.home, ".cursor", "mcp.json");
  if (client === "opencode") {
    return path.join(configDir(opts), "opencode", "opencode.json");
  }
  if (client === "factory") {
    // Factory docs: user MCP config is ~/.factory/mcp.json.
    return path.join(opts.home, ".factory", "mcp.json");
  }
  if (client === "devin") {
    // Devin docs: macOS/Linux ~/.config/devin/mcp_config.json (or XDG_CONFIG_HOME),
    // Windows %APPDATA%/devin/mcp_config.json.
    if (opts.platform === "win32") {
      return path.join(configDir(opts), "devin", "mcp_config.json");
    }
    const base = opts.env.XDG_CONFIG_HOME || path.join(opts.home, ".config");
    return path.join(base, "devin", "mcp_config.json");
  }
  return path.join(opts.home, ".config", "mcp", "mcp.json");
}

/** The Flow MCP entry in the shape each client expects (pure; tested). */
export function buildMcpEntry(
  shape: McpClientInfo["shape"],
  input: McpEntryInput,
): Record<string, unknown> {
  if (shape === "opencode") {
    return {
      type: "local",
      command: [input.runtime, input.cliPath, "mcp"],
      enabled: true,
      environment: { ELECTRON_RUN_AS_NODE: "1" },
    };
  }
  return {
    command: input.runtime,
    args: [input.cliPath, "mcp"],
    env: { ELECTRON_RUN_AS_NODE: "1" },
  };
}

export interface McpConfigEditResult {
  path: string;
  changed: boolean;
  action: "created" | "updated" | "unchanged";
}

function writeAtomic(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let mode: number | undefined;
  try {
    mode = fs.statSync(file).mode & 0o777;
  } catch {
    mode = undefined;
  }
  const tmp = `${file}.flow-${process.pid}-${Date.now()}.tmp`;
  fs.writeFileSync(tmp, content, "utf8");
  try {
    if (mode !== undefined) fs.chmodSync(tmp, mode);
    fs.renameSync(tmp, file);
  } catch (err) {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // best-effort cleanup
    }
    throw err;
  }
}

/** Add or update Flow's entry in one client config, preserving everything else. */
export function upsertMcpClientConfig(
  client: McpClientId,
  input: McpEntryInput,
  options: McpConfigOptions = {},
): McpConfigEditResult {
  const info = MCP_CLIENTS.find((c) => c.id === client);
  if (!info) throw new Error(`Unknown MCP client: ${client}`);
  const file = mcpClientConfigPath(client, options);
  const existed = fs.existsSync(file);
  const source = existed ? fs.readFileSync(file, "utf8") : "";
  const entry = buildMcpEntry(info.shape, input);
  const entryPath =
    info.shape === "opencode" ? ["mcp", "flow"] : ["mcpServers", "flow"];
  if (source.trim() === "") {
    const rootKey = info.shape === "opencode" ? "mcp" : "mcpServers";
    const content = `${JSON.stringify({ [rootKey]: { flow: entry } }, null, 2)}\n`;
    writeAtomic(file, content);
    return {
      path: file,
      changed: true,
      action: existed ? "updated" : "created",
    };
  }
  const errors: ParseError[] = [];
  const parsed = parse(source, errors, {
    allowTrailingComma: true,
    disallowComments: false,
  });
  if (
    errors.length > 0 ||
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed)
  ) {
    throw new Error(`Invalid JSON in ${file}; nothing was written.`);
  }
  const rootKey = entryPath[0] ?? "";
  const existingRoot = (parsed as Record<string, unknown>)[rootKey];
  if (
    existingRoot !== undefined &&
    (typeof existingRoot !== "object" ||
      existingRoot === null ||
      Array.isArray(existingRoot))
  ) {
    throw new Error(
      `"${rootKey}" in ${file} is not an object; nothing was written.`,
    );
  }
  const existing = (existingRoot as Record<string, unknown> | undefined)?.flow;
  if (JSON.stringify(existing) === JSON.stringify(entry)) {
    return { path: file, changed: false, action: "unchanged" };
  }
  const edits = modify(source, entryPath, entry, {
    formattingOptions: { insertSpaces: true, tabSize: 2 },
  });
  const next = applyEdits(source, edits);
  writeAtomic(file, next);
  return {
    path: file,
    changed: true,
    action:
      existed && existingRoot !== undefined
        ? "updated"
        : existed
          ? "updated"
          : "created",
  };
}
