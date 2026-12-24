/**
 * toolProbe.ts — actually runs a host CLI (`<cmd> --version`) and reports
 * what happened: whether it launched, which version it printed, and which
 * binary on PATH was picked. Used by the Doctor checks and install
 * preflights so "OK" means "ran and printed a version", not "a file exists".
 */

import { spawnSync, type SpawnSyncReturns } from "child_process";

export interface ToolProbeResult {
  found: boolean;
  /** First `x.y[.z]` version found in the tool's output, if any. */
  version?: string;
  /** Absolute path the OS resolved `command` to (first match on PATH). */
  resolvedPath?: string;
  /** Raw first line of output, or the launch/exit error when not found. */
  output: string;
}

const PROBE_TIMEOUT_MS = 5000;

export function parseVersion(text: string): string | undefined {
  return /(\d+\.\d+(?:\.\d+)?)/.exec(text)?.[1];
}

/** Returns <0, 0, >0 like a comparator. Missing segments count as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * The Microsoft Store "App execution alias" folder. `python.exe` there is a
 * stub that opens the Store (or exits 9009) when Python is not installed, so
 * it must not count as the tool (version output may include a shim line).
 */
const WINDOWS_APPS_DIR = /[\\/]Microsoft[\\/]WindowsApps[\\/]/i;

export function isWindowsAppsStub(file: string): boolean {
  return WINDOWS_APPS_DIR.test(file);
}

const WINDOWS_RUNNABLE_EXT = /\.(exe|com|cmd|bat)$/i;
const WINDOWS_SHIM_EXT = /\.(cmd|bat)$/i;

interface PathLookup {
  path?: string;
  /** Every match was a Microsoft Store stub. */
  stubOnly?: boolean;
}

function lookupOnPath(command: string): PathLookup {
  const win = process.platform === "win32";
  if (/[\\/]/.test(command)) {
    return win && isWindowsAppsStub(command)
      ? { stubOnly: true }
      : { path: command };
  }
  try {
    const r = spawnSync(win ? "where" : "which", [command], {
      encoding: "utf-8",
      timeout: PROBE_TIMEOUT_MS,
      windowsHide: true,
    });
    if (r.status !== 0) return {};
    const lines = String(r.stdout)
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!win) return { path: lines[0] };
    // `where mmdc` lists npm's extension-less shell script before `mmdc.cmd`,
    // and Windows cannot run the former: prefer an entry it can launch.
    const real = lines.filter((l) => !isWindowsAppsStub(l));
    if (lines.length > 0 && real.length === 0) return { stubOnly: true };
    return { path: real.find((l) => WINDOWS_RUNNABLE_EXT.test(l)) ?? real[0] };
  } catch {
    return {};
  }
}

export function resolveOnPath(command: string): string | undefined {
  return lookupOnPath(command).path;
}

/** `"value"` for cmd.exe, or undefined when the value cannot be quoted safely. */
function quoteForCmd(value: string): string | undefined {
  // cmd expands %VAR% even inside quotes and `"` cannot be escaped reliably.
  if (/["%\r\n]/.test(value)) return undefined;
  return `"${value}"`;
}

function runVersionCommand(
  exe: string,
  args: string[],
): SpawnSyncReturns<string> {
  const options = {
    encoding: "utf-8" as const,
    timeout: PROBE_TIMEOUT_MS,
    windowsHide: true,
  };
  if (process.platform === "win32" && WINDOWS_SHIM_EXT.test(exe)) {
    // Node cannot spawn .cmd/.bat without a shell (EINVAL). Run cmd.exe
    // explicitly and quote the path and arguments ourselves.
    const parts = [exe, ...args].map(quoteForCmd);
    if (parts.some((p) => p === undefined)) {
      return {
        pid: 0,
        output: [],
        stdout: "",
        stderr: "",
        status: null,
        signal: null,
        error: new Error(`Cannot run ${exe}: unsafe characters in the command`),
      };
    }
    return spawnSync(
      process.env.ComSpec || "cmd.exe",
      ["/d", "/s", "/c", `"${parts.join(" ")}"`],
      { ...options, windowsVerbatimArguments: true },
    );
  }
  return spawnSync(exe, args, options);
}

export function probeTool(
  command: string,
  args: string[] = ["--version"],
): ToolProbeResult {
  try {
    let exe = command;
    let preResolved: string | undefined;
    if (process.platform === "win32") {
      const found = lookupOnPath(command);
      if (!found.path) {
        return {
          found: false,
          output: found.stubOnly
            ? `${command} is only the Microsoft Store stub (WindowsApps); install the real tool`
            : `${command} not found on PATH`,
        };
      }
      exe = found.path;
      preResolved = found.path;
    }
    const r = runVersionCommand(exe, args);
    if (r.error) return { found: false, output: r.error.message };
    const out = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim();
    const firstLine = out.split(/\r?\n/)[0] ?? "";
    if (r.status !== 0) {
      return {
        found: false,
        output: firstLine || `exited with code ${r.status}`,
      };
    }
    return {
      found: true,
      version: parseVersion(firstLine),
      resolvedPath: preResolved ?? resolveOnPath(command),
      output: firstLine,
    };
  } catch (err) {
    return {
      found: false,
      output: err instanceof Error ? err.message : String(err),
    };
  }
}
