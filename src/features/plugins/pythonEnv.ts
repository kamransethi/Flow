/**
 * pythonEnv.ts — shared Python environment provisioning for the plugin system
 * (spec 110): `uv` invocation and process logging for file-command plugins.
 *
 * The generic `uv`/process primitives live in `src/services/uvRuntime.ts` and
 * are re-exported here.
 */

import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import { spawn } from "child_process";
import {
  registerDoctorCheck,
  type DoctorCheckResult,
  type DoctorToolReport,
} from "../../services/doctorChecks";
import { probeTool, type ToolProbeResult } from "../../services/toolProbe";
import { getFlowHomeDir } from "../../core/graph/storagePaths";
import {
  parseProtocolLine,
  type PluginProtocolMessage,
  type PluginResultMessage,
} from "./protocol";

// Generic uv/process helpers moved to services/uvRuntime.ts; re-exported so
// plugin modules and their tests keep importing them from here.
import {
  PluginInstallError,
  assertUvSupported,
  describeUnsupportedUv,
  getSystemUvCommand,
  MIN_UV_VERSION,
  runProcess,
  translateInstallError,
  type PluginInstallLogCallback,
} from "../../services/uvRuntime";
export {
  PluginInstallError,
  assertUvSupported,
  describeUnsupportedUv,
  getSystemUvCommand,
  MIN_UV_VERSION,
  runProcess,
  translateInstallError,
  type PluginInstallLogCallback,
};
export { commandResolves } from "../../services/uvRuntime";

/** Parent directory for provisioned per-plugin `uv` environments (bundled plugins only — see data-model.md § ExternalPlugin.projectDir). */
export function getPluginsRuntimeDir(): string {
  return path.join(getFlowHomeDir(), "plugins-runtime");
}

function toolReport(
  name: string,
  probe: ToolProbeResult,
  missingStatus: "fail" | "warn",
): DoctorToolReport {
  return probe.found
    ? {
        name,
        status: "pass",
        version: probe.version,
        path: probe.resolvedPath,
      }
    : { name, status: missingStatus, note: probe.output };
}

export async function checkPythonEnv(): Promise<DoctorCheckResult> {
  const uvCmd = getSystemUvCommand();
  const pythonLabel = process.platform === "win32" ? "python" : "python3";
  const uv = probeTool(uvCmd);
  const python = probeTool(pythonLabel);
  const node = probeTool("node");
  const tools: DoctorToolReport[] = [
    toolReport("uv", uv, "fail"),
    toolReport(pythonLabel, python, "warn"),
    toolReport("node", node, "warn"),
  ];
  if (!uv.found) {
    return {
      status: "fail",
      detail: `${uvCmd} could not be run: ${uv.output}`,
      fixHint:
        "Install uv from https://docs.astral.sh/uv/getting-started/installation/, then reload the window.",
      tools,
    };
  }
  const tooOld = describeUnsupportedUv(uv.version, uv.resolvedPath);
  if (tooOld) {
    tools[0] = {
      ...tools[0],
      status: "fail",
      note: `needs >= ${MIN_UV_VERSION}`,
    };
    return {
      status: "fail",
      detail: tooOld,
      fixHint: "Run 'uv self update', then reload the window.",
      tools,
    };
  }
  const missing = tools.filter((t) => t.status !== "pass").map((t) => t.name);
  if (missing.length > 0) {
    return {
      status: "warn",
      detail: `${missing.join(", ")} could not be run`,
      fixHint: `Install ${missing.join(", ")} and ensure it's on your shell's PATH, then reload the window.`,
      tools,
    };
  }
  return {
    status: "pass",
    detail: `uv ${uv.version ?? "?"}, ${pythonLabel} ${python.version ?? "?"}, node ${node.version ?? "?"}`,
    tools,
  };
}

registerDoctorCheck({
  id: "python-env",
  label: "Python / uv / node environment",
  description: "Required to install and run the markitdown plugin",
  priority: 1,
  run: checkPythonEnv,
});

/** Exposed for tests only — clears the in-flight install coalescing map. */
export function __resetInFlightInstallsForTests(): void {
  inFlightInstalls.clear();
}

/** Per-plugin install bookkeeping — fingerprint-and-skip pattern. */
export interface PluginInstallState {
  manifestFingerprint: string;
  installedAt: string;
}

function getPluginInstallStatePath(projectDir: string): string {
  return path.join(projectDir, ".install-state.json");
}

export function readPluginInstallState(
  projectDir: string,
): PluginInstallState | undefined {
  try {
    const raw = fs.readFileSync(getPluginInstallStatePath(projectDir), "utf8");
    return JSON.parse(raw) as PluginInstallState;
  } catch {
    return undefined;
  }
}

export function writePluginInstallState(
  projectDir: string,
  state: PluginInstallState,
): void {
  fs.mkdirSync(projectDir, { recursive: true });
  fs.writeFileSync(
    getPluginInstallStatePath(projectDir),
    JSON.stringify(state, null, 2),
  );
}

