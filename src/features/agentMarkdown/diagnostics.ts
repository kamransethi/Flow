/**
 * diagnostics.ts — publishes `lintMarkdown` findings for every workspace
 * `.md` file to the Problems panel under the source `flow-markdown`
 * (spec 120, User Story 2).
 *
 * Triggers:
 * - `onDidOpenTextDocument` / `onDidChangeTextDocument` (debounced per
 *   document). The Flow custom editor is a `CustomTextEditorProvider`,
 *   so its backing `TextDocument` fires these too.
 * - A `**\/*.md` FileSystemWatcher for files written outside any editor
 *   (agents writing straight to disk): create/change re-lint, delete clears.
 * - One background workspace scan after activation (and again whenever the
 *   setting is re-enabled), capped at {@link MAX_SCAN_FILES}.
 *
 * When `agentMarkdown.validation.enabled` is false, every diagnostic is
 * cleared and no further linting runs until it is turned back on.
 */

import * as vscode from "vscode";
import {
  lintMarkdown,
  type IconCatalog,
  type MarkdownFinding,
} from "../../services/markdownSyntax";
import {
  getExtensionConfig,
  onConfigChange,
} from "../../config/extensionConfig";
import { logWarn } from "../../core/logger";
import { toErrorMessage } from "../../shared/errorUtils";

export const DIAGNOSTIC_SOURCE = "flow-markdown";
/** Files larger than this are skipped (no diagnostics, no error). */
export const MAX_LINT_BYTES = 1024 * 1024;
/** Upper bound on files linted by the initial background scan. */
export const MAX_SCAN_FILES = 2000;
export const LINT_DEBOUNCE_MS = 300;

const LOG_SCOPE = "[Flow][AgentMarkdown]";
/** Folders never linted, regardless of `files.exclude`. */
const ALWAYS_EXCLUDED_SEGMENTS = new Set([
  "node_modules",
  ".git",
  "dist",
  "out",
]);

/** True for an on-disk (`file:` scheme) Markdown file. */
export function isMarkdownFileUri(uri: vscode.Uri): boolean {
  return uri.scheme === "file" && /\.md$/i.test(uri.path);
}

/** True when any path segment is a folder that is never linted. */
export function isInAlwaysExcludedFolder(uriPath: string): boolean {
  return uriPath
    .split("/")
    .some((segment) => ALWAYS_EXCLUDED_SEGMENTS.has(segment));
}

/**
 * Build the `findFiles` exclude glob. Passing an explicit exclude replaces
 * VS Code's default `files.exclude` handling, so its enabled entries are
 * merged in here. Entries that themselves contain braces are skipped —
 * nested brace groups aren't reliably supported by the glob matcher.
 */
export function buildScanExcludeGlob(
  filesExclude: Record<string, unknown> | undefined,
): string {
  const patterns = [...ALWAYS_EXCLUDED_SEGMENTS].map((s) => `**/${s}/**`);
  for (const [pattern, enabled] of Object.entries(filesExclude ?? {})) {
    if (enabled === true && !/[{}]/.test(pattern)) patterns.push(pattern);
  }
  return `{${patterns.join(",")}}`;
}

/** Map one lint finding to a Warning diagnostic (0-based line/columns). */
export function findingToDiagnostic(
  finding: MarkdownFinding,
): vscode.Diagnostic {
  const range = new vscode.Range(
    new vscode.Position(finding.line, finding.startColumn),
    new vscode.Position(finding.line, finding.endColumn),
  );
  const diagnostic = new vscode.Diagnostic(
    range,
    `${finding.message} Fix: ${finding.fix}`,
    vscode.DiagnosticSeverity.Warning,
  );
  diagnostic.source = DIAGNOSTIC_SOURCE;
  diagnostic.code = finding.code;
  return diagnostic;
}

export interface MarkdownDiagnosticsOptions {
  debounceMs?: number;
  maxScanFiles?: number;
  /**
   * Loads the icon index for the unknown-panel-icon rule (spec 121, FR-030).
   * Called once; linting waits for it. Absent, `null` or rejected skips the rule.
   */
  loadIconCatalog?: () => Promise<IconCatalog | null>;
}

export class MarkdownDiagnostics implements vscode.Disposable {
  readonly collection: vscode.DiagnosticCollection;
  private readonly disposables: vscode.Disposable[] = [];
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly debounceMs: number;
  private readonly maxScanFiles: number;
  private enabled: boolean;
  /** Bumped on disable/dispose so in-flight scans and reads abandon their work. */
  private generation = 0;
  private iconCatalog: IconCatalog | null = null;
  private readonly iconCatalogReady: Promise<void>;

