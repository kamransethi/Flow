/**
 * Host diagram CLI seam: one registry-driven descriptor map for external
 * diagram renderers, one availability probe with a short cache, a bounded
 * render path through `captureProcess` with temp-dir cleanup, content-hash
 * cache and structured errors. Host and MCP safe: no `vscode` imports.
 */

import * as crypto from "crypto";
import * as os from "os";
import * as path from "path";
import * as fs from "fs/promises";
import {
  registerDoctorCheck,
  type DoctorCheckResult,
  type DoctorToolReport,
} from "./doctorChecks";
import { probeTool, type ToolProbeResult } from "./toolProbe";
import { captureProcess } from "./uvRuntime";
import {
  CLI_DESCRIPTOR_IDS,
  type GeneratedCliConfig,
} from "../shared/diagramRegistry.generated";
import {
  cliDescriptorConfig,
  cliDescriptorFormatId,
  cliInstallForFormat,
  diagramFormatById,
  diagramFormatLabel,
  type CliDescriptorId,
} from "../shared/diagramFormats";
import type {
  CliDiagramDiagnostic,
  CliDiagramError,
  CliDiagramErrorCode,
} from "../shared/cliDiagramTypes";

export type DiagramCliId = CliDescriptorId;

export interface DiagramCliDescriptor {
  id: DiagramCliId;
  /** Registry format row this CLI renders (e.g. "mermaid", "d2"). */
  formatId: string;
  /** Commands tried on PATH, first match wins (Windows shims included). */
  commandCandidates: readonly string[];
  versionArgs: readonly string[];
  inputExtension: string;
  outputExtension: string;
  timeoutMs: number;
  buildRenderArgs(inputFile: string, outputFile: string): string[];
}

function buildDescriptor(
  formatId: string,
  cli: GeneratedCliConfig,
): DiagramCliDescriptor {
  return {
    id: cli.id as DiagramCliId,
    formatId,
    commandCandidates: cli.commandCandidates,
    versionArgs: cli.versionArgs,
    inputExtension: cli.inputExtension,
    outputExtension: cli.outputExtension,
    timeoutMs: cli.timeoutMs,
    buildRenderArgs: (inputFile, outputFile) =>
      cli.renderArgs.map((arg) =>
        arg.replace(/\{input\}/g, inputFile).replace(/\{output\}/g, outputFile),
      ),
  };
}

export const DIAGRAM_CLI_DESCRIPTORS = Object.fromEntries(
  CLI_DESCRIPTOR_IDS.map((id) => {
    const formatId = cliDescriptorFormatId(id);
    const config = cliDescriptorConfig(id);
    if (!formatId || !config) {
      throw new Error(`Missing CLI descriptor for ${id}`);
    }
    return [id, buildDescriptor(formatId, config)];
  }),
) as Record<DiagramCliId, DiagramCliDescriptor>;

export type DiagramProbe = (command: string, args: string[]) => ToolProbeResult;

export interface DiagramCliRunnerOptions {
  timeoutMs: number;
  onLog?: (line: string) => void;
}

export type DiagramCliRunner = (
  command: string,
  args: string[],
  options: DiagramCliRunnerOptions,
) => Promise<void>;

export interface DiagramCliOptions {
  runner?: DiagramCliRunner;
  probe?: DiagramProbe;
  onLog?: (line: string) => void;
}

/** Short cache: installs and PATH edits reach the next export soon. */
const AVAILABILITY_TTL_MS = 60_000;
const MAX_CONCURRENT_RENDERS = 2;
const MAX_SOURCE_LENGTH = 262144;
const RENDER_CACHE_SIZE = 16;

interface AvailabilityEntry {
  command: string | null;
  expiresAt: number;
}

const availabilityCache = new Map<DiagramCliId, AvailabilityEntry>();
const renderCache = new Map<string, Buffer>();
let activeRenders = 0;
const renderQueue: Array<() => void> = [];

export class DiagramCliRunError extends Error {
  constructor(
    message: string,
    readonly output: string,
    readonly timedOut: boolean,
    readonly exitCode: number | null,
  ) {
    super(message);
    this.name = "DiagramCliRunError";
  }
}

