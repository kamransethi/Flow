/**
 * Shared adapter contract for bundled and side-bundle diagram engines
 * (spec 276 FR-005). CLI engines need no adapter: the CLI seam renders from
 * the registry row descriptor.
 */

export interface DiagramAdapterContext {
  theme: "light" | "dark";
  view?: string | null;
}

export interface DiagramAdapterProblem {
  line: number;
  message: string;
  hint?: string;
}

export interface DiagramAdapterResult {
  svg: string;
  views?: readonly string[];
  view?: string | null;
  problems?: readonly DiagramAdapterProblem[];
  unavailable?: string;
  /** Specific failure detail shown under the headline. */
  reason?: string;
  /** Suggested next step for the failure card. */
  hint?: string;
}

export interface DiagramAdapter {
  /** Registry `engine.adapter` id. */
  id: string;
  engineKind: "bundled" | "side-bundle";
  /** Webview preview render. */
  render(
    source: string,
    context: DiagramAdapterContext,
  ): Promise<DiagramAdapterResult>;
  /** Host-twin static SVG for export and agent validation. */
  renderStatic(
    source: string,
    context: DiagramAdapterContext,
  ): Promise<DiagramAdapterResult>;
  /** Optional interactive mount; returns a dispose function. */
  mount?(
    target: HTMLElement,
    result: DiagramAdapterResult,
    context: DiagramAdapterContext,
  ): (() => void) | void;
  /** Release engine resources. */
  dispose?(): void;
}

const adapters = new Map<string, DiagramAdapter>();

export function registerDiagramAdapter(adapter: DiagramAdapter): void {
  adapters.set(adapter.id, adapter);
}

export function getDiagramAdapter(id: string): DiagramAdapter | undefined {
  return adapters.get(id);
}

export function listDiagramAdapters(): readonly DiagramAdapter[] {
  return [...adapters.values()];
}

/** Test hook: clear the adapter registry. */
export function resetDiagramAdaptersForTest(): void {
  adapters.clear();
}
