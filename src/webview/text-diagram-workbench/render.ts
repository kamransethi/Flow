/**
 * Registry-driven rendering for the shared text-diagram workbench (spec 276):
 * bundled/side-bundle engines render through the shared adapter contract;
 * CLI engines render through the host CLI seam; no per-format branches.
 */
import type { CliDiagramError } from "../../shared/cliDiagramTypes";
import { getDiagramAdapter } from "../../shared/diagramAdapter";
import {
  diagramFormatById,
  isCliDiagramFormatId,
} from "../../shared/diagramFormats";
import type { CliDiagramDiagnostic } from "../../shared/cliDiagramTypes";
import { requestCliDiagramRender } from "../shared/cliDiagramClient";
import "../extensions/diagramAdapters";

export interface WorkbenchRenderProblem {
  line: number | null;
  message: string;
  hint?: string;
  severity?: string;
}

export type WorkbenchRenderOutcome =
  | {
      ok: true;
      svg: string;
      views?: readonly string[];
      view?: string | null;
      problems?: readonly WorkbenchRenderProblem[];
    }
  | {
      ok: false;
      message: string;
      /** True when the source is blank: show a neutral placeholder, not an error. */
      empty?: true;
      reason?: string;
      hint?: string;
      detail?: string;
      problems?: readonly WorkbenchRenderProblem[];
      cliError?: CliDiagramError;
    };

function diagnosticProblems(
  diagnostics: readonly CliDiagramDiagnostic[],
): WorkbenchRenderProblem[] {
  return diagnostics.map((diagnostic) => ({
    line: diagnostic.line,
    message: diagnostic.message,
    severity: "error",
  }));
}

export async function renderWorkbenchDiagram(
  formatId: string,
  source: string,
  options: {
    theme: "light" | "dark";
    view?: string | null;
    recheck?: boolean;
  },
): Promise<WorkbenchRenderOutcome> {
  if (!source.trim()) {
    return { ok: false, empty: true, message: "Nothing to preview yet" };
  }
  const format = diagramFormatById(formatId);
  if (!format) {
    return {
      ok: false,
      message: "Unknown diagram format",
      reason: `Flow has no renderer registered for this file (${formatId || "unknown"}).`,
      hint: "Open the file as text or rename it with a supported diagram extension.",
    };
  }
  if (format.engine.adapter) {
    const adapter = getDiagramAdapter(format.engine.adapter);
    if (!adapter) {
      return {
        ok: false,
        message: `${format.label} engine is not available`,
        reason: `No adapter is registered for "${format.engine.adapter}".`,
      };
    }
    const result = await adapter.render(source, {
      theme: options.theme,
      view: options.view ?? null,
    });
    if (result.svg) {
      return {
        ok: true,
        svg: result.svg,
        ...(result.views ? { views: result.views } : {}),
        ...(result.view !== undefined ? { view: result.view } : {}),
        ...(result.problems ? { problems: result.problems } : {}),
      };
    }
    return {
      ok: false,
      message:
        result.unavailable ?? `${format.label} could not render this diagram`,
      ...(result.reason ? { reason: result.reason } : {}),
      ...(result.hint ? { hint: result.hint } : {}),
      ...(result.problems ? { problems: result.problems } : {}),
    };
  }
  if (format.engine.kind === "cli" && isCliDiagramFormatId(format.id)) {
    const result = await requestCliDiagramRender(format.id, source, {
      recheck: options.recheck === true,
    });
    if (result.ok) return { ok: true, svg: result.svg };
    return {
      ok: false,
      message: result.error.message,
      reason: result.error.reason,
      ...(result.error.detail ? { detail: result.error.detail } : {}),
      problems: diagnosticProblems(result.error.diagnostics),
      cliError: result.error,
    };
  }
  return {
    ok: false,
    message: `${format.label} cannot be previewed here`,
    reason: "This format has no text-diagram renderer.",
  };
}