/**
 * Content fingerprint of a plugin's whole source tree — used to detect
 * "plugin source changed since last install, re-copy + re-sync". Covers every
 * source file (manifest, entry script, requirements, helper modules), not
 * just manifest + requirements: otherwise editing the entry script (e.g.
 * markitdown_runner.py) would leave the stale copy running in the runtime dir.
 * Excludes the provisioned `.venv`, the install-state file, and Python caches,
 * which are outputs of the install rather than inputs to it.
 */
const FINGERPRINT_EXCLUDES = new Set([
  ".venv",
  ".install-state.json",
  "__pycache__",
]);

export function computePluginSourceFingerprint(sourceDir: string): string {
  const hash = crypto.createHash("sha1");
  const walk = (dir: string, rel: string): void => {
    const entries = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => !FINGERPRINT_EXCLUDES.has(e.name))
      .sort((a, b) => a.name.localeCompare(b.name)); // stable order
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(abs, relPath);
      } else if (entry.isFile()) {
        hash.update(relPath);
        hash.update(fs.readFileSync(abs));
      }
    }
  };
  walk(sourceDir, "");
  return hash.digest("hex");
}

function copyDirRecursive(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export type PluginInstallProgressCallback = (progress: {
  phase: "copying" | "syncing" | "ready" | "error";
  detail: string;
}) => void;

export interface EnsurePluginEnvironmentOptions {
  pluginId: string;
  /** Directory containing plugin.json, the entry script, and requirements file. */
  manifestDir: string;
  /** External plugins are already user-writable in place; bundled plugins
   * must be copied out of the (potentially read-only) extension install dir. */
  copyToRuntimeDir: boolean;
  pythonVersion: string;
  /** Relative (to manifestDir) path to the requirements file. */
  requirementsRelPath: string;
  onProgress?: PluginInstallProgressCallback;
  onLog?: PluginInstallLogCallback;
}

export interface EnsurePluginEnvironmentResult {
  uvPath: string;
  /** Directory `uv` actually ran in — pass this to runPluginScript(). */
  projectDir: string;
}

/**
 * Per-plugin in-flight install coalescing. Without this, two overlapping
 * commands for the same plugin (e.g. clicking "Convert to Markdown" then
 * "Open as Markdown" on the same file before the first finishes installing)
 * each independently see "not up to date," and BOTH run
 * `fs.rmSync(projectDir)` + copy + `uv venv` + `uv pip install` concurrently
 * against the *same* venv directory. Two `uv pip install` runs writing into
 * the same site-packages concurrently can tear a file mid-write (one
 * process's wheel extraction interleaving with another's), which surfaces
 * later as a bizarre, intermittent `ModuleNotFoundError` for some
 * arbitrary submodule (e.g. `markitdown.converters._pptx_converter`) even
 * though the conversion that "won" the race still produced a valid .md
 * file — exactly the bug this fixes. Keyed by plugin id since there can be
 * several plugins.
 */
const inFlightInstalls = new Map<
  string,
  Promise<EnsurePluginEnvironmentResult>
>();

/**
 * Copies the plugin's source into its managed runtime dir when needed, then
 * runs `uv sync` there with the system `uv`. Skips the
 * copy (and the sync, if already up to date) when the manifest fingerprint
 * is unchanged from the last successful install (FR-009 first-use latency;
 * mirrors ensureManagedInstall's re-install-reuses-existing-files behavior).
 * Concurrent calls for the same `pluginId` share a single in-flight
 * install rather than racing (see `inFlightInstalls` above).
 */
export function ensurePluginPythonEnvironment(
  opts: EnsurePluginEnvironmentOptions,
): Promise<EnsurePluginEnvironmentResult> {
  const existing = inFlightInstalls.get(opts.pluginId);
  if (existing) return existing;

  const promise = doEnsurePluginPythonEnvironment(opts).finally(() => {
    inFlightInstalls.delete(opts.pluginId);
  });
  inFlightInstalls.set(opts.pluginId, promise);
  return promise;
}

async function doEnsurePluginPythonEnvironment(
  opts: EnsurePluginEnvironmentOptions,
): Promise<EnsurePluginEnvironmentResult> {
  const uvPath = getSystemUvCommand();
  const onLog = opts.onLog ?? (() => {});
  const onProgress = opts.onProgress ?? (() => {});

  const projectDir = opts.copyToRuntimeDir
    ? path.join(getPluginsRuntimeDir(), opts.pluginId)
    : opts.manifestDir;

  // Fingerprint the whole source tree so any change (manifest, requirements,
  // OR the entry script / helper modules) triggers a re-copy + re-sync.
  const fingerprint = computePluginSourceFingerprint(opts.manifestDir);

  const existingState = readPluginInstallState(projectDir);
  const upToDate = existingState?.manifestFingerprint === fingerprint;

  if (opts.copyToRuntimeDir && !upToDate) {
    onProgress({
      phase: "copying",
      detail: `Copying ${opts.pluginId} to ${projectDir}...`,
    });
    onLog(`$ copy ${opts.manifestDir} -> ${projectDir}`);
    fs.rmSync(projectDir, { recursive: true, force: true });
    copyDirRecursive(opts.manifestDir, projectDir);
    onLog("Copy complete.");
  }

  if (upToDate) {
    return { uvPath, projectDir };
  }

  onProgress({
    phase: "syncing",
    detail: `Installing ${opts.pluginId}'s dependencies (this can take a while on first run)...`,
  });
  try {
    assertUvSupported(uvPath);
    await runProcess(
      uvPath,
      ["venv", "--python", opts.pythonVersion, path.join(projectDir, ".venv")],
      onLog,
    );
    await runProcess(
      uvPath,
      [
        "pip",
        "install",
        "--python",
        getVenvPythonPath(projectDir),
        "-r",
        path.join(projectDir, opts.requirementsRelPath),
      ],
      onLog,
    );
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : String(err);
    const message = translateInstallError(rawMessage);
    onProgress({ phase: "error", detail: message });
    throw new PluginInstallError(message);
  }

  writePluginInstallState(projectDir, {
    manifestFingerprint: fingerprint,
    installedAt: new Date().toISOString(),
  });
  onProgress({ phase: "ready", detail: "Ready." });
  return { uvPath, projectDir };
}

function getVenvPythonPath(projectDir: string): string {
  const isWindows = process.platform === "win32";
  return isWindows
    ? path.join(projectDir, ".venv", "Scripts", "python.exe")
    : path.join(projectDir, ".venv", "bin", "python");
}

export interface RunPluginScriptResult {
  stdout: string;
  stderr: string;
  /** The last `result` protocol message the script emitted, if any (spec 111). */
  result?: PluginResultMessage;
}

export interface RunPluginScriptOptions {
  env?: Record<string, string>;
  timeoutMs?: number;
  /** Invoked for each recognized protocol message as it streams in. */
  onMessage?: (message: PluginProtocolMessage) => void;
}

/**
 * Runs a plugin's entry script inside its provisioned venv, streaming stdout
 * line-by-line: lines that are protocol messages (spec 111) are delivered to
 * `onMessage` in real time, and the last `result` message is returned; every
 * other line is captured in `stdout` for the caller (e.g. the legacy
 * `CHARS:<n>` fallback). Python is run with `-u` so protocol lines are not
 * block-buffered when stdout is piped.
 */
export function runPluginScript(
  projectDir: string,
  scriptPath: string,
  args: string[],
  options: RunPluginScriptOptions = {},
): Promise<RunPluginScriptResult> {
  const { env = {}, timeoutMs = 300000, onMessage } = options;
  return new Promise((resolve, reject) => {
    const venvPython = getVenvPythonPath(projectDir);
    let child;
    try {
      child = spawn(venvPython, ["-u", scriptPath, ...args], {
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, ...env },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      reject(
        new PluginInstallError(`Failed to launch plugin script: ${message}`),
      );
      return;
    }

    let stdout = "";
    let stderr = "";
    let stdoutBuffer = "";
    let lastResult: PluginResultMessage | undefined;
    let isTimedOut = false;

    const handleLine = (line: string): void => {
      const message = parseProtocolLine(line);
      if (message) {
        if (message.type === "result") lastResult = message;
        onMessage?.(message);
      } else {
        // Not a protocol line — keep it as ordinary captured stdout.
        stdout += (stdout ? "\n" : "") + line;
      }
    };

    const timeout = setTimeout(() => {
      isTimedOut = true;
      child.kill("SIGTERM");
      reject(
        new PluginInstallError(`Plugin script timed out after ${timeoutMs}ms`),
      );
    }, timeoutMs);

    child.stdout?.on("data", (data) => {
      stdoutBuffer += data.toString();
      let newlineIndex: number;
      while ((newlineIndex = stdoutBuffer.indexOf("\n")) !== -1) {
        const line = stdoutBuffer.slice(0, newlineIndex);
        stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);
        handleLine(line);
      }
    });
    child.stderr?.on("data", (data) => (stderr += data.toString()));

    child.on("close", (code) => {
      clearTimeout(timeout);
      if (isTimedOut) return;
      if (stdoutBuffer.length > 0) handleLine(stdoutBuffer); // trailing partial line
      if (code === 0) {
        resolve({
          stdout: stdout.trim(),
          stderr: stderr.trim(),
          result: lastResult,
        });
      } else {
        const detail =
          stderr.trim().replace(/^Error:\s*/, "") || `exit code ${code}`;
        reject(new PluginInstallError(detail));
      }
    });

    child.on("error", (err) => {
      clearTimeout(timeout);
      if (!isTimedOut) {
        reject(
          new PluginInstallError(
            `Failed to launch plugin script: ${err.message}`,
          ),
        );
      }
    });
  });
}
