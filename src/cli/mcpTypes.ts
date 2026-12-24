/** Shared types/helpers for the `flow mcp` tools (spec 217). */

import { runCli } from "./program";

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
  activeVaults: Set<string>;
}

export interface McpToolSpec {
  name: string;
  description: string;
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
