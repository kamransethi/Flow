/**
 * Host diagram CLI wrapper: the seam lives in `src/core/graph/diagramCli.ts`
 * so the CLI/MCP surfaces share it; this host module re-exports it and
 * registers the Doctor check.
 */
import {
  type DiagramCliDescriptor,
  type DiagramCliOptions,
  type DiagramCliRunner,
  type DiagramCliRunnerOptions,
  type DiagramProbe,
} from "../core/graph/diagramCli";
import { probeTool } from "../core/graph/toolProbe";
import { detectDiagramCliTools } from "../core/graph/doctorTools";
import { registerDoctorCheck, type DoctorCheckResult } from "./doctorChecks";

export * from "../core/graph/diagramCli";

export async function checkDiagramClis(
  options: DiagramCliOptions = {},
): Promise<DoctorCheckResult> {
  const probe = options.probe ?? probeTool;
  const tools = detectDiagramCliTools(probe);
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
