/**
 * Agent-facing validation, reading and syntax helpers for registry CLI
 * diagrams (D2, Graphviz DOT). They share the host CLI seam so the feedback
 * loop an agent runs is the same renderer Flow previews.
 */

import * as fs from "fs";
import { renderDiagramWithCli, type DiagramCliOptions } from "./diagramCli";
import { CLI_DIAGRAM_FORMAT_IDS } from "../../shared/diagramRegistry.generated";
import {
  cliDiagramFormatForFilePath,
  diagramFormatById,
  isCliDiagramFormatId,
  resolveDiagramFormat,
  type CliDiagramFormatId,
} from "../../shared/diagramFormats";
import { findFencedBlocks } from "../../shared/markdownCode";
import { resolveInsideWorkspace } from "./writeTools";
import type { DiagramCheck } from "./diagrams";

export async function checkCliDiagram(
  kind: CliDiagramFormatId,
  source: string,
  options: DiagramCliOptions = {},
): Promise<DiagramCheck> {
  const result = await renderDiagramWithCli(
    kind,
    source,
    `validate-${kind}`,
    options,
  );
  if (result.ok) {
    return { kind, valid: true, diagramType: null, issues: [] };
  }
  const { error } = result;
  const issues =
    error.diagnostics.length > 0
      ? error.diagnostics.map((diag) => ({
          line: diag.line,
          rule: "cli-diagram" as const,
          message: diag.message,
        }))
      : [
          {
            line: null,
            rule: "cli-diagram" as const,
            message: `${error.message}: ${error.reason}`,
          },
        ];
  return { kind, valid: false, diagramType: null, issues };
}

const MARKDOWN = /\.(md|markdown)$/i;

/**
 * flow_get_diagram for a CLI format: an `.d2`/`.dot`/`.gv` file, or the nth
 * matching fence in a Markdown doc. Summary returns the source; svg renders
 * it through the CLI (which also reports parse errors).
 */
export async function getCliDiagram(
  root: string,
  input: unknown,
  options: DiagramCliOptions = {},
): Promise<unknown> {
  const body = (input ?? {}) as Record<string, unknown>;
  const rel = String(body.path ?? "").trim();
  const formatArg = typeof body.kind === "string" ? body.kind : "";
  let abs: string;
  try {
    abs = resolveInsideWorkspace(root, rel);
  } catch {
    throw new Error(`${rel} is outside the workspace.`);
  }
  const fromPath = cliDiagramFormatForFilePath(abs);
  const fromArg = resolveDiagramFormat(formatArg);
  const formatId =
    fromArg && isCliDiagramFormatId(fromArg.id)
      ? fromArg.id
      : (fromPath?.id ?? undefined);
  if (!formatId || !diagramFormatById(formatId)?.cli) {
    throw new Error(
      `${rel}: not a registered CLI diagram file or kind. Use one of: ${CLI_DIAGRAM_FORMAT_IDS.join(", ")}.`,
    );
  }
  const format = diagramFormatById(formatId);
  let source: string;
  let index: number | null = null;
  if (MARKDOWN.test(abs)) {
    index = Math.max(1, Math.floor(Number(body.index) || 1));
    const accepted = new Set(
      [format?.fence ?? formatId, ...(format?.aliases ?? [])].map((value) =>
        value.toLowerCase(),
      ),
    );
    const fences = findFencedBlocks(fs.readFileSync(abs, "utf8")).filter(
      (block) => accepted.has(block.lang.toLowerCase()),
    );
    if (index > fences.length) {
      throw new Error(
        `${rel} has ${fences.length} ${formatId} block(s); index ${index} does not exist.`,
      );
    }
    source = fences[index - 1].body;
  } else {
    source = fs.readFileSync(abs, "utf8");
  }
  const formatKind =
    body.format === undefined ? "summary" : String(body.format);
  if (formatKind !== "summary" && formatKind !== "svg") {
    throw new Error(`Unknown format "${formatKind}". Use "summary" or "svg".`);
  }
  if (formatKind === "summary") {
    return {
      path: rel,
      index,
      kind: formatId,
      source: source.length > 20000 ? `${source.slice(0, 20000)}\n…` : source,
    };
  }
  const rendered = await renderDiagramWithCli(
    formatId,
    source,
    `get-${formatId}-${Date.now()}`,
    options,
  );
  if (!rendered.ok) {
    throw new Error(`${rendered.error.message}: ${rendered.error.reason}`);
  }
  if (rendered.outputFormat !== "svg") {
    throw new Error(`${formatId} did not produce SVG output.`);
  }
  return {
    path: rel,
    index,
    kind: formatId,
    svg: rendered.output.toString("utf8"),
  };
}

export const CLI_SYNTAX_HELP: Record<string, string> = {
  d2: [
    "D2 source (no fence). Declare shapes, then connect them with arrows:",
    "  client: Browser",
    "  api: API gateway",
    "  db: Postgres { shape: cylinder }",
    "  client -> api -> db: queries",
    'Containers use braces; style with `style.fill: "#eef"`. Validate with flow_validate_diagram kind="d2".',
  ].join("\n"),
  dot: [
    "Graphviz DOT source (no fence). Use `digraph` or `graph` and `->` / `--` edges:",
    "  digraph G {",
    "    rankdir=LR;",
    '    client [label="Browser"];',
    "    client -> api -> db;",
    "  }",
    'Quote labels with spaces. Validate with flow_validate_diagram kind="dot".',
  ].join("\n"),
};

/** Syntax help for any CLI row; new registry rows get a usable fallback. */
export function cliDiagramSyntaxHelp(formatId: string): string {
  const known = CLI_SYNTAX_HELP[formatId];
  if (known) return known;
  const format = diagramFormatById(formatId);
  const commands = format?.cli?.commandCandidates.join(", ") ?? formatId;
  return [
    `${format?.label ?? formatId} source (no fence).`,
    `Rendered with the registered CLI (${commands}).`,
    `Validate with flow_validate_diagram kind="${formatId}".`,
  ].join("\n");
}
