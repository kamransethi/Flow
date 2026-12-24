/** Shared shapes for registry-driven CLI diagrams (fences, file editors, agents). */

export type CliDiagramErrorCode =
  | "not-installed"
  | "version-unsupported"
  | "render-failed"
  | "timeout"
  | "cancelled"
  | "input-too-large"
  | "engine-unavailable";

export interface CliDiagramDiagnostic {
  line: number | null;
  message: string;
}

export interface CliDiagramError {
  code: CliDiagramErrorCode;
  /** Short user-facing headline. */
  message: string;
  /** Specific failure detail (stderr line, probe output, timeout). */
  reason: string;
  /** Multi-line raw output for the error card's preformatted detail. */
  detail?: string;
  diagnostics: CliDiagramDiagnostic[];
  formatId: string;
  cliName: string;
  docsUrl?: string;
}

export interface CliDiagramSuccess {
  ok: true;
  svg: string;
}

export interface CliDiagramFailure {
  ok: false;
  error: CliDiagramError;
}

export type CliDiagramRenderResult = CliDiagramSuccess | CliDiagramFailure;
