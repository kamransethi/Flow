/** Shared types/helpers for the `flow mcp` tools (spec 217). */

import * as fs from "fs";
import * as path from "path";
import type { ToolAnnotations } from "../shared/toolHints";
import { runCli } from "./program";
import { isLikelyVaultRoot, readWorkspaceSettings } from "./workspace";

/** Active vaults in this MCP session: real path -> display label. */
export type ActiveVaults = Map<string, string>;

export interface McpProp {
  type: "string" | "number" | "boolean";
  description: string;
}

export interface McpToolResult {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

export interface McpCallContext {
  cwd: string;
  env: NodeJS.ProcessEnv;
  storageRoot?: string;
  activeVaults: ActiveVaults;
  warn?: (message: string) => void;
}

export interface McpToolSpec {
  name: string;
  description: string;
  annotations: ToolAnnotations;
  properties: Record<string, McpProp>;
  required: string[];
  /** CLI-mapped tools: CLI command, positional count and argv mapping. */
  command?: string;
  positionalCount?: number;
  toArgs?: (args: Record<string, unknown>) => string[];
  /** Custom tools (Tolaria-compatible contracts and session vaults). */
  run?: (
    args: Record<string, unknown>,
    ctx: McpCallContext,
  ) => Promise<McpToolResult>;
}

export function textResult(text: string, isError = false): McpToolResult {
  return {
    content: [{ type: "text", text }],
    ...(isError ? { isError: true } : {}),
  };
}

export async function runCliCapture(
  cliArgs: string[],
  ctx: Pick<McpCallContext, "cwd" | "env" | "storageRoot">,
): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const code = await runCli(cliArgs, {
    stdout: (text) => {
      out += text;
    },
    stderr: (text) => {
      err += text;
    },
    cwd: ctx.cwd,
    env: ctx.env,
    storageRoot: ctx.storageRoot,
  });
  return { code, out, err };
}

export function pickString(
  args: Record<string, unknown>,
  ...keys: string[]
): string | undefined {
  for (const key of keys) {
    const value = args[key];
    if (typeof value === "string") return value;
    if (typeof value === "number") return String(value);
  }
  return undefined;
}

export function requireString(
  args: Record<string, unknown>,
  key: string,
  ...alternates: string[]
): string {
  const value = pickString(args, key, ...alternates);
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${key} must be a non-empty string`);
  }
  return value;
}

export function realDir(candidate: string): string {
  const abs = path.resolve(candidate);
  try {
    const real = fs.realpathSync(abs);
    if (!fs.statSync(real).isDirectory()) {
      throw new Error("not a directory");
    }
    return real;
  } catch {
    throw new Error(
      `Vault folder does not exist or is not a directory: ${abs}`,
    );
  }
}

export function isInside(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return (
    rel !== "" &&
    rel !== ".." &&
    !rel.startsWith(`..${path.sep}`) &&
    !rel.startsWith("../") &&
    !path.isAbsolute(rel)
  );
}

function vaultLabel(vault: string): string {
  return path.basename(vault) || vault;
}

/**
 * Vaults a session starts with: FLOW_WORKSPACE_PATH's vault, else cwd only
 * when cwd passes the CLI's implicit vault-root plausibility guard.
 */
export function defaultActiveVaults(
  ctx: { cwd: string; env: NodeJS.ProcessEnv },
  warn?: (message: string) => void,
): ActiveVaults {
  const vaults: ActiveVaults = new Map();
  const envPath = ctx.env.FLOW_WORKSPACE_PATH?.trim();
  const resolved = path.resolve(ctx.cwd, envPath || ".");
  let real: string | null = null;
  try {
    const candidate = fs.realpathSync(resolved);
    if (fs.statSync(candidate).isDirectory()) real = candidate;
  } catch {
    // Missing default vault is reported below for explicit paths.
  }
  if (!real) {
    if (envPath) warn?.(`Workspace not found: ${resolved}`);
    return vaults;
  }
  const settings = readWorkspaceSettings(real, warn);
  if (!envPath && !isLikelyVaultRoot(real, settings)) return vaults;
  vaults.set(real, vaultLabel(real));
  return vaults;
}

/**
 * Resolve the vault for one MCP tool call: explicit vaultPath wins over its
 * workspace alias and must be an active session vault; otherwise the single
 * active vault is used.
 */
export function resolveWorkspace(
  args: Record<string, unknown>,
  ctx: McpCallContext,
): string {
  const explicit = pickString(args, "vaultPath", "workspace");
  if (explicit) {
    const real = realDir(path.resolve(ctx.cwd, explicit));
    if (!ctx.activeVaults.has(real)) {
      throw new Error(
        `Vault is not active in this MCP session: ${real}. Call attach_vault first or omit vaultPath.`,
      );
    }
    return real;
  }
  if (ctx.activeVaults.size === 1) return [...ctx.activeVaults.keys()][0];
  if (ctx.activeVaults.size > 1) {
    throw new Error(
      "Multiple vaults are attached; pass vaultPath (or workspace).",
    );
  }
  throw new Error(
    "No active vault in this MCP session. Call attach_vault with a vault folder or pass vaultPath.",
  );
}
