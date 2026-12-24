import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import type { FeatureActivator } from "../../core/featureActivator";
import * as FlowGraph from "../flow/index";
import { foamIntegration } from "../flow/foamIntegration";
import { registerLinkHealth } from "../flow/linkGuardian/linkHealthView";
import { registerLinkHealthDocumentFeed } from "../flow/linkGuardian/linkHealthDocumentFeed";
import {
  onDidChangeLinkIgnore,
  type LinkIgnoreChange,
} from "../flow/linkGuardian/linkIgnore";
import type {
  LinkHealthDeps,
  LinkHealthStore,
} from "../flow/linkGuardian/linkHealthStore";
import { showWarningWithActions } from "../notifications";

const MAX_NAME_MATCHES = 50;

/** Glob-escapes a file name so `[`, `{`, `*` and `?` match literally. */
function escapeGlob(name: string): string {
  return name.replace(/[[\]{}*?]/g, (c) => `[${c}]`);
}

const deps: LinkHealthDeps = {
  workspacePaths: () =>
    (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath),
  getDb: (workspacePath) => FlowGraph.getWikilinkDatabase(workspacePath),
  onIndexChange: (listener) => foamIntegration.onDidChange(listener),
  reindexFile: (workspacePath, uri) =>
    FlowGraph.flowIndexService.handleFileChanged(workspacePath, uri),
  findFilesNamed: async (workspacePath, basename) => {
    const found = await vscode.workspace.findFiles(
      new vscode.RelativePattern(workspacePath, `**/${escapeGlob(basename)}`),
      "**/node_modules/**",
      MAX_NAME_MATCHES,
    );
    return found.map((uri) =>
      path.relative(workspacePath, uri.fsPath).split(path.sep).join("/"),
    );
  },
  readFile: (absPath) => {
    try {
      return fs.readFileSync(absPath, "utf8");
    } catch {
      return null;
    }
  },
};

/**
 * The ignore list changed (spec 155): re-scan, persist the new list into each
 * workspace's graph snapshot (the MCP server reads it there), and say once
 * which lines could not be used (FR-014).
 */
export function handleLinkIgnoreChange(
  change: LinkIgnoreChange,
  store: Pick<LinkHealthStore, "refresh">,
  linkDeps: LinkHealthDeps,
): void {
  store.refresh();
  for (const workspacePath of linkDeps.workspacePaths()) {
    linkDeps.getDb(workspacePath)?.scheduleSave?.();
  }
  if (change.skipped.length === 0) return;
  const lines = change.skipped
    .map((s) => `line ${s.line} "${s.text}" (${s.reason})`)
    .join("; ");
  void showWarningWithActions(
    `Link Guardian ignore list: skipped ${change.skipped.length} line(s) that are not valid patterns: ${lines}.`,
  );
}

/**
 * Link health (spec 125, WP-A2): the sidebar view of broken and ambiguous
 * links, their Problems-panel diagnostics and quick fixes, and the
 * `linkHealth.*`, `audit.start` and `fixBrokenLinks` commands, and each
 * open Flow editor's own link problems (Properties → Issues).
 */
export const linkHealthActivator: FeatureActivator = {
  id: "link-health",
  activate: ({ extensionContext: context }) => {
    const { store } = registerLinkHealth(context, deps);
    context.subscriptions.push(
      registerLinkHealthDocumentFeed(store),
      onDidChangeLinkIgnore((change) =>
        handleLinkIgnoreChange(change, store, deps),
      ),
    );
  },
};