  constructor(options: MarkdownDiagnosticsOptions = {}) {
    this.debounceMs = options.debounceMs ?? LINT_DEBOUNCE_MS;
    this.maxScanFiles = options.maxScanFiles ?? MAX_SCAN_FILES;
    const loadIconCatalog = options.loadIconCatalog;
    this.iconCatalogReady = loadIconCatalog
      ? loadIconCatalog().then(
          (catalog) => {
            this.iconCatalog = catalog;
          },
          (err: unknown) => {
            logWarn(
              LOG_SCOPE,
              `Icon index unavailable, panel icons not checked: ${toErrorMessage(err)}`,
            );
          },
        )
      : Promise.resolve();
    this.enabled = getExtensionConfig().agentMarkdownValidationEnabled;
    this.collection =
      vscode.languages.createDiagnosticCollection(DIAGNOSTIC_SOURCE);

    const watcher = vscode.workspace.createFileSystemWatcher("**/*.md");
    this.disposables.push(
      this.collection,
      watcher,
      watcher.onDidCreate((uri) => this.schedule(uri)),
      watcher.onDidChange((uri) => this.schedule(uri)),
      watcher.onDidDelete((uri) => this.clear(uri)),
      vscode.workspace.onDidOpenTextDocument((doc) => this.schedule(doc.uri)),
      vscode.workspace.onDidChangeTextDocument((e) =>
        this.schedule(e.document.uri),
      ),
      onConfigChange((config) =>
        this.setEnabled(config.agentMarkdownValidationEnabled),
      ),
    );
  }

  /** Kick off the initial background scan. Never awaited by activation. */
  start(): void {
    if (this.enabled) void this.scanWorkspace();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    if (!enabled) {
      this.generation++;
      this.cancelTimers();
      this.collection.clear();
      return;
    }
    void this.scanWorkspace();
  }

  /** Debounced lint of one file, keyed per document. */
  schedule(uri: vscode.Uri): void {
    if (!this.enabled || !this.isLintable(uri)) return;
    const key = uri.toString();
    const existing = this.timers.get(key);
    if (existing) clearTimeout(existing);
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        void this.lintUri(uri);
      }, this.debounceMs),
    );
  }

  /** Remove a file's diagnostics and cancel any pending lint of it. */
  clear(uri: vscode.Uri): void {
    const key = uri.toString();
    const existing = this.timers.get(key);
    if (existing) clearTimeout(existing);
    this.timers.delete(key);
    this.collection.delete(uri);
  }

  /** Lint `text` as the content of `uri` and publish the result. */
  lintText(uri: vscode.Uri, text: string): void {
    if (!this.enabled) return;
    if (Buffer.byteLength(text, "utf8") > MAX_LINT_BYTES) {
      this.collection.delete(uri);
      return;
    }
    const findings = lintMarkdown(text, { iconCatalog: this.iconCatalog });
    if (findings.length === 0) this.collection.delete(uri);
    else this.collection.set(uri, findings.map(findingToDiagnostic));
  }

  /** Lint one file now, preferring the open document's (unsaved) text. */
  async lintUri(uri: vscode.Uri): Promise<void> {
    if (!this.enabled || !this.isLintable(uri)) return;
    const generation = this.generation;
    await this.iconCatalogReady;
    if (generation !== this.generation) return;
    const key = uri.toString();
    const openDoc = vscode.workspace.textDocuments.find(
      (doc) => doc.uri.toString() === key,
    );
    if (openDoc) {
      this.lintText(uri, openDoc.getText());
      return;
    }
    try {
      const stat = await vscode.workspace.fs.stat(uri);
      if (stat.size > MAX_LINT_BYTES) {
        this.collection.delete(uri);
        return;
      }
      const bytes = await vscode.workspace.fs.readFile(uri);
      if (generation !== this.generation) return;
      this.lintText(uri, new TextDecoder("utf-8").decode(bytes));
    } catch {
      // Deleted between the event and the read, or unreadable: nothing to show.
      this.collection.delete(uri);
    }
  }

  /** Lint every workspace `.md` file (capped), sequentially in the background. */
  async scanWorkspace(): Promise<void> {
    const generation = this.generation;
    let uris: readonly vscode.Uri[];
    try {
      const filesExclude = vscode.workspace
        .getConfiguration("files")
        .get<Record<string, unknown>>("exclude");
      uris = await vscode.workspace.findFiles(
        "**/*.md",
        buildScanExcludeGlob(filesExclude),
        this.maxScanFiles,
      );
    } catch (err) {
      logWarn(LOG_SCOPE, `Markdown syntax scan failed: ${toErrorMessage(err)}`);
      return;
    }
    for (const uri of uris) {
      if (generation !== this.generation || !this.enabled) return;
      await this.lintUri(uri);
    }
  }

  dispose(): void {
    this.generation++;
    this.cancelTimers();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }

  private isLintable(uri: vscode.Uri): boolean {
    if (!isMarkdownFileUri(uri)) return false;
    // Check excluded folders relative to the workspace folder, so a
    // workspace that itself lives under e.g. `~/out/` isn't excluded wholesale.
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    const relPath =
      folder && uri.path.startsWith(folder.uri.path)
        ? uri.path.slice(folder.uri.path.length)
        : uri.path.slice(uri.path.lastIndexOf("/"));
    return !isInAlwaysExcludedFolder(relPath);
  }

  private cancelTimers(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }
}
