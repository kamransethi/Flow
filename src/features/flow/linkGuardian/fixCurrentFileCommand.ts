/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * fixCurrentFileCommand — registers `flow.fixCurrentFileLinks`
 * ("Flow: Repair broken references in current file"), the vscode-facing
 * wrapper around the pure plan-builder in `fixCurrentFile.ts`. Every run logs
 * its findings to the shared "Flow" output channel (see
 * `statusBar.ts`'s `getFlowOutputChannel`), mirroring the mdlinks/fix-refs
 * extension this feature family is modeled on.
 */

import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import type { GraphDatabase } from "../../../core/graph/database";
import { getDbWhenReady, GUARD_GRAPH_WAIT_MS } from "../flowState";
import { getActiveDocumentUri } from "../../../core/activeWebview";
import { getFlowOutputChannel } from "../statusBar";
import { buildCurrentFileFixPlan } from "./fixCurrentFile";
import { PRODUCT } from "../../../shared/productIdentity";
import { isLinkIgnored } from "./linkIgnore";
import { showWarningWithActions } from "../../notifications";

const MARKDOWN_EXTENSIONS = new Set([".md", ".markdown"]);

function relFromWorkspace(absPath: string, workspacePath: string): string {
  return path.relative(workspacePath, absPath).split(path.sep).join("/");
}

function reasonLabel(reason: "no-candidate" | "ambiguous"): string {
  return reason === "ambiguous"
    ? "multiple files share that name"
    : "no file with that name found";
}

export function registerFixCurrentFileCommand(
  context: vscode.ExtensionContext,
  getDb: (workspacePath: string) => GraphDatabase | undefined,
  /** Re-indexes the file and notifies the knowledge graph after a fix is applied. */
  reindexFile: (workspacePath: string, uri: vscode.Uri) => Promise<void>,
): void {
  const cmd = vscode.commands.registerCommand(
    "flow.fixCurrentFileLinks",
    async (resourceUri?: vscode.Uri) => {
      await fixCurrentFile(resourceUri, getDb, reindexFile);
    },
  );
  context.subscriptions.push(cmd);
}

async function fixCurrentFile(
  resourceUri: vscode.Uri | undefined,
  getDb: (workspacePath: string) => GraphDatabase | undefined,
  reindexFile: (workspacePath: string, uri: vscode.Uri) => Promise<void>,
): Promise<void> {
  const uri =
    resourceUri ??
    getActiveDocumentUri() ??
    vscode.window.activeTextEditor?.document.uri;
  if (
    !uri ||
    !MARKDOWN_EXTENSIONS.has(path.extname(uri.fsPath).toLowerCase())
  ) {
    vscode.window.showWarningMessage(
      `${PRODUCT.shortName}: open a Markdown file first.`,
    );
    return;
  }

  const workspaceFolder = vscode.workspace.getWorkspaceFolder(uri);
  if (!workspaceFolder) return;
  const workspacePath = workspaceFolder.uri.fsPath;
  const db = await getDbWhenReady(workspacePath, getDb, GUARD_GRAPH_WAIT_MS);
  if (!db) {
    vscode.window.showWarningMessage(
      `${PRODUCT.shortName}: the knowledge graph isn't available for this workspace yet.`,
    );
    return;
  }

  const relPath = relFromWorkspace(uri.fsPath, workspacePath);
  const doc = await vscode.workspace.openTextDocument(uri);
  const content = doc.getText();

  const plan = buildCurrentFileFixPlan({
    content,
    sourceFsPath: uri.fsPath,
    sourceRelPath: relPath,
    workspacePath,
    thisFileLinks: db.getAllMarkdownLinks(),
    documents: db.getAllDocuments(),
    fileExists: (p) => fs.existsSync(p),
    isIgnored: isLinkIgnored,
  });

  const basename = path.basename(uri.fsPath);
  if (plan.ignored) {
    void showWarningWithActions(
      `${PRODUCT.shortName}: ${basename} is on the Link Guardian ignore list (setting linkGuardian.ignore), so its links are not repaired.`,
    );
    return;
  }
  if (plan.fixes.length === 0 && plan.skipped.length === 0) {
    vscode.window.setStatusBarMessage(
      `$(check) No broken references in ${basename}`,
      3000,
    );
    return;
  }

  const output = getFlowOutputChannel();
  output.appendLine(`── Repair current file: ${relPath} ──`);
  for (const fix of plan.fixes) {
    const suffix = fix.occurrences > 1 ? ` (×${fix.occurrences})` : "";
    output.appendLine(`  ${fix.rawTarget} → ${fix.newHref}${suffix}`);
  }
  for (const skip of plan.skipped) {
    output.appendLine(
      `  ${skip.rawTarget}: left broken — ${reasonLabel(skip.reason)}`,
    );
  }

  const showOutput = () => output.show(true);

  if (plan.fixes.length === 0) {
    output.appendLine(
      `${PRODUCT.shortName}: nothing auto-fixable. ${plan.skipped.length} reference(s) need attention.`,
    );
    const choice = await vscode.window.showWarningMessage(
      `${PRODUCT.shortName}: ${plan.skipped.length} broken reference${plan.skipped.length === 1 ? "" : "s"} in ${basename} need${plan.skipped.length === 1 ? "s" : ""} attention.`,
      "Show Output",
    );
    if (choice === "Show Output") showOutput();
    return;
  }

  const edit = new vscode.WorkspaceEdit();
  edit.replace(
    uri,
    new vscode.Range(doc.positionAt(0), doc.positionAt(content.length)),
    plan.newContent,
  );
  await vscode.workspace.applyEdit(edit);
  await reindexFile(workspacePath, uri);

  const summary = `${PRODUCT.shortName}: Fixed ${plan.fixes.length} link(s) in ${basename}.${
    plan.skipped.length > 0
      ? ` ${plan.skipped.length} still need attention.`
      : ""
  }`;
  output.appendLine(summary);

  const choice = await (plan.skipped.length > 0
    ? vscode.window.showWarningMessage(summary, "Show Output")
    : vscode.window.showInformationMessage(summary, "Show Output"));
  if (choice === "Show Output") showOutput();
}
