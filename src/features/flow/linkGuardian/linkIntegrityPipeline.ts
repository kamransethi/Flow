/**
 * Link Integrity Pipeline (spec 202, Phase 2 — FR-001..FR-003).
 *
 * One consumer for moves from every source: watcher delete+create correlation
 * (FlowIndexService), VS Code Explorer renames (`onDidRenameFiles`) and the
 * in-editor `document:renamed` event. Moves are deduplicated, planned with the
 * existing rename engine (`buildBatchRenamePlan`), and applied per the apply
 * matrix:
 *
 *  - closed or open-clean files: atomic disk write (tmp + rename)
 *  - dirty TextDocument: rebuilt from the buffer's current text, left dirty
 *  - dirty Flow webview editor: delivered through the DocumentSync seam
 *  - dirty in two divergent buffers: skipped and reported (never guessed)
 *
 * Disk is never written under a dirty buffer. Moves are auto-applied when
 * `linkGuardian.autoFixOnRename` is on, logged to the shared Flow output
 * channel and announced with a success toast (no prompt).
 */

import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import type { GraphDatabase } from "../../../core/graph/database";
import { logError } from "../../../core/logger";
import { toErrorMessage } from "../../../shared/errorUtils";
import { PRODUCT } from "../../../shared/productIdentity";
import { getExtensionConfig } from "../../../config/extensionConfig";
import { getDbWhenReady, GUARD_GRAPH_WAIT_MS } from "../flowState";
import { getFlowOutputChannel } from "../statusBar";
import { flashSuccess } from "../../notifications";
import {
  updateFlowStatus,
  type PipelinePhase,
} from "../../../services/flowStatusState";
import {
  applyIntegrityEdit,
  isAppliedOutcome,
  pathKey,
  relFromWorkspace,
  type EditOutcome,
} from "./linkIntegrityApply";
import {
  findBacklinksToPath,
  findBacklinksUnderPrefix,
} from "./linkImpactQuery";
import {
  buildBatchRenamePlan,
  nestedMarkdownFilesInMovedFolder,
  type BatchRenamePlan,
  type RenameJob,
  type WikilinkBacklinkHit,
} from "./renameEditPlan";
import {
  buildAnchorRewriteEdits,
  planStoredHeadingAction,
  type HeadingSaveAction,
} from "./headingRenameGuard";
import { isLinkIgnored } from "./linkIgnore";
import {
  isHeadingSaveInFlight,
  logHeadingAnchorFix,
  warnRemovedHeadings,
} from "./headingRenameGuardListener";

const SCOPE = "[LinkIntegrity]";

/** Bound on remembered applied moves so long sessions don't grow forever. */
const MAX_SEEN_MOVES = 5000;

export interface PipelineMoveInput {
  workspacePath: string;
  oldFsPath: string;
  newFsPath: string;
  isDirectory?: boolean;
  source?: string;
}

export interface LinkIntegrityPipelineDeps {
  getDb: (workspacePath: string) => GraphDatabase | undefined;
  /** Existing rename path: migrate the graph row(s) old -> new. */
  migrateMove: (
    workspacePath: string,
    oldFsPath: string,
    newFsPath: string,
  ) => Promise<void>;
  /** Guard watcher shadow delete/create events for the moved paths. */
  guardMove?: (
    workspacePath: string,
    oldFsPath: string,
    newFsPath: string,
  ) => void;
  /** Re-index a file after a disk-applied edit. */
  reindexFile: (workspacePath: string, uri: vscode.Uri) => Promise<void>;
}

interface NormalizedMove {
  workspacePath: string;
  oldFsPath: string;
  newFsPath: string;
  isDirectory?: boolean;
  source: string;
}

