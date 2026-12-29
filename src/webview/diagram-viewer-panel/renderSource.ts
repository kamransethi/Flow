/**
 * Live source rendering for the diagram viewer's Edit source pane (spec 215):
 * Mermaid renders with the dist mermaid.min.js global; OpenFlowKit and the CLI
 * diagrams (D2, Graphviz DOT) round-trip through the host like their cards do.
 */
import type { CliDiagramError } from "../../shared/cliDiagramTypes";
import type { DiagramViewerKind } from "../../shared/payloads/diagramViewerPayloads";
import { renderMermaidSource } from "../shared/mermaidRender";
import { requestOfkRender } from "../extensions/ofkRenderClient";
import { requestCliDiagramRender } from "../shared/cliDiagramClient";
import { getFlowTheme } from "../shared/flowTheme";

export type SourceRenderOutcome =
  | { ok: true; svg: string }
  | { ok: false; message: string; reason?: string; cliError?: CliDiagramError };

export async function renderDiagramSource(
  kind: DiagramViewerKind,
  source: string,
  recheck = false,
): Promise<SourceRenderOutcome> {
  if (!source.trim()) return { ok: false, message: "Nothing to preview yet" };
  if (kind === "mermaid") return renderMermaidSource(source);
  if (kind === "ofk") {
    const result = await requestOfkRender(source, null, getFlowTheme());
    if (result.svg) return { ok: true, svg: result.svg };
    const first = result.problems[0];
    return {
      ok: false,
      message: "OpenFlowKit could not render this diagram",
      reason: first
        ? `Line ${first.line}: ${first.message}`
        : (result.unavailable ?? undefined),
    };
  }
  if (kind === "d2" || kind === "dot") {
    const result = await requestCliDiagramRender(kind, source, { recheck });
    if (result.ok) return { ok: true, svg: result.svg };
    return {
      ok: false,
      message: result.error.message,
      reason: result.error.reason,
      cliError: result.error,
    };
  }
  return { ok: false, message: "This diagram cannot be edited here" };
}