function probeDescriptor(
  descriptor: DiagramCliDescriptor,
  probe: DiagramProbe,
): { command: string; probe: ToolProbeResult } {
  let firstFailure: ToolProbeResult | undefined;
  for (const command of descriptor.commandCandidates) {
    const result = probe(command, [...descriptor.versionArgs]);
    if (result.found) return { command, probe: result };
    firstFailure ??= result;
  }
  return {
    command: descriptor.commandCandidates[0] ?? descriptor.id,
    probe: firstFailure ?? {
      found: false,
      output: `${descriptor.id} not found on PATH`,
    },
  };
}

function resolveCommand(
  descriptor: DiagramCliDescriptor,
  probe: DiagramProbe,
): string | null {
  const now = Date.now();
  const cached = availabilityCache.get(descriptor.id);
  if (cached && cached.expiresAt > now) return cached.command;
  const found = probeDescriptor(descriptor, probe);
  const command = found.probe.found ? found.command : null;
  availabilityCache.set(descriptor.id, {
    command,
    expiresAt: now + AVAILABILITY_TTL_MS,
  });
  return command;
}

export async function checkCliAvailability(
  options: DiagramCliOptions = {},
): Promise<Record<DiagramCliId, boolean>> {
  const probe = options.probe ?? probeTool;
  const result = {} as Record<DiagramCliId, boolean>;
  for (const id of CLI_DESCRIPTOR_IDS) {
    result[id] = resolveCommand(DIAGRAM_CLI_DESCRIPTORS[id], probe) !== null;
  }
  return result;
}

/** Test-only: clears module-level caches. */
export function resetAvailabilityCacheForTest(): void {
  availabilityCache.clear();
  renderCache.clear();
}

export const __resetCliAvailabilityCacheForTest = resetAvailabilityCacheForTest;

/** Drops one CLI's cached availability after a recheck or PATH change. */
export function invalidateDiagramCliAvailability(id?: DiagramCliId): void {
  if (id) availabilityCache.delete(id);
  else availabilityCache.clear();
}

interface RenderQueueRelease {
  release: () => void;
}

function acquireRenderSlot(): Promise<RenderQueueRelease> {
  const start = (): RenderQueueRelease => {
    let released = false;
    return {
      release: () => {
        if (released) return;
        released = true;
        activeRenders -= 1;
        const next = renderQueue.shift();
        if (next) next();
      },
    };
  };
  if (activeRenders < MAX_CONCURRENT_RENDERS) {
    activeRenders += 1;
    return Promise.resolve(start());
  }
  return new Promise((resolve) => {
    renderQueue.push(() => {
      activeRenders += 1;
      resolve(start());
    });
  });
}

const defaultRunner: DiagramCliRunner = async (command, args, options) => {
  const result = await captureProcess(
    command,
    args,
    options.onLog ?? (() => {}),
    {},
    options.timeoutMs,
  );
  if (result.timedOut) {
    throw new DiagramCliRunError(
      `${command} timed out after ${options.timeoutMs}ms`,
      result.output,
      true,
      result.code,
    );
  }
  if (result.code !== 0) {
    throw new DiagramCliRunError(
      `${command} exited with code ${result.code}${result.output ? `: ${result.output.slice(-500)}` : ""}`,
      result.output,
      false,
      result.code,
    );
  }
};

/** Turn CLI stdout/stderr into line-numbered diagnostics (1-based when known). */
export function parseCliDiagnostics(output: string): CliDiagramDiagnostic[] {
  const cleaned = output.replace(/\r\n?/g, "\n").trim();
  if (!cleaned) return [];
  const diagnostics: CliDiagramDiagnostic[] = [];
  for (const rawLine of cleaned.split("\n")) {
    const line = rawLine.trimEnd();
    if (!line.trim()) continue;
    if (diagnostics.length >= 30) break;
    const match =
      /\bline\s+(\d+)\b/i.exec(line) ??
      /:(\d+):\s/.exec(line) ??
      /\[(\d+):\d+\]/.exec(line);
    diagnostics.push({
      line: match ? Number(match[1]) : null,
      message: line.trim().slice(0, 1000),
    });
  }
  if (diagnostics.length === 0) {
    diagnostics.push({ line: null, message: cleaned.slice(0, 2000) });
  }
  return diagnostics;
}

function cacheKey(
  descriptor: DiagramCliDescriptor,
  sourceCode: string,
): string {
  return `${descriptor.id}:${crypto.createHash("sha256").update(sourceCode).digest("hex")}`;
}