function moveKey(move: NormalizedMove): string {
  return [
    pathKey(move.workspacePath),
    pathKey(move.oldFsPath),
    pathKey(move.newFsPath),
  ].join("\u0000");
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function isDirectoryOnDisk(fsPath: string): boolean {
  try {
    return fs.statSync(fsPath).isDirectory();
  } catch {
    return false;
  }
}

/** Current text of an open document if any, else the file on disk. */
function readCurrentText(fsPath: string): string {
  const key = pathKey(fsPath);
  const open = (vscode.workspace.textDocuments ?? []).find(
    (doc) => doc.uri?.scheme === "file" && pathKey(doc.uri.fsPath) === key,
  );
  if (open) return open.getText();
  return fs.readFileSync(fsPath, "utf8");
}

/** Wikilink/embed backlinks pointing at the moved file or folder. */
function collectWikilinkBacklinks(
  wikilinks: Array<{
    sourcePath: string;
    target: string;
    fragment?: string;
    lineNumber: number;
    resolvedPath: string | null;
  }>,
  oldRel: string,
  isDirectory: boolean,
): WikilinkBacklinkHit[] {
  const oldLower = oldRel.toLowerCase();
  const oldIdLower = oldLower.replace(/\.(md|markdown)$/i, "");
  const oldBase = oldIdLower.split("/").pop() ?? oldIdLower;
  const hits: WikilinkBacklinkHit[] = [];
  for (const w of wikilinks) {
    const target = w.target.toLowerCase();
    const resolved = w.resolvedPath?.toLowerCase() ?? null;
    const matched = isDirectory
      ? target.startsWith(`${oldLower}/`) ||
        target === oldLower ||
        (!!resolved &&
          (resolved === oldLower || resolved.startsWith(`${oldLower}/`)))
      : !!resolved && resolved === oldLower
        ? true
        : !resolved &&
          (target === oldBase ||
            target === oldIdLower ||
            target.endsWith(`/${oldIdLower}`) ||
            oldIdLower.endsWith(`/${target}`) ||
            (oldLower !== oldIdLower && target.endsWith(`/${oldLower}`)));
    if (!matched) continue;
    hits.push({
      sourcePath: w.sourcePath,
      lineNumber: w.lineNumber,
      target: w.target,
      ...(w.fragment ? { fragment: w.fragment } : {}),
    });
  }
  return hits;
}

export class LinkIntegrityPipeline {
  private readonly seen = new Set<string>();
  private readonly queue: NormalizedMove[] = [];
  private dirty = false;
  private drainChain: Promise<void> = Promise.resolve();
  private activeOperations = 0;

  constructor(private readonly deps: LinkIntegrityPipelineDeps) {}

  private beginOperation(): void {
    this.activeOperations++;
  }

  private endOperation(): void {
    this.activeOperations = Math.max(0, this.activeOperations - 1);
    if (this.activeOperations === 0) {
      updateFlowStatus("graph", { pipeline: undefined });
    }
  }

  private setPhase(phase: PipelinePhase, done: number, total: number): void {
    updateFlowStatus("graph", { pipeline: { phase, done, total } });
  }

  private logPhase(
    output: vscode.OutputChannel,
    phase: PipelinePhase,
    detail: string,
  ): void {
    output.appendLine(`[LinkIntegrity] phase: ${phase} — ${detail}`);
  }

  /**
   * Queue moves from any source. Duplicate or re-applied moves are no-ops.
   * Resolves when the queued batch has finished applying.
   */
  submitMoves(moves: PipelineMoveInput[]): Promise<void> {
    const fresh: NormalizedMove[] = [];
    for (const input of moves) {
      const move = this.normalize(input);
      if (!move) continue;
      const key = moveKey(move);
      if (this.seen.has(key)) continue;
      this.markSeen(key);
      try {
        this.deps.guardMove?.(
          move.workspacePath,
          move.oldFsPath,
          move.newFsPath,
        );
      } catch {
        /* guard is best-effort */
      }
      fresh.push(move);
    }
    if (fresh.length > 0) {
      this.queue.push(...fresh);
      if (!this.dirty) {
        this.dirty = true;
        this.drainChain = this.drainChain.then(() => this.drain());
      }
    }
    return this.drainChain;
  }

  /**
   * External heading coverage (FR-006): called by the watcher flush before a
   * changed markdown file is indexed, while the graph still holds the
   * previous stored headings. A confident rename auto-fixes anchors through
   * the apply matrix; a removed heading with backlinks is reported. Gated by
   * `linkGuardian.headingRenameRepair`.
   */
  async checkHeadingChange(
    workspacePath: string,
    db: GraphDatabase,
    fsPath: string,
  ): Promise<void> {
    if (!getExtensionConfig().linkGuardianHeadingRenameRepair) return;
    // A VS Code save owns its heading diff in the save-time listener while
    // that action (or its watcher indexing) is pending; only this external
    // path skips.
    if (isHeadingSaveInFlight(fsPath)) return;
    const relPath = relFromWorkspace(fsPath, workspacePath);
    const beforeHeadings = db.getStoredHeadings(relPath);
    if (!beforeHeadings) return;
    let afterContent: string;
    try {
      afterContent = fs.readFileSync(fsPath, "utf8");
    } catch {
      return;
    }
    const action = planStoredHeadingAction({
      beforeHeadings,
      afterContent,
      changedRelPath: relPath,
      workspacePath,
      allLinks: db.getAllMarkdownLinks(),
      allWikilinks: db.getAllWikilinks(),
    });
    await this.applyHeadingAction(workspacePath, relPath, action);
  }

  /**
   * Runs a planned heading repair or removal through the shared apply matrix.
   * Used by both the watcher flush and the save listener. Removed-heading
   * reports never block the caller.
   */
  async applyHeadingAction(
    workspacePath: string,
    relPath: string,
    action: HeadingSaveAction,
  ): Promise<void> {
    if (action.kind === "none") return;
    if (action.kind === "warn-removed") {
      // Log synchronously, then let the warning notification settle without
      // blocking watcher indexing or save handling.
      void warnRemovedHeadings(relPath, action.removed).catch((err) =>
        logError(
          SCOPE,
          `Heading removal report failed: ${toErrorMessage(err)}`,
          { toast: false },
        ),
      );
      return;
    }
    await this.applyHeadingRepair(workspacePath, relPath, action);
  }

  private async applyHeadingRepair(
    workspacePath: string,
    relPath: string,
    action: Extract<HeadingSaveAction, { kind: "repair" }>,
  ): Promise<void> {
    const output = getFlowOutputChannel();
    this.beginOperation();
    try {
      this.logPhase(output, "planning", `heading anchors for ${relPath}`);
      this.setPhase("planning", 0, 1);
      const plannedTexts = new Map<string, string>();
      const edits = buildAnchorRewriteEdits({
        backlinks: action.backlinks,
        oldSlug: action.oldHeading.slug,
        newSlug: action.newHeading.slug,
        targetRelPath: relPath,
        workspacePath,
        readFile: (fsPath) => {
          try {
            const text = readCurrentText(fsPath);
            plannedTexts.set(pathKey(fsPath), text);
            return text;
          } catch {
            return null;
          }
        },
        isIgnored: isLinkIgnored,
        ...(action.wikilinkBacklinks?.length
          ? {
              wikilinkRewrite: {
                oldHeading: action.oldHeading,
                newHeading: action.newHeading,
                backlinks: action.wikilinkBacklinks,
              },
            }
          : {}),
      });
      if (edits.length === 0) return;

      this.logPhase(output, "applying", plural(edits.length, "edit"));
      this.setPhase("applying", 0, edits.length);
      const results: Array<{
        fsPath: string;
        relPath: string;
        outcome: EditOutcome;
      }> = [];
      const diskApplied: string[] = [];
      let appliedEdits = 0;
      for (const edit of edits) {
        const outcome = await applyIntegrityEdit(
          {
            fsPath: edit.fsPath,
            newContent: edit.newContent,
            workspacePath,
          },
          plannedTexts.get(pathKey(edit.fsPath)),
          output,
        );
        results.push({
          fsPath: edit.fsPath,
          relPath: relFromWorkspace(edit.fsPath, workspacePath),
          outcome,
        });
        if (outcome === "applied-disk") diskApplied.push(edit.fsPath);
        appliedEdits++;
        this.setPhase("applying", appliedEdits, edits.length);
      }

      if (diskApplied.length > 0) {
        this.logPhase(output, "reindexing", plural(diskApplied.length, "file"));
        this.setPhase("reindexing", 0, diskApplied.length);
        let reindexed = 0;
        for (const fsPath of diskApplied) {
          try {
            await this.deps.reindexFile(workspacePath, vscode.Uri.file(fsPath));
          } catch (err) {
            logError(
              SCOPE,
              `Re-index failed for ${relFromWorkspace(fsPath, workspacePath)}: ${toErrorMessage(err)}`,
              { toast: false },
            );
          }
          reindexed++;
          this.setPhase("reindexing", reindexed, diskApplied.length);
        }
      }

      const applied = results.filter((r) => isAppliedOutcome(r.outcome));
      if (applied.length === 0) return;
      const appliedRel = new Set(applied.map((r) => r.relPath));
      const appliedFs = new Set(applied.map((r) => pathKey(r.fsPath)));
      const refsFixed = edits
        .filter((e) => appliedFs.has(pathKey(e.fsPath)))
        .reduce((sum, e) => sum + e.replacements, 0);
      logHeadingAnchorFix({
        changedRelPath: relPath,
        oldHeading: action.oldHeading,
        newHeading: action.newHeading,
        backlinks: action.backlinks,
        wikilinkBacklinks: action.wikilinkBacklinks ?? [],
        refsFixed,
        filesFixed: applied.length,
        isApplied: (sourcePath) => appliedRel.has(sourcePath),
      });
    } finally {
      this.endOperation();
    }
  }

  private markSeen(key: string): void {
    if (this.seen.size >= MAX_SEEN_MOVES) {
      const oldest = this.seen.values().next().value;
      if (oldest !== undefined) this.seen.delete(oldest);
    }
    this.seen.add(key);
  }

  private normalize(input: PipelineMoveInput): NormalizedMove | null {
    const workspacePath = path.resolve(input.workspacePath);
    const oldFsPath = path.resolve(input.oldFsPath);
    const newFsPath = path.resolve(input.newFsPath);
    if (oldFsPath === newFsPath) return null;
    return {
      workspacePath,
      oldFsPath,
      newFsPath,
      ...(input.isDirectory !== undefined
        ? { isDirectory: input.isDirectory }
        : {}),
      source: input.source ?? "unknown",
    };
  }

  private async drain(): Promise<void> {
    this.dirty = false;
    const batch = this.queue.splice(0);
    try {
      await this.processBatch(batch);
    } catch (err) {
      for (const move of batch) this.seen.delete(moveKey(move));
      logError(SCOPE, `Move processing failed: ${toErrorMessage(err)}`, {
        toast: false,
      });
    }
  }

  private async processBatch(moves: NormalizedMove[]): Promise<void> {
    const output = getFlowOutputChannel();
    this.beginOperation();
    try {
      this.logPhase(output, "planning", plural(moves.length, "move"));
      this.setPhase("planning", 0, moves.length);
      if (!getExtensionConfig().linkGuardianAutoFixOnRename) {
        for (const move of moves) {
          output.appendLine(
            `Move: ${relFromWorkspace(move.oldFsPath, move.workspacePath)} -> ${relFromWorkspace(move.newFsPath, move.workspacePath)} (linkGuardian.autoFixOnRename is off; links not fixed)`,
          );
        }
        const ok = await this.migrateMoves(moves);
        if (!ok) for (const move of moves) this.seen.delete(moveKey(move));
        return;
      }

      const dbs = new Map<string, GraphDatabase>();
      for (const move of moves) {
        if (dbs.has(move.workspacePath)) continue;
        const db = await getDbWhenReady(
          move.workspacePath,
          this.deps.getDb,
          GUARD_GRAPH_WAIT_MS,
        );
        if (db) dbs.set(move.workspacePath, db);
      }

      const plannedTexts = new Map<string, string>();
      const readPlannedText = (fsPath: string): string => {
        const text = readCurrentText(fsPath);
        plannedTexts.set(pathKey(fsPath), text);
        return text;
      };
      const jobs: RenameJob[] = [];
      const runnableMoves: NormalizedMove[] = [];
      let plannedMoves = 0;
      for (const move of moves) {
        const db = dbs.get(move.workspacePath);
        if (!db) {
          output.appendLine(
            `Move skipped (graph not ready): ${relFromWorkspace(move.oldFsPath, move.workspacePath)} -> ${relFromWorkspace(move.newFsPath, move.workspacePath)}`,
          );
          this.seen.delete(moveKey(move));
        } else {
          runnableMoves.push(move);
          jobs.push(...this.collectJobs(move, db, readPlannedText));
        }
        plannedMoves++;
        this.setPhase("planning", plannedMoves, moves.length);
      }

      if (jobs.length === 0) {
        if (!(await this.migrateMoves(runnableMoves))) {
          for (const move of runnableMoves) this.seen.delete(moveKey(move));
        }
        return;
      }

      const plan = await buildBatchRenamePlan({
        jobs,
        readFile: readPlannedText,
        fileExists: (fsPath) => fs.existsSync(fsPath),
      });

      if (plan.edits.length > 0) {
        this.logPhase(output, "applying", plural(plan.edits.length, "edit"));
        this.setPhase("applying", 0, plan.edits.length);
      }
      let retryable = false;
      let appliedEdits = 0;
      const outcomes = new Map<string, EditOutcome>();
      const diskApplied: Array<{ fsPath: string; workspacePath: string }> = [];
      for (const edit of plan.edits) {
        const outcome = await applyIntegrityEdit(
          edit,
          plannedTexts.get(pathKey(edit.fsPath)),
          output,
        );
        outcomes.set(pathKey(edit.fsPath), outcome);
        if (!isAppliedOutcome(outcome)) retryable = true;
        if (outcome === "applied-disk") {
          diskApplied.push({
            fsPath: edit.fsPath,
            workspacePath: edit.workspacePath,
          });
        }
        appliedEdits++;
        this.setPhase("applying", appliedEdits, plan.edits.length);
      }

      this.logPlan(plan, outcomes, runnableMoves, output);

      if (!(await this.migrateMoves(runnableMoves))) retryable = true;

      if (diskApplied.length > 0) {
        this.logPhase(output, "reindexing", plural(diskApplied.length, "file"));
        this.setPhase("reindexing", 0, diskApplied.length);
        let reindexed = 0;
        for (const applied of diskApplied) {
          try {
            await this.deps.reindexFile(
              applied.workspacePath,
              vscode.Uri.file(applied.fsPath),
            );
          } catch (err) {
            retryable = true;
            logError(
              SCOPE,
              `Re-index failed for ${relFromWorkspace(applied.fsPath, applied.workspacePath)}: ${toErrorMessage(err)}`,
              { toast: false },
            );
          }
          reindexed++;
          this.setPhase("reindexing", reindexed, diskApplied.length);
        }
      }

      const appliedCount = [...outcomes.values()].filter(
        isAppliedOutcome,
      ).length;
      if (appliedCount > 0) {
        const refs = plan.refsFixed;
        output.appendLine(
          `${PRODUCT.shortName}: Fixed ${plural(refs, "link")} in ${plural(appliedCount, "file")}.`,
        );
        flashSuccess(
          `Fixed ${plural(refs, "link")} in ${plural(appliedCount, "file")}`,
        );
      } else if (plan.edits.length > 0) {
        output.appendLine(
          `${PRODUCT.shortName}: No link fixes applied for ${plural(runnableMoves.length, "move")}.`,
        );
      }
      if (retryable) {
        for (const move of runnableMoves) this.seen.delete(moveKey(move));
      }
    } finally {
      this.endOperation();
    }
  }

  private collectJobs(
    move: NormalizedMove,
    db: GraphDatabase,
    readText: (fsPath: string) => string,
  ): RenameJob[] {
    const { workspacePath, oldFsPath, newFsPath } = move;
    const isDirectory = move.isDirectory ?? isDirectoryOnDisk(newFsPath);
    const oldRel = relFromWorkspace(oldFsPath, workspacePath);
    const allLinks = db.getAllMarkdownLinks();
    const backlinks = isDirectory
      ? findBacklinksUnderPrefix(allLinks, oldRel, workspacePath)
      : findBacklinksToPath(allLinks, oldRel, workspacePath);
    const wikilinkBacklinks = collectWikilinkBacklinks(
      db.getAllWikilinks(),
      oldRel,
      isDirectory,
    );
    let movedFileContent: string | null = null;
    if (!isDirectory && fs.existsSync(newFsPath)) {
      try {
        movedFileContent = readText(newFsPath);
      } catch {
        movedFileContent = null;
      }
    }
    const nestedFiles = isDirectory
      ? nestedMarkdownFilesInMovedFolder(
          db.getAllDocuments().map((d) => d.path),
          oldFsPath,
          newFsPath,
          workspacePath,
          (p) => fs.existsSync(p),
        )
      : [];
    return [
      {
        oldFsPath,
        newFsPath,
        isDirectory,
        workspacePath,
        backlinks,
        wikilinkBacklinks,
        movedFileContent,
        nestedFiles,
      },
    ];
  }

  private logPlan(
    plan: BatchRenamePlan,
    outcomes: Map<string, EditOutcome>,
    moves: NormalizedMove[],
    output: vscode.OutputChannel,
  ): void {
    for (const { job, ownLinkFiles } of plan.jobs) {
      const edited = (relSource: string): boolean => {
        const abs = path.resolve(job.workspacePath, ...relSource.split("/"));
        return isAppliedOutcome(outcomes.get(pathKey(abs)));
      };
      output.appendLine(
        `Move: ${relFromWorkspace(job.oldFsPath, job.workspacePath)} -> ${relFromWorkspace(job.newFsPath, job.workspacePath)}`,
      );
      for (const hit of job.backlinks) {
        if (!edited(hit.sourcePath)) continue;
        output.appendLine(
          `  ${hit.sourcePath}:${hit.lineNumber}  ${hit.rawTarget}`,
        );
      }
      for (const hit of job.wikilinkBacklinks ?? []) {
        if (!edited(hit.sourcePath)) continue;
        output.appendLine(
          `  ${hit.sourcePath}:${hit.lineNumber}  [[${hit.target}${hit.fragment ? `#${hit.fragment}` : ""}]]`,
        );
      }
      for (const fsPath of ownLinkFiles) {
        if (!isAppliedOutcome(outcomes.get(pathKey(fsPath)))) continue;
        output.appendLine(
          `  ${relFromWorkspace(fsPath, job.workspacePath)}: own relative links updated`,
        );
      }
    }
    if (plan.edits.length === 0) {
      for (const move of moves) {
        output.appendLine(
          `  no dependent links for ${relFromWorkspace(move.oldFsPath, move.workspacePath)} -> ${relFromWorkspace(move.newFsPath, move.workspacePath)}`,
        );
      }
    }
  }

  private async migrateMoves(moves: NormalizedMove[]): Promise<boolean> {
    let ok = true;
    for (const move of moves) {
      try {
        await this.deps.migrateMove(
          move.workspacePath,
          move.oldFsPath,
          move.newFsPath,
        );
      } catch (err) {
        ok = false;
        logError(
          SCOPE,
          `Graph migration failed for ${relFromWorkspace(move.oldFsPath, move.workspacePath)} -> ${relFromWorkspace(move.newFsPath, move.workspacePath)}: ${toErrorMessage(err)}`,
          { toast: false },
        );
      }
    }
    return ok;
  }
}
