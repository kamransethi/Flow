/**
 * Tests for linkHealthDiagnostics.toDiagnostic — the severity a Link Guardian
 * issue gets in the Problems panel (spec 125; legacy slugs from spec 149).
 */
import * as vscode from "vscode";
import { toDiagnostic } from "../../../../features/flow/linkGuardian/linkHealthDiagnostics";
import type { LinkIssue } from "../../../../core/graph/linkHealthModel";

function issue(overrides: Partial<LinkIssue>): LinkIssue {
  return {
    workspacePath: "/ws",
    file: "a.md",
    line: 2,
    target: "other.md#setting",
    text: "see [s](other.md#setting)",
    linkType: "markdown",
    kind: "broken",
    reason: "missing-heading",
    candidates: [],
    ...overrides,
  };
}

describe("toDiagnostic severity", () => {
  it("reports a missing heading as a Warning", () => {
    const d = toDiagnostic(issue({}), "see [s](other.md#setting)");
    expect(d.severity).toBe(vscode.DiagnosticSeverity.Warning);
    expect(d.code).toBe("missing-heading");
    expect(d.source).toBe("Flow links");
  });

  it("reports a legacy slug as Information, since the link still resolves", () => {
    const d = toDiagnostic(
      issue({ reason: "legacy-slug", suggestedSlug: "setting" }),
      "see [s](other.md#setting)",
    );
    expect(d.severity).toBe(vscode.DiagnosticSeverity.Information);
    expect(d.code).toBe("legacy-slug");
  });
});
