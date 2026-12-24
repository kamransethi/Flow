/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * linkHealthDiagnostics — mirrors the Link health store into the Problems
 * panel (one diagnostic per broken or ambiguous link, source "Flow links")
 * and offers the same repairs as Markdown quick fixes (spec 125, WP-A2).
 */

import * as vscode from "vscode";
import type { LinkHealthDeps, LinkHealthStore } from "./linkHealthStore";
import {
  diagnosticMessage,
  issueSourcePath,
  type LinkIssue,
} from "../../../core/graph/linkHealthModel";
import { buildFixEdit, fixCandidatesFor, fixTitle } from "./linkHealthFix";

export const LINK_DIAGNOSTIC_SOURCE = "Flow links";

/** Quick fixes offered per diagnostic; the Link health view lists them all. */
const MAX_QUICK_FIXES = 5;

/** Column span of the link on its line; the whole line when not found. */
function linkColumns(
  lineText: string | undefined,
  issue: LinkIssue,
): { start: number; end: number } {
  if (lineText === undefined) return { start: 0, end: 0 };
  const needle = issue.linkType === "wikilink" ? "[[" : issue.target;
  let at = lineText.indexOf(needle);
  if (issue.linkType === "wikilink") {
    const lower = lineText.toLowerCase();
    const named = lower.indexOf(`[[${issue.target.toLowerCase()}`);
    if (named !== -1) at = named;
    if (at !== -1) {
      const close = lineText.indexOf("]]", at);
      return { start: at, end: close === -1 ? lineText.length : close + 2 };
    }
  }
  if (at === -1) return { start: 0, end: lineText.length };
  return { start: at, end: at + needle.length };
}

/** Builds the diagnostic for an issue, given the text of its line if known. */
export function toDiagnostic(
  issue: LinkIssue,
  lineText: string | undefined,
): vscode.Diagnostic {
  const line = Math.max(0, issue.line - 1);
  const { start, end } = linkColumns(lineText, issue);
  const diagnostic = new vscode.Diagnostic(
    new vscode.Range(
      new vscode.Position(line, start),
      new vscode.Position(line, end),
    ),
    diagnosticMessage(issue),
    // A legacy slug still resolves, so it is a suggestion, not a break.
    issue.kind === "broken" && issue.reason !== "legacy-slug"
      ? vscode.DiagnosticSeverity.Warning
      : vscode.DiagnosticSeverity.Information,
  );
  diagnostic.source = LINK_DIAGNOSTIC_SOURCE;
  diagnostic.code = issue.reason;
  return diagnostic;
}

/**
 * Replaces the collection's contents with one diagnostic per issue. Line
 * text comes from an open document when there is one, else from disk.
 */
export function syncLinkDiagnostics(
  collection: vscode.DiagnosticCollection,
  issues: readonly LinkIssue[],
  readFile: (absPath: string) => string | null,
): void {
  const byFile = new Map<string, LinkIssue[]>();
  for (const issue of issues) {
    const key = issueSourcePath(issue);
    const list = byFile.get(key);
    if (list) list.push(issue);
    else byFile.set(key, [issue]);
  }
  collection.clear();
  for (const [fsPath, fileIssues] of byFile) {
    const uri = vscode.Uri.file(fsPath);
    const open = vscode.workspace.textDocuments.find(
      (d) => d.uri.fsPath === fsPath,
    );
    const lines = open
      ? undefined
      : (readFile(fsPath)?.split(/\r?\n/) ?? undefined);
    const lineText = (line: number): string | undefined => {
      if (open)
        return line < open.lineCount ? open.lineAt(line).text : undefined;
      return lines?.[line];
    };
    collection.set(
      uri,
      fileIssues.map((i) => toDiagnostic(i, lineText(i.line - 1))),
    );
  }
}

/** Markdown quick fixes for "Flow links" diagnostics. */
export class LinkHealthCodeActionProvider implements vscode.CodeActionProvider {
  constructor(
    private readonly store: LinkHealthStore,
    private readonly deps: LinkHealthDeps,
  ) {}

  async provideCodeActions(
    document: vscode.TextDocument,
    _range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext,
  ): Promise<vscode.CodeAction[]> {
    const actions: vscode.CodeAction[] = [];
    for (const diagnostic of context.diagnostics) {
      if (diagnostic.source !== LINK_DIAGNOSTIC_SOURCE) continue;
      const issue = this.store
        .issuesAt(document.uri.fsPath, diagnostic.range.start.line + 1)
        .find((i) => diagnosticMessage(i) === diagnostic.message);
      if (!issue) continue;
      const candidates = (await fixCandidatesFor(issue, this.deps)).slice(
        0,
        MAX_QUICK_FIXES,
      );
      for (const candidate of candidates) {
        const edit = buildFixEdit(document, issue, candidate);
        if (!edit) continue;
        const action = new vscode.CodeAction(
          fixTitle(candidate),
          vscode.CodeActionKind.QuickFix,
        );
        action.edit = edit;
        action.diagnostics = [diagnostic];
        action.isPreferred = candidates.length === 1;
        actions.push(action);
      }
    }
    return actions;
  }
}
