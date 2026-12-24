/**
 * OpenFlowKit diagram checks for agents (spec 168 US2): validation, fence
 * issues at file lines, a text summary and the SVG of a view. Built on the
 * engine adapter (`ofkEngine.ts`); shared by the MCP server and the Language
 * Model tools. vscode-free.
 */

import { findFencedBlocks } from "../../shared/markdownCode";
import { OFK_UNAVAILABLE, type OfkEngine, type OfkProblem } from "./ofkEngine";

// Structurally the same as `DiagramProblem`, `DiagramCheck` and `FenceProblem`
// in diagrams.ts, which imports this file (so these are declared here).
export interface OfkIssue {
  /** 1-based, within the diagram; null when it has no line. */
  line: number | null;
  rule: "ofk";
  message: string;
  code: string;
  hint?: string;
  severity: "error" | "warning";
}

export interface OfkFenceProblem extends OfkIssue {
  /** 1-based file line of the error (clamped to the fence's body). */
  line: number;
  /** 1-based file line of the opening fence. */
  fenceLine: number;
}

export interface OfkCheck {
  kind: "ofk";
  valid: boolean;
  /** The family, e.g. "architecture"; null when unknown. */
  diagramType: string | null;
  issues: OfkIssue[];
  /** Page titles; [] for a single unnamed page. */
  views: string[];
}

export interface OfkSummary {
  family: string;
  views: string[];
  view: string | null;
  elements: Array<{ kind: string; label: string }>;
  relations: string[];
}

function toIssue(p: OfkProblem): OfkIssue {
  const issue: OfkIssue = {
    line: p.line,
    rule: "ofk",
    message: p.message,
    code: p.code,
    severity: p.severity,
  };
  if (p.hint) issue.hint = p.hint;
  return issue;
}

/** Validates OFK text; throws when the engine is not in this build. */
export async function checkOfk(
  source: string,
  engine: OfkEngine,
): Promise<OfkCheck> {
  const r = await engine.check(source);
  if (r.unavailable) throw new Error(r.unavailable);
  return {
    kind: "ofk",
    valid: !r.problems.some((p) => p.severity === "error"),
    diagramType: r.family || null,
    views: r.views,
    issues: r.problems.map(toIssue),
  };
}

/** Every `ofk` fence in `content` with an error, at file lines. */
export async function ofkFenceIssues(
  content: string,
  engine: OfkEngine,
): Promise<OfkFenceProblem[]> {
  const out: OfkFenceProblem[] = [];
  if (!/ofk/i.test(content)) return out; // cheap skip before parsing fences
  for (const block of findFencedBlocks(content)) {
    if (block.lang !== "ofk") continue;
    const r = await engine.check(block.body);
    if (r.unavailable) throw new Error(r.unavailable);
    const bodyLines = Math.max(1, block.body.split("\n").length);
    for (const p of r.problems) {
      if (p.severity !== "error") continue;
      const line = Math.min(Math.max(p.line, 1), bodyLines);
      out.push({
        ...toIssue(p),
        line: block.bodyStartLine + line,
        fenceLine: block.openLine + 1,
      });
    }
  }
  return out;
}

// The engine's compiled document, as far as the summary reads it.
interface SceneNode {
  id: string;
  kind: string;
  content?: { label?: string };
  metadata?: { dsl?: { family?: unknown } };
}
interface SceneConnector {
  source: { nodeId: string | null };
  target: { nodeId: string | null };
  labels?: Array<{ text?: string }>;
}
interface ScenePage {
  id: string;
  nodes: SceneNode[];
  connectors: SceneConnector[];
}

/** Elements and relations of one view; throws when nothing is drawable. */
export async function summarizeOfk(
  source: string,
  engine: OfkEngine,
  view?: string | null,
): Promise<OfkSummary> {
  const [scene, checked] = await Promise.all([
    engine.scene(source, view),
    engine.check(source),
  ]);
  if (checked.unavailable) throw new Error(checked.unavailable);
  if (!scene) throw new Error("The diagram has nothing to draw.");
  const page = scene.document.pages.find(
    (p) => p.id === scene.pageId,
  ) as unknown as ScenePage;
  const nodes = page.nodes.filter((n) => !n.metadata?.dsl?.family);
  const label = new Map(
    page.nodes.map((n) => [n.id, n.content?.label || n.id] as const),
  );
  const name = (id: string | null) => (id ? (label.get(id) ?? id) : "?");
  return {
    family: checked.family,
    views: checked.views,
    view: scene.view,
    elements: nodes.map((n) => ({
      kind: n.kind,
      label: n.content?.label ?? "",
    })),
    relations: page.connectors.map((c) => {
      const text = c.labels
        ?.map((l) => l.text)
        .filter(Boolean)
        .join(" ");
      return `${name(c.source.nodeId)} → ${name(c.target.nodeId)}${text ? ` (${text})` : ""}`;
    }),
  };
}

/** The SVG of one view; throws when nothing is drawable. */
export async function ofkSvg(
  source: string,
  engine: OfkEngine,
  view?: string | null,
): Promise<{ svg: string; view: string | null; views: string[] }> {
  const r = await engine.render(source, { view });
  if (r.unavailable) throw new Error(r.unavailable ?? OFK_UNAVAILABLE);
  if (!r.svg) throw new Error("The diagram has nothing to draw.");
  return { svg: r.svg, view: r.view, views: r.views };
}

/** flow_get_diagram_syntax: the OFK grammar, or one family's section. */
export async function getDiagramSyntax(
  input: unknown,
  engine: OfkEngine,
): Promise<{ kind: "ofk"; family: string | null; text: string }> {
  const body = (input ?? {}) as Record<string, unknown>;
  if (body.kind !== "ofk") {
    throw new Error('Unknown kind. Only kind "ofk" has a syntax reference.');
  }
  const family =
    typeof body.family === "string" && body.family.trim()
      ? body.family.trim().toLowerCase()
      : null;
  const text = await engine.syntax(family ?? undefined);
  if (text === null && family === null) throw new Error(OFK_UNAVAILABLE);
  if (text === null) {
    throw new Error(`No OFK family "${family}" (or ${OFK_UNAVAILABLE}).`);
  }
  return { kind: "ofk", family, text };
}
