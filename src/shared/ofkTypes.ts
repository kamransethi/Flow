/** OpenFlowKit render and conversion results shared by host and webview (spec 168). */

export interface OfkProblem {
  /** 1-based, within the diagram source. */
  line: number;
  col: number;
  severity: "error" | "warning";
  /** Engine code, e.g. "W101", "E001", "E003". */
  code: string;
  message: string;
  hint?: string;
}

export interface OfkRenderResult {
  /** null when nothing is drawable or the engine is missing. */
  svg: string | null;
  /** "architecture" | "flowchart" | …; "" when unknown. */
  family: string;
  /** Page titles, in order; [] when the diagram has a single unnamed page. */
  views: string[];
  /** The view drawn (falls back to views[0]). */
  view: string | null;
  problems: OfkProblem[];
  unavailable?: string;
}

export interface OfkConversion {
  ok: boolean;
  dsl?: string;
  losses: { line: number; message: string }[];
  message?: string;
}