function getCachedRender(key: string): Buffer | undefined {
  const hit = renderCache.get(key);
  if (!hit) return undefined;
  renderCache.delete(key);
  renderCache.set(key, hit);
  return hit;
}

function setCachedRender(key: string, output: Buffer): void {
  renderCache.set(key, output);
  while (renderCache.size > RENDER_CACHE_SIZE) {
    const oldest = renderCache.keys().next().value;
    if (oldest === undefined) break;
    renderCache.delete(oldest);
  }
}

type InternalRenderResult =
  | { ok: true; output: Buffer }
  | {
      ok: false;
      code: CliDiagramErrorCode;
      reason: string;
      detail?: string;
      diagnostics?: CliDiagramDiagnostic[];
    };

async function renderWithCliInternal(
  descriptor: DiagramCliDescriptor,
  sourceCode: string,
  nodeId: string,
  options: DiagramCliOptions = {},
): Promise<InternalRenderResult> {
  const probe = options.probe ?? probeTool;
  const command = resolveCommand(descriptor, probe);
  if (!command) {
    return {
      ok: false,
      code: "not-installed",
      reason: `${descriptor.commandCandidates[0] ?? descriptor.id} was not found on PATH`,
    };
  }
  const key = cacheKey(descriptor, sourceCode);
  const cached = getCachedRender(key);
  if (cached) return { ok: true, output: cached };

  const runner = options.runner ?? defaultRunner;
  const slot = await acquireRenderSlot();
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), `${descriptor.id}-`));
  const inputFile = path.join(tmpDir, `${nodeId}${descriptor.inputExtension}`);
  const outputFile = path.join(
    tmpDir,
    `${nodeId}${descriptor.outputExtension}`,
  );
  try {
    await fs.writeFile(inputFile, sourceCode, "utf-8");
    await runner(command, descriptor.buildRenderArgs(inputFile, outputFile), {
      timeoutMs: descriptor.timeoutMs,
      onLog: options.onLog,
    });
    const output = await fs.readFile(outputFile);
    setCachedRender(key, output);
    return { ok: true, output };
  } catch (error) {
    if (error instanceof DiagramCliRunError) {
      const diagnostics = parseCliDiagnostics(error.output);
      return {
        ok: false,
        code: error.timedOut ? "timeout" : "render-failed",
        reason: error.timedOut ? `${descriptor.id} timed out` : error.message,
        ...(error.output.trim()
          ? { detail: error.output.trim().slice(0, 4000) }
          : {}),
        diagnostics,
      };
    }
    const message = error instanceof Error ? error.message : String(error);
    const diagnostics = parseCliDiagnostics(message);
    return {
      ok: false,
      code: "render-failed",
      reason: message,
      diagnostics,
    };
  } finally {
    slot.release();
    await fs
      .rm(tmpDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      })
      .catch(() => {});
  }
}

/** Legacy bytes-or-null entry point used by export paths. */
export async function renderWithCli(
  descriptor: DiagramCliDescriptor,
  sourceCode: string,
  nodeId: string,
  options: DiagramCliOptions = {},
): Promise<Buffer | null> {
  const result = await renderWithCliInternal(
    descriptor,
    sourceCode,
    nodeId,
    options,
  );
  return result.ok ? result.output : null;
}

export type DiagramCliRenderResult =
  | {
      ok: true;
      formatId: string;
      outputFormat: "svg" | "png";
      output: Buffer;
    }
  | { ok: false; error: CliDiagramError };

function cliError(
  formatId: string,
  code: CliDiagramErrorCode,
  message: string,
  reason: string,
  extras: {
    detail?: string;
    diagnostics?: CliDiagramDiagnostic[];
  } = {},
): CliDiagramError {
  const format = diagramFormatById(formatId);
  const install = cliInstallForFormat(formatId);
  return {
    code,
    message,
    reason,
    ...(extras.detail ? { detail: extras.detail } : {}),
    diagnostics: extras.diagnostics ?? [],
    formatId,
    cliName: format?.label ?? diagramFormatLabel(formatId),
    ...(install?.docsUrl ? { docsUrl: install.docsUrl } : {}),
  };
}

function cliDescriptorForFormat(
  formatId: string,
): DiagramCliDescriptor | undefined {
  const config = diagramFormatById(formatId)?.cli;
  return config
    ? DIAGRAM_CLI_DESCRIPTORS[config.id as DiagramCliId]
    : undefined;
}

