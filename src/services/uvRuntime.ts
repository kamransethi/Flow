/**
 * Generic `uv` / child-process helpers shared by the plugin installer
 * (features/plugins/pythonEnv.ts).
 */

import { spawn, spawnSync } from "child_process";
import { compareVersions, probeTool } from "./toolProbe";

export type PluginInstallLogCallback = (line: string) => void;

export class PluginInstallError extends Error {}

export function getSystemUvCommand(): string {
  return process.platform === "win32" ? "uv.exe" : "uv";
}

export function commandResolves(
  cmd: string,
  args: string[] = ["--version"],
): boolean {
  try {
    return (
      spawnSync(cmd, args, { stdio: "ignore", windowsHide: true }).status === 0
    );
  } catch {
    return false;
  }
}

/**
 * Oldest `uv` that can parse this project's `uv.lock` (lockfile revision 3,
 * where the dynamic-version root package has no `version` field). Older uv
 * fails with "Failed to parse `uv.lock` ... missing field `version`".
 */
export const MIN_UV_VERSION = "0.8.0";

/** Returns an actionable message when `uv` is too old, else undefined. */
export function describeUnsupportedUv(
  version: string | undefined,
  resolvedPath?: string,
): string | undefined {
  if (!version || compareVersions(version, MIN_UV_VERSION) >= 0) {
    return undefined;
  }
  return `uv ${version}${resolvedPath ? ` (${resolvedPath})` : ""} is too old to read this project's uv.lock (needs >= ${MIN_UV_VERSION}). Run 'uv self update', or remove the old uv so a newer one on PATH is used.`;
}

/** Install preflight: throws PluginInstallError if `uv` is missing or too old. */
export function assertUvSupported(uvPath: string): void {
  const probe = probeTool(uvPath);
  if (!probe.found) {
    throw new PluginInstallError(
      `uv not found or not runnable (${probe.output}). Install uv from https://docs.astral.sh/uv/getting-started/installation/ and reload the window.`,
    );
  }
  const message = describeUnsupportedUv(probe.version, probe.resolvedPath);
  if (message) throw new PluginInstallError(message);
}

/** Writes each chunk to onLog line-by-line, so multi-line output doesn't
 * arrive as one giant blob (chunks don't align with newlines). */
function forwardLines(chunk: Buffer, onLog: PluginInstallLogCallback): void {
  for (const line of String(chunk).split("\n")) {
    if (line.length > 0) onLog(line);
  }
}

export interface CapturedProcess {
  /** Exit code; null when the process was killed by a signal. */
  code: number | null;
  /** Combined stdout + stderr. */
  output: string;
  /** True when the run hit `timeoutMs` and was killed. */
  timedOut?: boolean;
}

/**
 * Runs a command to completion with no shell (arguments pass through
 * intact on Windows), forwarding output line-by-line to `onLog`. Resolves
 * with the exit code and output whatever the code; rejects only when the
 * command can't be launched.
 */
export function captureProcess(
  command: string,
  args: string[],
  onLog: PluginInstallLogCallback = () => {},
  env: Record<string, string> = {},
  timeoutMs?: number,
): Promise<CapturedProcess> {
  return new Promise((resolve, reject) => {
    onLog(`$ ${command} ${args.join(" ")}`);
    let child;
    try {
      child = spawn(command, args, {
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, ...env },
        windowsHide: true,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      onLog(`✗ Failed to launch: ${message}`);
      reject(new PluginInstallError(`Failed to launch ${command}: ${message}`));
      return;
    }
    let combined = "";
    let launchFailed = false;
    let timedOut = false;
    const timer = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          child.kill();
        }, timeoutMs)
      : undefined;
    child.stdout?.on("data", (chunk: Buffer) => {
      combined += String(chunk);
      forwardLines(chunk, onLog);
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      combined += String(chunk);
      forwardLines(chunk, onLog);
    });
    child.on("error", (err) => {
      launchFailed = true;
      if (timer) clearTimeout(timer);
      onLog(`✗ Failed to launch: ${err.message}`);
      reject(
        new PluginInstallError(`Failed to launch ${command}: ${err.message}`),
      );
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      if (launchFailed) return;
      onLog(`(exit code ${code})`);
      resolve({ code, output: combined, timedOut });
    });
  });
}

export interface CapturedStdout {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

/**
 * Runs a command with no shell and returns stdout and stderr separately.
 * For machine-readable output (JSON from `gh api`, spec 157): stdout is
 * returned, never logged; only the command line and stderr reach `onLog`.
 * `stdin`, when given, is written then closed. A run past `timeoutMs` is
 * killed and reported with `timedOut`. Rejects only when the command can't
 * be launched.
 */
export function captureStdout(
  command: string,
  args: string[],
  opts: {
    onLog?: PluginInstallLogCallback;
    stdin?: string;
    cwd?: string;
    timeoutMs?: number;
    env?: Record<string, string>;
  } = {},
): Promise<CapturedStdout> {
  const onLog = opts.onLog ?? (() => {});
  return new Promise((resolve, reject) => {
    onLog(`$ ${command} ${args.join(" ")}`);
    let child;
    try {
      child = spawn(command, args, {
        stdio: [opts.stdin === undefined ? "ignore" : "pipe", "pipe", "pipe"],
        env: { ...process.env, ...(opts.env ?? {}) },
        cwd: opts.cwd,
        windowsHide: true,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      reject(new PluginInstallError(`Failed to launch ${command}: ${message}`));
      return;
    }
    const out: Buffer[] = [];
    let stderr = "";
    let timedOut = false;
    let settled = false;
    const timer = opts.timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          child.kill();
        }, opts.timeoutMs)
      : undefined;
    child.stdout?.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += String(chunk);
      forwardLines(chunk, onLog);
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      onLog(`✗ Failed to launch: ${err.message}`);
      reject(
        new PluginInstallError(`Failed to launch ${command}: ${err.message}`),
      );
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve({
        code,
        stdout: Buffer.concat(out).toString("utf8"),
        stderr,
        timedOut,
      });
    });
    if (opts.stdin !== undefined) {
      child.stdin?.end(opts.stdin);
    }
  });
}

/** Runs a command to completion, forwarding output line-by-line and
 * rejecting with `PluginInstallError` on a non-zero exit or launch failure. */
export async function runProcess(
  command: string,
  args: string[],
  onLog: PluginInstallLogCallback = () => {},
  env: Record<string, string> = {},
  timeoutMs?: number,
): Promise<void> {
  const { code, output } = await captureProcess(
    command,
    args,
    onLog,
    env,
    timeoutMs,
  );
  if (code !== 0) {
    throw new PluginInstallError(
      `${command} exited with code ${code}${output ? `: ${output.slice(-500)}` : ""}`,
    );
  }
}

/** Returns the install error message unchanged. */
export function translateInstallError(message: string): string {
  return message;
}
