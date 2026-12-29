/**
 * Read-only Flow CLI install/PATH inspection shared by the CLI doctor and the
 * Settings Doctor check. Writes stay in `services/cliInstall.ts`.
 */

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { getFlowHomeDir } from "./storagePaths";
import { captureStdout } from "./uvRuntime";

export interface CliStatus {
  installed: boolean;
  onPath: boolean;
  cliPath: string;
  shimPath: string;
}

const PROFILE_CANDIDATES = [
  ".zshrc",
  ".zprofile",
  ".bashrc",
  ".bash_profile",
  ".bash_login",
  ".profile",
];
const FISH_PROFILE = path.join(".config", "fish", "config.fish");

/** Split a PATH-like string for the target platform. */
export function splitPath(value: string, platform: NodeJS.Platform): string[] {
  const delimiter = platform === "win32" ? ";" : ":";
  return value
    .split(delimiter)
    .map((part) => part.trim().replace(/^"(.*)"$/, "$1"))
    .filter(Boolean);
}

export function samePathEntry(
  left: string,
  right: string,
  platform: NodeJS.Platform,
): boolean {
  const normalize = (p: string) => {
    const trimmed = p.replace(/[\\/]+$/, "");
    return platform === "win32" ? trimmed.toLowerCase() : trimmed;
  };
  return normalize(left) === normalize(right);
}

/** Append the marked PATH line to a POSIX profile text, once. */
export function updateProfileText(
  text: string,
  binDir: string,
  kind: "posix" | "fish" = "posix",
): { text: string; changed: boolean } {
  const line =
    kind === "fish"
      ? `set -gx PATH ${posixQuote(binDir)} $PATH`
      : `export PATH="$PATH:${doubleQuoteEscape(binDir)}"`;
  if (text.includes(line)) return { text, changed: false };
  const prefix = text.length === 0 || text.endsWith("\n") ? text : `${text}\n`;
  const spacer = prefix.length === 0 ? "" : "\n";
  return {
    text: `${prefix}${spacer}# Flow CLI\n${line}\n`,
    changed: true,
  };
}

function posixQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function doubleQuoteEscape(value: string): string {
  return value.replace(/[\\"$`]/g, (c) => `\\${c}`);
}

export function profileKind(file: string): "posix" | "fish" {
  return file.endsWith(`config${path.sep}fish${path.sep}config.fish`) ||
    file.endsWith("config.fish")
    ? "fish"
    : "posix";
}

export function profileTargets(home: string): string[] {
  const existing = PROFILE_CANDIDATES.map((name) =>
    path.join(home, name),
  ).filter((file) => fs.existsSync(file));
  const fish = path.join(home, FISH_PROFILE);
  if (existing.length === 0 && !fs.existsSync(fish)) {
    return [path.join(home, ".profile")];
  }
  return fs.existsSync(fish) ? [...existing, fish] : existing;
}

export function stringEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

export async function readWindowsUserPath(
  env: NodeJS.ProcessEnv,
): Promise<string> {
  const result = await captureStdout(
    "powershell",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment').GetValue('Path','',[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)",
    ],
    { timeoutMs: 15_000, env: stringEnv(env) },
  );
  if (result.code !== 0) {
    throw new Error(result.stderr.trim() || "could not read user PATH");
  }
  return result.stdout.trim();
}

/** Read-only check used by the command, flow doctor and the Doctor check. */
export async function inspectCli(
  options: {
    platform?: NodeJS.Platform;
    home?: string;
    env?: NodeJS.ProcessEnv;
    flowHome?: string;
  } = {},
): Promise<CliStatus> {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const home = options.home ?? os.homedir();
  const flowHome = options.flowHome ?? getFlowHomeDir({ platform, env, home });
  const cliPath = path.join(flowHome, "cli", "flow.cjs");
  const wasmPath = path.join(flowHome, "cli", "sql-wasm.wasm");
  const binDir = path.join(flowHome, "bin");
  const shimPath = path.join(
    binDir,
    platform === "win32" ? "flow.cmd" : "flow",
  );
  const installed =
    fs.existsSync(cliPath) &&
    fs.existsSync(wasmPath) &&
    fs.existsSync(shimPath);
  let onPath = splitPath(env.PATH ?? "", platform).some((part) =>
    samePathEntry(part, binDir, platform),
  );
  if (installed && !onPath) {
    try {
      if (platform === "win32") {
        const persisted = await readWindowsUserPath(env);
        onPath = splitPath(persisted, platform).some((part) =>
          samePathEntry(part, binDir, platform),
        );
      } else {
        onPath = profileTargets(home).some((file) => {
          if (!fs.existsSync(file)) return false;
          return (
            updateProfileText(
              fs.readFileSync(file, "utf8"),
              binDir,
              profileKind(file),
            ).changed === false
          );
        });
      }
    } catch {
      // keep the session PATH answer when the persisted check is unavailable
    }
  }
  return { installed, onPath, cliPath, shimPath };
}