/**
 * Structured render for a registry CLI format (D2, DOT) used by fences,
 * the preview-first file editor and agent tools.
 */
export async function renderDiagramWithCli(
  formatId: string,
  sourceCode: string,
  nodeId: string,
  options: DiagramCliOptions = {},
): Promise<DiagramCliRenderResult> {
  const format = diagramFormatById(formatId);
  if (!format || !format.cli || !cliDescriptorForFormat(formatId)) {
    return {
      ok: false,
      error: cliError(
        formatId,
        "engine-unavailable",
        `${diagramFormatLabel(formatId)} is not configured`,
        `No CLI descriptor is registered for "${formatId}".`,
      ),
    };
  }
  if (sourceCode.length > MAX_SOURCE_LENGTH) {
    return {
      ok: false,
      error: cliError(
        formatId,
        "input-too-large",
        `${format.label} source is too large`,
        `The source is ${sourceCode.length} characters; the limit is ${MAX_SOURCE_LENGTH}.`,
      ),
    };
  }
  const descriptor = cliDescriptorForFormat(formatId) as DiagramCliDescriptor;
  const result = await renderWithCliInternal(
    descriptor,
    sourceCode,
    nodeId,
    options,
  );
  if (!result.ok) {
    const titles: Record<CliDiagramErrorCode, string> = {
      "not-installed": `${format.label} CLI is not installed`,
      "version-unsupported": `${format.label} CLI version is not supported`,
      "render-failed": `${format.label} could not render this diagram`,
      timeout: `${format.label} took too long to render`,
      cancelled: `${format.label} render was cancelled`,
      "input-too-large": `${format.label} source is too large`,
      "engine-unavailable": `${format.label} is not available`,
    };
    return {
      ok: false,
      error: cliError(
        formatId,
        result.code,
        titles[result.code],
        result.reason,
        {
          detail: result.detail,
          diagnostics: result.diagnostics,
        },
      ),
    };
  }
  const outputFormat: "svg" | "png" =
    descriptor.outputExtension.toLowerCase() === ".svg" ? "svg" : "png";
  return { ok: true, formatId, outputFormat, output: result.output };
}

export async function renderMermaid(
  sourceCode: string,
  nodeId: string,
  options: DiagramCliOptions = {},
): Promise<Buffer | null> {
  return renderWithCli(
    DIAGRAM_CLI_DESCRIPTORS.mmdc,
    sourceCode,
    nodeId,
    options,
  );
}

export async function renderDrawio(
  sourceCode: string,
  nodeId: string,
  options: DiagramCliOptions = {},
): Promise<Buffer | null> {
  return renderWithCli(
    DIAGRAM_CLI_DESCRIPTORS.drawio,
    sourceCode,
    nodeId,
    options,
  );
}

export async function checkDiagramClis(
  options: DiagramCliOptions = {},
): Promise<DoctorCheckResult> {
  const probe = options.probe ?? probeTool;
  const tools: DoctorToolReport[] = (
    Object.keys(DIAGRAM_CLI_DESCRIPTORS) as DiagramCliId[]
  ).map((id) => {
    const descriptor = DIAGRAM_CLI_DESCRIPTORS[id];
    const found = probeDescriptor(descriptor, probe);
    const name = descriptor.commandCandidates[0] ?? descriptor.id;
    return found.probe.found
      ? {
          name,
          status: "pass" as const,
          version: found.probe.version,
          path: found.probe.resolvedPath,
        }
      : { name, status: "warn" as const, note: found.probe.output };
  });
  const missing = tools.filter((t) => t.status !== "pass").map((t) => t.name);
  if (missing.length === 0) {
    return {
      status: "pass",
      detail: tools.map((t) => `${t.name} ${t.version ?? "?"}`).join(", "),
      tools,
    };
  }
  return {
    status: "warn",
    detail: `${missing.join(", ")} could not be run`,
    fixHint:
      "Install a missing CLI from the project's download page, then choose Check again in its diagram preview.",
    tools,
  };
}

registerDoctorCheck({
  id: "diagram-clis",
  label: "Diagram rendering CLIs (mmdc, draw.io, d2, dot)",
  description:
    "Renders Mermaid, draw.io, D2 and Graphviz DOT diagrams as images; optional, falls back to a placeholder",
  priority: 8,
  run: checkDiagramClis,
});
