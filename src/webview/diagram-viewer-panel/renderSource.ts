/**
 * Live source rendering for the diagram viewer's Edit source pane (spec 215):
 * Mermaid renders with the dist mermaid.min.js global; OpenFlowKit and the CLI
 * diagrams (D2, Graphviz DOT) round-trip through the host like their cards do.
 */
import type { CliDiagramError } from "../../shared/cliDiagramTypes";
import type { DiagramViewerKind } from "../../shared/payloads/diagramViewerPayloads";
import { buildMermaidConfig } from "../extensions/mermaidTheme";
import { requestOfkRender } from "../extensions/ofkRenderClient";
import { requestCliDiagramRender } from "../shared/cliDiagramClient";
import { getFlowTheme } from "../shared/flowTheme";

interface ViewerMermaid {
  initialize(config: unknown): void;
  parse(text: string): Promise<unknown>;
  render(id: string, text: string): Promise<{ svg: string }>;
}

declare global {
  interface Window {
    mermaid?: ViewerMermaid;
  }
}

export type SourceRenderOutcome =
  | { ok: true; svg: string }
  | { ok: false; message: string; reason?: string; cliError?: CliDiagramError };

let mermaidCounter = 0;

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message.trim() || "Invalid diagram";
  if (typeof error === "string") return error.trim() || "Invalid diagram";
  return "Invalid diagram";
}

async function renderMermaid(source: string): Promise<SourceRenderOutcome> {
  const mermaid = window.mermaid;
  if (!mermaid) return { ok: false, message: "Mermaid is not available" };
  try {
    await mermaid.parse(source);
  } catch (error) {
    return {
      ok: false,
      message: "Mermaid could not render this diagram",
      reason: errorText(error),
    };
  }
  try {
    mermaid.initialize(buildMermaidConfig(false, document.body));
    const id = `viewer-mermaid-${Date.now()}-${++mermaidCounter}`;
    const { svg } = await mermaid.render(id, source);
    return { ok: true, svg };
  } catch (error) {
    return {
      ok: false,
      message: "Mermaid could not render this diagram",
      reason: errorText(error),
    };
  }
}

export async function renderDiagramSource(
  kind: DiagramViewerKind,
  source: string,
  recheck = false,
): Promise<SourceRenderOutcome> {
  if (!source.trim()) return { ok: false, message: "Nothing to preview yet" };
  if (kind === "mermaid") return renderMermaid(source);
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
