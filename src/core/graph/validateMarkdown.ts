/**
 * `flow_validate_markdown` logic (spec 120, FR-019/FR-020; shared with the
 * CLI/MCP in spec 247). Wraps the shared lint engine so agents get the same
 * findings as the Problems panel; no workspace access, read-only.
 */

import { lintMarkdown } from "../../shared/markdownLinter";
import type { IconCatalog } from "../../shared/iconCatalog";
import type { LintRuleCode } from "../../shared/syntaxRegistry";
import { mermaidFenceIssues, type MermaidParser } from "./diagrams";
import type { OfkEngine } from "./ofkEngine";
import { ofkFenceIssues } from "./ofkDiagrams";

export interface ValidateMarkdownIssue {
  code: LintRuleCode | "MERMAID" | "OFK";
  line: number;
  column: number;
  endColumn: number;
  message: string;
  fix: string;
}

export interface ValidateMarkdownResult {
  issues: ValidateMarkdownIssue[];
  summary: string;
}

/** Lints `content` and returns 1-based, line-numbered issues with fixes. */
export function validateMarkdown(
  content: string,
  iconCatalog: IconCatalog | null = null,
): ValidateMarkdownResult {
  const issues = lintMarkdown(content, { iconCatalog }).map((f) => ({
    code: f.code,
    line: f.line + 1,
    column: f.startColumn + 1,
    endColumn: f.endColumn + 1,
    message: f.message,
    fix: f.fix,
  }));
  return { issues, summary: summarize(issues.length) };
}

function summarize(count: number): string {
  return count === 0 ? "No issues found." : `${count} issue(s) found.`;
}

/** `validateMarkdown` plus MERMAID/OFK issues for failing fences. */
export async function validateMarkdownWithDiagrams(
  content: string,
  iconCatalog: IconCatalog | null,
  parser: MermaidParser,
  ofk: OfkEngine | null = null,
): Promise<ValidateMarkdownResult> {
  const base = validateMarkdown(content, iconCatalog);
  const notes: string[] = [];
  const reason = (err: unknown) =>
    err instanceof Error ? err.message : String(err);
  let charts: Awaited<ReturnType<typeof mermaidFenceIssues>> = [];
  try {
    charts = await mermaidFenceIssues(content, parser);
  } catch (err) {
    notes.push(`Mermaid charts were not checked: ${reason(err)}`);
  }
  let blocks: Awaited<ReturnType<typeof ofkFenceIssues>> = [];
  if (ofk) {
    try {
      blocks = await ofkFenceIssues(content, ofk);
    } catch (err) {
      notes.push(`OFK blocks were not checked: ${reason(err)}`);
    }
  }
  const note = notes.length ? ` ${notes.join(" ")}` : "";
  if (charts.length === 0 && blocks.length === 0) {
    return notes.length ? { ...base, summary: `${base.summary}${note}` } : base;
  }
  const lines = content.split("\n");
  const endColumn = (line: number) =>
    (lines[line - 1] ?? "").replace(/\r$/, "").length + 1;
  const issues = [
    ...base.issues,
    ...charts.map((c) => ({
      code: "MERMAID" as const,
      line: c.line,
      column: 1,
      endColumn: endColumn(c.line),
      message: `Mermaid chart does not parse: ${c.message}`,
      fix: "Fix the chart's syntax, then check it again with flow_validate_diagram.",
    })),
    ...blocks.map((b) => ({
      code: "OFK" as const,
      line: b.line,
      column: 1,
      endColumn: endColumn(b.line),
      message: `OFK diagram: ${b.message}`,
      fix:
        b.hint ??
        "Fix the line, then check the block again with flow_validate_diagram (kind ofk).",
    })),
  ].sort((a, b) => a.line - b.line || a.column - b.column);
  return { issues, summary: `${summarize(issues.length)}${note}` };
}
