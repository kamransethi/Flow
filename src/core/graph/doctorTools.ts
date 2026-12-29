/**
 * Shared tool detection for the Settings Doctor checks and `flow doctor`.
 * Host and CLI both call these functions, so a found tool, version and path
 * never differs between the two surfaces.
 */

import {
  DIAGRAM_CLI_DESCRIPTORS,
  probeDiagramCliDescriptor,
} from "./diagramCli";
import { probeTool, type ToolProbeResult } from "./toolProbe";

export type DoctorStatus = "pass" | "warn" | "fail" | "skip";

export interface DoctorToolReport {
  name: string;
  status: DoctorStatus;
  version?: string;
  /** Resolved binary path, so a stale second install on PATH is visible. */
  path?: string;
  note?: string;
}

/** Commands the user runs themselves, plus the docs page, for checks Flow
 * only reads (macOS toolchain). The Doctor shows each command with a copy
 * button and a docs button. */
export interface DoctorFix {
  commands: string[];
  docsUrl: string;
  /** Context shown above the commands. */
  note?: string;
}

export interface DoctorCheckResult {
  status: DoctorStatus;
  detail: string;
  fixHint?: string;
  fix?: DoctorFix;
  tools?: DoctorToolReport[];
}

export type DoctorProbe = (command: string, args: string[]) => ToolProbeResult;

export const MIN_NODE_MAJOR = 22;

export function defaultDoctorProbe(
  command: string,
  args: string[] = ["--version"],
): ToolProbeResult {
  return probeTool(command, args);
}

export interface ProbedCandidate {
  command: string;
  probe: ToolProbeResult;
}

/** Try command candidates in order and return the first that runs. */
export function probeFirst(
  candidates: readonly string[],
  versionArgs: readonly string[],
  probe: DoctorProbe = defaultDoctorProbe,
): ProbedCandidate {
  let firstFailure: ToolProbeResult | undefined;
  for (const command of candidates) {
    const result = probe(command, [...versionArgs]);
    if (result.found) return { command, probe: result };
    firstFailure ??= result;
  }
  return {
    command: candidates[0] ?? "",
    probe: firstFailure ?? {
      found: false,
      output: `${candidates[0] ?? "tool"} not found on PATH`,
    },
  };
}

export function toolReportFromProbe(
  name: string,
  found: ProbedCandidate,
  missingStatus: "warn" | "fail" = "warn",
): DoctorToolReport {
  return found.probe.found
    ? {
        name,
        status: "pass",
        version: found.probe.version,
        path: found.probe.resolvedPath,
      }
    : {
        name,
        status: missingStatus,
        note: found.probe.output,
      };
}

/** Report for every registry diagram CLI (mmdc, draw.io, d2, dot). */
export function detectDiagramCliTools(
  probe: DoctorProbe = defaultDoctorProbe,
): DoctorToolReport[] {
  return Object.values(DIAGRAM_CLI_DESCRIPTORS).map((descriptor) => {
    const found = probeDiagramCliDescriptor(descriptor, probe);
    const name = descriptor.commandCandidates[0] ?? descriptor.id;
    return found.probe.found
      ? {
          name,
          status: "pass",
          version: found.probe.version,
          path: found.probe.resolvedPath,
        }
      : { name, status: "warn", note: found.probe.output };
  });
}

/** Report for one registry diagram CLI descriptor id. */
export function detectDiagramCliTool(
  id: keyof typeof DIAGRAM_CLI_DESCRIPTORS,
  probe: DoctorProbe = defaultDoctorProbe,
): DoctorToolReport {
  const descriptor = DIAGRAM_CLI_DESCRIPTORS[id];
  const found = probeDiagramCliDescriptor(descriptor, probe);
  return toolReportFromProbe(descriptor.commandCandidates[0] ?? descriptor.id, {
    command: found.command,
    probe: found.probe,
  });
}

export interface GitDetection {
  tool: DoctorToolReport;
  output: string;
}

export function detectGit(
  probe: DoctorProbe = defaultDoctorProbe,
): GitDetection {
  const found = probeFirst(["git"], ["--version"], probe);
  return {
    tool: toolReportFromProbe("git", found, "fail"),
    output: found.probe.output,
  };
}

export interface PythonEnvDetection {
  uv: ToolProbeResult;
  python: ToolProbeResult;
  node: ToolProbeResult;
  uvCommand: string;
  pythonCommand: string;
  tools: DoctorToolReport[];
}

export function detectPythonEnv(
  probe: DoctorProbe = defaultDoctorProbe,
  platform: NodeJS.Platform = process.platform,
): PythonEnvDetection {
  const uvCommand = platform === "win32" ? "uv.exe" : "uv";
  const pythonCommand = platform === "win32" ? "python" : "python3";
  const uv = probe(uvCommand, ["--version"]);
  const python = probe(pythonCommand, ["--version"]);
  const node = probe("node", ["--version"]);
  const report = (
    name: string,
    result: ToolProbeResult,
    missingStatus: "warn" | "fail",
  ): DoctorToolReport =>
    result.found
      ? {
          name,
          status: "pass",
          version: result.version,
          path: result.resolvedPath,
        }
      : { name, status: missingStatus, note: result.output };
  return {
    uv,
    python,
    node,
    uvCommand,
    pythonCommand,
    tools: [
      report("uv", uv, "fail"),
      report(pythonCommand, python, "warn"),
      report("node", node, "warn"),
    ],
  };
}

/** LibreOffice's executable is not always on PATH (macOS app bundle, Windows). */
export function libreOfficeCandidates(
  platform: NodeJS.Platform = process.platform,
): string[] {
  if (platform === "darwin") {
    return ["soffice", "/Applications/LibreOffice.app/Contents/MacOS/soffice"];
  }
  if (platform === "win32") {
    return [
      "soffice",
      "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
      "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe",
    ];
  }
  return ["soffice", "libreoffice"];
}

export function detectLibreOffice(
  probe: DoctorProbe = defaultDoctorProbe,
  platform: NodeJS.Platform = process.platform,
): DoctorToolReport {
  const found = probeFirst(
    libreOfficeCandidates(platform),
    ["--version"],
    probe,
  );
  return toolReportFromProbe("soffice", found);
}
