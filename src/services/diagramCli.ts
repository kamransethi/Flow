/**
 * Host diagram CLI wrapper: the seam lives in `src/core/graph/diagramCli.ts`
 * so the CLI/MCP surfaces share it; this host module re-exports it and
 * registers the Doctor check.
 */
import {
  DIAGRAM_CLI_DESCRIPTORS,
  type DiagramCliDescriptor,
  type DiagramCliId,
  type DiagramCliOptions,
  type DiagramCliRunner,
  type DiagramCliRunnerOptions,
  type DiagramProbe,
} from "../core/graph/diagramCli";
import { probeTool } from "../core/graph/toolProbe";
import {
  registerDoctorCheck,
  type DoctorCheckResult,
  type DoctorToolReport,
} from "./doctorChecks";

export * from "../core/graph/diagramCli";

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
  return missing.length === 0
    ? {
        status: "pass",
        detail: tools.map((t) => `${t.name} ${t.version ?? "?"}`).join(", "),
        tools,
      }
    : {
        status: "warn",
        detail: `${missing.join(", ")} could not be run`,
        fixHint:
          "Install a missing CLI from the project's download page, then choose Check again in its diagram preview.",
        tools,
      };
}

function probeDescriptor(
  descriptor: DiagramCliDescriptor,
  probe: DiagramProbe,
): { probe: ReturnType<DiagramProbe> } {
  let firstFailure: ReturnType<DiagramProbe> | undefined;
  for (const command of descriptor.commandCandidates) {
    const result = probe(command, [...descriptor.versionArgs]);
    if (result.found) return { probe: result };
    firstFailure ??= result;
  }
  return {
    probe: firstFailure ?? {
      found: false,
      output: `${descriptor.id} not found on PATH`,
    },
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

export type {
  DiagramCliDescriptor,
  DiagramCliOptions,
  DiagramCliRunner,
  DiagramCliRunnerOptions,
  DiagramProbe,
};
