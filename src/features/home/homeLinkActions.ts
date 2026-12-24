/**
 * homeLinkActions.ts: the host-side link actions behind Flow Home buttons
 * (spec 160): "Fix all" for single-candidate links, "Link" for a related
 * note, and the scope picker. The VS Code calls sit behind small ports so the
 * rules (which links are fixed, what is reported) are unit-tested.
 */

import * as path from "path";
import * as vscode from "vscode";
import { logError, logInfo } from "../../core/logger";
import { toErrorMessage } from "../../shared/errorUtils";
import {
  buildFixEdit,
  fixCandidatesFor,
} from "../flow/linkGuardian/linkHealthFix";
import { isLinkIgnored } from "../flow/linkGuardian/linkIgnore";
import {
  issueSourcePath,
  type LinkFixCandidate,
  type LinkIssue,
} from "../../core/graph/linkHealthModel";
import type {
  LinkHealthDeps,
  LinkHealthStore,
} from "../flow/linkGuardian/linkHealthStore";

const SCOPE = "[Flow home]";

export interface FixAllResult {
  fixed: number;
  /** More than one candidate: the user has to choose. */
  needChoice: number;
  /** No candidate, an ignored file, or the link moved. */
  unfixable: number;
}

export interface FixAllPorts {
  candidates(issue: LinkIssue): Promise<LinkFixCandidate[]>;
  isIgnored(file: string): boolean;
  /** Applies the edit and saves; false when the link is no longer on its line. */
  apply(issue: LinkIssue, candidate: LinkFixCandidate): Promise<boolean>;
}

/** Fixes every issue that has exactly one candidate; counts the rest. */
export async function fixAllSingleCandidate(
  issues: readonly LinkIssue[],
  ports: FixAllPorts,
): Promise<FixAllResult> {
  const result: FixAllResult = { fixed: 0, needChoice: 0, unfixable: 0 };
  for (const issue of issues) {
    if (ports.isIgnored(issue.file)) {
      result.unfixable++;
      continue;
    }
    const candidates = await ports.candidates(issue);
    if (candidates.length > 1) result.needChoice++;
    else if (candidates.length === 0) result.unfixable++;
    else if (await ports.apply(issue, candidates[0])) result.fixed++;
    else result.unfixable++;
  }
  return result;
}

const links = (n: number) => `${n} link${n === 1 ? "" : "s"}`;

/** One line for the toast after "Fix all". */
export function describeFixAll(r: FixAllResult): string {
  const rest = r.needChoice + r.unfixable;
  const fixed = `Fixed ${links(r.fixed)}`;
  if (rest === 0) return fixed;
  const parts = [
    r.needChoice ? `${r.needChoice} need a choice` : "",
    r.unfixable ? `${r.unfixable} could not be fixed` : "",
  ].filter(Boolean);
  return `${fixed}. ${parts.join(", ")}.`;
}

/** The real ports: VS Code documents, Link Health candidates, re-index. */
export function createFixAllPorts(
  deps: LinkHealthDeps,
  store: Pick<LinkHealthStore, "refresh">,
): FixAllPorts {
  return {
    candidates: (issue) => fixCandidatesFor(issue, deps),
    isIgnored: isLinkIgnored,
    async apply(issue, candidate) {
      const uri = vscode.Uri.file(issueSourcePath(issue));
      try {
        const document = await vscode.workspace.openTextDocument(uri);
        const wasDirty = document.isDirty;
        const edit = buildFixEdit(document, issue, candidate);
        if (!edit || !(await vscode.workspace.applyEdit(edit))) return false;
        if (!wasDirty) await document.save();
        await deps.reindexFile(issue.workspacePath, uri);
        store.refresh();
        logInfo(SCOPE, `Fixed ${issue.target} in ${issue.file}:${issue.line}`);
        return true;
      } catch (err) {
        logError(
          SCOPE,
          `Fix all failed for ${issue.file}:${issue.line}: ${toErrorMessage(err)}`,
          { toast: false },
        );
        return false;
      }
    },
  };
}

/** `text` with a `[[link]]` line added at the end. */
export function appendLinkText(text: string, linkPath: string): string {
  const gap = text.length === 0 ? "" : text.endsWith("\n") ? "\n" : "\n\n";
  return `${text}${gap}[[${linkPath}]]\n`;
}

/** Adds `[[linkPath]]` at the end of the note, unsaved so the user can undo. */
export async function appendLinkToNote(
  uri: vscode.Uri,
  linkPath: string,
): Promise<boolean> {
  const document = await vscode.workspace.openTextDocument(uri);
  const text = document.getText();
  const edit = new vscode.WorkspaceEdit();
  edit.insert(
    uri,
    document.positionAt(text.length),
    appendLinkText(text, linkPath).slice(text.length),
  );
  return vscode.workspace.applyEdit(edit);
}

interface ScopeItem extends vscode.QuickPickItem {
  scope: string | undefined;
}

/** Workspace folders and their top-level folders; "Whole workspace" clears the scope. */
export async function pickLinkScope(
  store: Pick<LinkHealthStore, "setScope" | "refresh">,
): Promise<void> {
  const items: ScopeItem[] = [{ label: "Whole workspace", scope: undefined }];
  for (const folder of vscode.workspace.workspaceFolders ?? []) {
    items.push({
      label: folder.name,
      description: "workspace",
      scope: folder.uri.fsPath,
    });
    try {
      const entries = await vscode.workspace.fs.readDirectory(folder.uri);
      for (const [name, type] of entries) {
        if (type !== vscode.FileType.Directory || name.startsWith("."))
          continue;
        if (name === "node_modules") continue;
        items.push({
          label: `${folder.name}/${name}`,
          scope: path.join(folder.uri.fsPath, name),
        });
      }
    } catch (err) {
      logError(SCOPE, `Could not list ${folder.name}: ${toErrorMessage(err)}`, {
        toast: false,
      });
    }
  }
  const picked = await vscode.window.showQuickPick(items, {
    title: "Show links in",
    placeHolder: "Choose a folder to check",
  });
  if (!picked) return;
  store.setScope(picked.scope);
  store.refresh();
}
