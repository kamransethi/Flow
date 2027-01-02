/**
 * Live source rendering for the diagram viewer's Edit source pane (spec 215):
 * bundled/side-bundle engines render through the shared adapter contract;
 * CLI diagrams round-trip through the host like their cards do.
 */
import type { CliDiagramError } from "../../shared/cliDiagramTypes";
import { getDiagramAdapter } from "../../shared/diagramAdapter";
import {
  diagramFormatById,
  isCliDiagramFormatId,
} from "../../shared/diagramFormats";
import type { DiagramFormatId } from "../../shared/diagramRegistry.generated";
import { requestCliDiagramRender } from "../shared/cliDiagramClient";
import { getFlowTheme } from "../shared/flowTheme";
import "../extensions/diagramAdapters";

export type SourceRenderOutcome =
  | { ok: true; svg: string }
  | { ok: false; message: string; reason?: string; cliError?: CliDiagramError };

export async function renderDiagramSource(
  kind: DiagramFormatId,
  source: string,
  recheck = false,
): Promise<SourceRenderOutcome> {
  if (!source.trim()) return { ok: false, message: "Nothing to preview yet" };
  const format = diagramFormatById(kind);
  if (!format)
    return { ok: false, message: "This diagram cannot be edited here" };
  if (format.engine.adapter) {
    const adapter = getDiagramAdapter(format.engine.adapter);
    if (adapter) {
      const result = await adapter.render(source, {
        theme: getFlowTheme(),
        view: null,
      });
      if (result.svg) return { ok: true, svg: result.svg };
      return {
        ok: false,
        message: result.unavailable ?? "This diagram could not be rendered",
        reason: result.problems?.[0]
          ? `Line ${result.problems[0].line}: ${result.problems[0].message}`
          : undefined,
      };
    }
  }
  if (format.engine.kind === "cli" && isCliDiagramFormatId(kind)) {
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
