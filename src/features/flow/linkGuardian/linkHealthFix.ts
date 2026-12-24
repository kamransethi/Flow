/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * linkHealthFix — repairs one broken or ambiguous link (spec 125, WP-A2).
 * Shared by the Link health view's "Fix link" action and the Problems-panel
 * quick fix: the candidates come from the same lookups (indexed documents, a
 * filesystem search by name, the target file's headings) and the rewrite is
 * the pure one-line edit in linkHealthModel.ts.
 */

import * as path from "path";
import { pathStyleFor } from "../../../core/graph/pathStyle";
import { buildNoteIndex, resolveNote } from "../../../shared/noteResolution";
import * as vscode from "vscode";
import { openFileAtLocation } from "../../../core/openFileAtLocation";
import { logError, logInfo } from "../../../core/logger";
import {
  showError,
  showWarningWithActions,
  flashSuccess,
} from "../../notifications";
import { toErrorMessage } from "../../../shared/errorUtils";
import { isLinkIgnored } from "./linkIgnore";
import type { LinkHealthDeps, LinkHealthStore } from "./linkHealthStore";
import {
  applyLinkFixToLine,
  candidateLabel,
  displayTarget,
  headingCandidates,
  headingTargetPath,
  isAnchorIssue,
  issueSourcePath,
  missingTargetBasename,
  pathCandidates,
  type LinkFixCandidate,
  type LinkIssue,
} from "../../../core/graph/linkHealthModel";

const SCOPE = "[LinkHealth]";

/** Where the link could point instead, nearest first. */
export async function fixCandidatesFor(
  issue: LinkIssue,
  deps: LinkHealthDeps,
): Promise<LinkFixCandidate[]> {
  const db = deps.getDb(issue.workspacePath);
  if (isAnchorIssue(issue)) {
    let target = headingTargetPath(issue);
    if (issue.linkType === "wikilink") {
      const base = issue.target.split("#")[0].trim();
      const resolved = base
        ? resolveNote(
            buildNoteIndex(
              (db?.getAllDocuments() ?? []).map((d) => ({
                path: d.path,
                title: (d as { title?: string }).title ?? "",
              })),
            ),
            base,
            issue.file,
          ).path
        : undefined;
      target = resolved
        ? pathStyleFor(issue.workspacePath).resolve(
            issue.workspacePath,
            resolved,
          )
        : null;
    }
    if (!target) return [];
    const rel = pathStyleFor(issue.workspacePath, target)
      .relative(issue.workspacePath, target)
      .split(/[\\/]/)
      .join("/");
    const content =
      db?.getStoredHeadings?.(rel) ??
      db?.getDocumentBody(rel) ??
      deps.readFile(target);
    return headingCandidates(issue, content ?? null);
  }
  if (issue.reason === "ambiguous-wikilink") return pathCandidates(issue, []);
  const known = (db?.getAllDocuments() ?? []).map((d) => d.path);
  const basename = missingTargetBasename(issue);
  if (basename) {
    try {
      known.push(...(await deps.findFilesNamed(issue.workspacePath, basename)));
    } catch (err) {
      logError(
        SCOPE,
        `File search for ${basename} failed: ${toErrorMessage(err)}`,
        { toast: false },
      );
    }
  }
  return pathCandidates(issue, known);
}

/**
 * The edit that repoints the issue's link at `candidate`, using the
 * document's current text (so unsaved changes are respected). Undefined when
 * the link is no longer on its line.
 */
export function buildFixEdit(
  document: vscode.TextDocument,
  issue: LinkIssue,
  candidate: LinkFixCandidate,
): vscode.WorkspaceEdit | undefined {
  const lineIndex = issue.line - 1;
  if (lineIndex < 0 || lineIndex >= document.lineCount) return undefined;
  const line = document.lineAt(lineIndex);
  const updated = applyLinkFixToLine(line.text, issue, candidate);
  if (updated === null) return undefined;
  const edit = new vscode.WorkspaceEdit();
  edit.replace(document.uri, line.range, updated);
  return edit;
}

/** The title of a quick fix / the result message for a candidate. */
export function fixTitle(candidate: LinkFixCandidate): string {
  return candidate.kind === "path"
    ? `Point link to ${candidate.relPath}`
    : `Point link to heading "${candidate.text}"`;
}

/** Opens the issue's source file at the link's line. */
export async function openLinkIssue(issue: LinkIssue): Promise<void> {
  await openFileAtLocation(issue.workspacePath, issue.file, issue.line);
}

async function pickCandidate(
  issue: LinkIssue,
  candidates: LinkFixCandidate[],
): Promise<LinkFixCandidate | undefined> {
  if (candidates.length === 1) return candidates[0];
  const picked = await vscode.window.showQuickPick(
    candidates.map((candidate) => ({
      label: candidateLabel(candidate),
      description:
        candidate.kind === "heading"
          ? candidate.text
          : candidate.current
            ? "used now"
            : undefined,
      candidate,
    })),
    {
      title: `Fix link ${displayTarget(issue)}`,
      placeHolder: `Choose where ${displayTarget(issue)} in ${path.basename(issue.file)} should point`,
    },
  );
  return picked?.candidate;
}

/**
 * "Fix link": finds the candidates, asks when there is more than one, applies
 * the edit, saves the file if it had no other unsaved changes, re-indexes it
 * and refreshes the store. Resolves to true when a fix was applied.
 */
export async function fixLinkIssue(
  issue: LinkIssue,
  deps: LinkHealthDeps,
  store: LinkHealthStore,
  isIgnored: (relPath: string) => boolean = isLinkIgnored,
): Promise<boolean> {
  if (isIgnored(issue.file)) {
    void showWarningWithActions(
      `${path.basename(issue.file)} is on the Link Guardian ignore list (setting linkGuardian.ignore), so its links are not edited.`,
    );
    return false;
  }
  const candidates = await fixCandidatesFor(issue, deps);
  if (candidates.length === 0) {
    const what = isAnchorIssue(issue)
      ? "No headings found in the linked file"
      : `No file matching ${displayTarget(issue)} was found`;
    const choice = await showWarningWithActions(
      `${what}. Edit the link by hand.`,
      "Go to link",
    );
    if (choice === "Go to link") await openLinkIssue(issue);
    return false;
  }

  const candidate = await pickCandidate(issue, candidates);
  if (!candidate) return false;

  const uri = vscode.Uri.file(issueSourcePath(issue));
  try {
    const document = await vscode.workspace.openTextDocument(uri);
    const wasDirty = document.isDirty;
    const edit = buildFixEdit(document, issue, candidate);
    if (!edit) {
      store.refresh();
      const choice = await showWarningWithActions(
        `The link on line ${issue.line} of ${path.basename(issue.file)} has changed. Re-scan and try again.`,
        "Go to link",
      );
      if (choice === "Go to link") await openLinkIssue(issue);
      return false;
    }
    if (!(await vscode.workspace.applyEdit(edit))) {
      throw new Error("the edit was rejected");
    }
    if (!wasDirty) await document.save();
    await deps.reindexFile(issue.workspacePath, uri);
    store.refresh();
    logInfo(
      SCOPE,
      `Fixed ${displayTarget(issue)} in ${issue.file}:${issue.line} → ${candidateLabel(candidate)}`,
    );
    flashSuccess(`Fixed link in ${path.basename(issue.file)}`);
    return true;
  } catch (err) {
    logError(
      SCOPE,
      `Fix link failed for ${issue.file}:${issue.line}: ${toErrorMessage(err)}`,
      { toast: false },
    );
    void showError(err, "Couldn't fix the link");
    return false;
  }
}
