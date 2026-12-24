/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * linkHealthStore — the one in-memory list of broken and ambiguous links that
 * the Link health view, the Problems-panel diagnostics and the quick fixes
 * all read (spec 125, WP-A2), so the three can never disagree. It re-reads
 * the shared link-health report (linkHealth.ts, via GraphDatabase) for every
 * workspace folder on `refresh()` and holds the Explorer folder scope.
 */

import * as vscode from "vscode";
import type { LinkHealth } from "../../../core/graph/linkHealth";
import type { HeadingInfo } from "../../../shared/headingUtils";
import {
  filterIssuesToScope,
  issueSourcePath,
  issuesFromHealth,
  type LinkIssue,
} from "../../../core/graph/linkHealthModel";

/** The slice of GraphDatabase Link health needs. */
export interface LinkHealthDb {
  getLinkHealth(): LinkHealth;
  getAllDocuments(): Array<{ path: string }>;
  getDocumentBody(relPath: string): string | undefined;
  /** Headings stored in the graph (spec 172); undefined when unknown. */
  getStoredHeadings?(relPath: string): HeadingInfo[] | undefined;
  /** Persist the graph snapshot soon (carries the ignore list, spec 155). */
  scheduleSave?(): void;
}

/** Everything Link health needs from the rest of the extension (injected for tests). */
export interface LinkHealthDeps {
  workspacePaths(): string[];
  getDb(workspacePath: string): LinkHealthDb | undefined;
  /** Fires when the link index changes (file indexed, renamed, deleted). */
  onIndexChange(listener: () => void): vscode.Disposable;
  /** Re-indexes one file after a fix so the report updates. */
  reindexFile(workspacePath: string, uri: vscode.Uri): Promise<void>;
  /** Workspace-relative paths of files named `basename` (any folder). */
  findFilesNamed(workspacePath: string, basename: string): Promise<string[]>;
  /** File contents from disk, or null when unreadable. */
  readFile(absPath: string): string | null;
}

/** Path equality, case-insensitive on macOS and Windows. */
export function samePath(a: string, b: string): boolean {
  return process.platform === "win32" || process.platform === "darwin"
    ? a.toLowerCase() === b.toLowerCase()
    : a === b;
}

export class LinkHealthStore implements vscode.Disposable {
  private issues: LinkIssue[] = [];
  private scopePath: string | undefined;
  private hasIndex = false;
  private readonly emitter = new vscode.EventEmitter<void>();
  /** Fires after every refresh or scope change. */
  readonly onDidChange = this.emitter.event;

  constructor(private readonly deps: LinkHealthDeps) {}

  /** Re-reads every workspace folder's link-health report. */
  refresh(): void {
    const next: LinkIssue[] = [];
    let hasIndex = false;
    for (const workspacePath of this.deps.workspacePaths()) {
      const db = this.deps.getDb(workspacePath);
      if (!db) continue;
      hasIndex = true;
      next.push(...issuesFromHealth(workspacePath, db.getLinkHealth()));
    }
    this.issues = next;
    this.hasIndex = hasIndex;
    this.emitter.fire();
  }

  /** True once at least one workspace folder has a link index. */
  get ready(): boolean {
    return this.hasIndex;
  }

  /** Every issue in the workspace (what the Problems panel shows). */
  get allIssues(): readonly LinkIssue[] {
    return this.issues;
  }

  /** The issues inside the current scope (what the tree shows). */
  get visibleIssues(): LinkIssue[] {
    return filterIssuesToScope(this.issues, this.scopePath);
  }

  /** The folder (or file) the tree is limited to, if any. */
  get scope(): string | undefined {
    return this.scopePath;
  }

  setScope(fsPath: string | undefined): void {
    if (this.scopePath === fsPath) return;
    this.scopePath = fsPath;
    this.emitter.fire();
  }

  /** The issues on a 1-based line of a file. */
  issuesAt(fsPath: string, line: number): LinkIssue[] {
    return this.issues.filter(
      (i) => i.line === line && samePath(issueSourcePath(i), fsPath),
    );
  }

  dispose(): void {
    this.emitter.dispose();
  }
}
