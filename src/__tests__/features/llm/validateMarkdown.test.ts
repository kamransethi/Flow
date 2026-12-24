/** @jest-environment node */

/**
 * flow_validate_markdown tool logic (spec 120, FR-019/FR-020).
 *
 * The flow_validate_markdown LM tool logic must return exactly the findings
 * the Problems panel shows for the same text — it wraps lintMarkdown, converting
 * 0-based positions to the 1-based line/column agents and editors display.
 */

import {
  validateMarkdown,
  validateMarkdownWithDiagrams,
} from "../../../features/llm/validateMarkdown";
import type { MermaidParser } from "../../../core/graph/diagrams";
import { lintMarkdown } from "../../../services/markdownSyntax";
import { fixtureIconCatalog } from "../../fixtures/iconIndex";

const MULTI_ISSUE = [
  "Ship on ==Friday==",
  "",
  "> [!DANGER]",
  "> Unknown alert type.",
  "",
  "```ts",
  "const unclosed = true;",
].join("\n");

describe("validateMarkdown", () => {
  it("returns the same findings as lintMarkdown with 1-based positions", () => {
    const findings = lintMarkdown(MULTI_ISSUE);
    expect(findings.length).toBeGreaterThanOrEqual(3);

    const { issues } = validateMarkdown(MULTI_ISSUE);

    expect(issues).toEqual(
      findings.map((f) => ({
        code: f.code,
        line: f.line + 1,
        column: f.startColumn + 1,
        endColumn: f.endColumn + 1,
        message: f.message,
        fix: f.fix,
      })),
    );
  });

  it("reports FM001 for ==highlight== at line 1, column 9", () => {
    const { issues } = validateMarkdown("Ship on ==Friday==\n");
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: "FM001", line: 1, column: 9 });
    expect(issues[0].fix).toContain("<mark>");
  });

  it("returns an explicit no-issues summary for clean Markdown", () => {
    const result = validateMarkdown(
      "# Title\n\nThe release ships on <mark>March 3</mark>.\n",
    );
    expect(result).toEqual({ issues: [], summary: "No issues found." });
  });

  it("returns an explicit no-issues summary for empty content", () => {
    expect(validateMarkdown("")).toEqual({
      issues: [],
      summary: "No issues found.",
    });
  });

  it("summarises the issue count", () => {
    const { issues, summary } = validateMarkdown(MULTI_ISSUE);
    expect(summary).toBe(`${issues.length} issue(s) found.`);
  });

  it("covers the codes the tool description advertises", () => {
    const codes = validateMarkdown(MULTI_ISSUE).issues.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["FM001", "FM004", "FM008"]));
  });

  describe("unknown panel icons (spec 121, FR-030)", () => {
    const PANELS = [
      "::: panels",
      "| :icon[ph:rockt]:<br>Launch | :check:<br>Done |",
      "| --- | --- |",
      ":::",
    ].join("\n");

    it("reports FM010 with 1-based positions when the icon index is available", () => {
      const { issues } = validateMarkdown(PANELS, fixtureIconCatalog());
      expect(issues).toEqual([
        expect.objectContaining({
          code: "FM010",
          line: 2,
          column: 3,
          endColumn: 19,
        }),
      ]);
      expect(issues[0].message).toContain("`ph:rockt`");
    });

    it("skips the rule when the icon index is unavailable", () => {
      expect(validateMarkdown(PANELS, null).issues).toEqual([]);
    });
  });
});

describe("validateMarkdownWithDiagrams (spec 166)", () => {
  const parser: MermaidParser = {
    async parse(source) {
      if (source.includes("BROKEN"))
        throw new Error("Parse error on line 2:\n BROKEN\n---^");
      return { diagramType: "flowchart-v2" };
    },
  };
  const DOC = [
    "---",
    "title: x",
    "---",
    "Ship on ==Friday==",
    "",
    "```mermaid",
    "flowchart TD",
    "  BROKEN",
    "```",
  ].join("\n");

  it("adds a MERMAID issue at the file line, after the syntax findings, sorted by line", async () => {
    const { issues, summary } = await validateMarkdownWithDiagrams(
      DOC,
      null,
      parser,
    );
    const mermaid = issues.find((i) => i.code === "MERMAID");
    expect(mermaid).toEqual({
      code: "MERMAID",
      line: 8,
      column: 1,
      endColumn: "  BROKEN".length + 1,
      message:
        "Mermaid chart does not parse: Parse error on line 2:\n BROKEN\n---^",
      fix: "Fix the chart's syntax, then check it again with flow_validate_diagram.",
    });
    expect(issues.map((i) => i.line)).toEqual(
      [...issues.map((i) => i.line)].sort((a, b) => a - b),
    );
    expect(summary).toBe(`${issues.length} issue(s) found.`);
  });

  it("keeps the plain result when every chart parses", async () => {
    const ok = "```mermaid\nflowchart TD\n A-->B\n```\n";
    expect(await validateMarkdownWithDiagrams(ok, null, parser)).toEqual(
      validateMarkdown(ok, null),
    );
  });

  it("still returns the syntax findings when the Mermaid checker is missing", async () => {
    const missing: MermaidParser = {
      async parse() {
        throw new Error("Mermaid checker not available in this build.");
      },
    };
    const r = await validateMarkdownWithDiagrams(DOC, null, missing);
    expect(r.issues.some((i) => i.code === "MERMAID")).toBe(false);
    expect(r.summary).toMatch(/Mermaid charts were not checked/);
  });
});
