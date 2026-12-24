import * as path from "path";
import { rewriteOutsideCode } from "../../../shared/markdownCode";
import { pathStyleFor, slashNormalized } from "../../../core/graph/pathStyle";
import { rewriteMarkdownLinksCounted } from "../../../core/graph/markdownLinkRename";
import {
  rewriteWikilinksForFolderRename,
  rewriteWikilinksForRename,
} from "../../../core/graph/wikilinkRename";
import { isLinkIgnored } from "./linkIgnore";
import type { BacklinkHit } from "./linkImpactQuery";

/** A wikilink (or embed) whose target pointed into a moved file/folder. */
export interface WikilinkBacklinkHit {
  sourcePath: string;
  lineNumber: number;
  target: string;
  fragment?: string;
}

export interface FileEdit {
  fsPath: string;
  newContent: string;
}

/** One old → new filesystem location from a rename/move (file or folder). */
export interface PathMove {
  oldFsPath: string;
  newFsPath: string;
}

function isSameOrUnder(absPath: string, root: string): boolean {
  const a = slashNormalized(absPath).toLowerCase();
  const r = slashNormalized(root).toLowerCase();
  return a === r || a.startsWith(r + "/");
}

/**
 * Maps `absPath` through the renames of one batch: a path equal to or nested
 * under a moved entry is re-based onto that entry's new location; anything
 * else is returned unchanged. Case-insensitive match (filesystem-standard,
 * like `findBacklinksUnderPrefix`); the nested remainder keeps its casing.
 */
export function remapMovedPath(absPath: string, moves: PathMove[]): string {
  for (const move of moves) {
    if (isSameOrUnder(absPath, move.oldFsPath)) {
      const p = pathStyleFor(move.newFsPath, move.oldFsPath, absPath);
      return p.join(
        move.newFsPath,
        absPath.slice(move.oldFsPath.length).replace(/^[\\/]+/, ""),
      );
    }
  }
  return absPath;
}

function isUnderAnyMove(absPath: string, moves: PathMove[]): boolean {
  return moves.some(
    (m) =>
      isSameOrUnder(absPath, m.oldFsPath) ||
      isSameOrUnder(absPath, m.newFsPath),
  );
}

/**
 * Re-bases a moved file's own relative links. Every local href is resolved
 * from the file's OLD location, the target is mapped through the batch's
 * moves (so a link to something that moved in the same batch follows it),
 * and the href is re-emitted relative to the file's NEW location — but only
 * when the original href would no longer resolve to that target, so links
 * that still work (e.g. sibling links inside a moved folder) keep their text.
 *
 * Used both for a single renamed file and for each file nested inside a
 * moved folder, each with its own old/new path pair.
 */
export function rebaseOwnLinks(
  content: string,
  oldFileFsPath: string,
  newFileFsPath: string,
  moves: PathMove[],
): { content: string; replacements: number } {
  const p = pathStyleFor(
    newFileFsPath,
    oldFileFsPath,
    ...moves.flatMap((m) => [m.oldFsPath, m.newFsPath]),
  );
  const oldDir = p.dirname(oldFileFsPath);
  const newDir = p.dirname(newFileFsPath);

  let replacements = 0;
  const rewritten = rewriteOutsideCode(content, (text) =>
    text.replace(
      /(!?\[[^\]]*\]\()([^)\s]+)([^)]*\))/g,
      (match, pre: string, href: string, post: string) => {
        // Skip anchors, workspace-root/absolute paths, and any URI scheme
        // (http:, mailto:, data:, vscode:, ...).
        if (/^(#|\/|[a-z][a-z0-9+.-]*:)/i.test(href)) return match;
        const hashIdx = href.indexOf("#");
        const hrefPath = hashIdx >= 0 ? href.slice(0, hashIdx) : href;
        const fragment = hashIdx >= 0 ? href.slice(hashIdx) : "";
        if (!hrefPath) return match;

        const target = remapMovedPath(p.resolve(oldDir, hrefPath), moves);
        if (p.resolve(newDir, hrefPath) === target) return match;

        const newRel = p.relative(newDir, target).replace(/\\/g, "/");
        replacements++;
        return `${pre}${newRel.startsWith("..") ? newRel : `./${newRel}`}${fragment}${post}`;
      },
    ),
  );
  return { content: rewritten, replacements };
}

const MARKDOWN_EXTENSIONS = new Set([".md", ".markdown"]);

/**
 * The markdown files now inside a moved folder, as absolute paths at their
 * NEW location. Enumerated from the workspace's indexed documents (so the
 * indexer's exclude rules apply) rather than a raw filesystem walk; a doc may
 * still be indexed under the old path or already re-indexed under the new one.
 */
export function nestedMarkdownFilesInMovedFolder(
  indexedDocRelPaths: string[],
  oldFolderFsPath: string,
  newFolderFsPath: string,
  workspacePath: string,
  fileExists: (fsPath: string) => boolean,
): string[] {
  const moves = [{ oldFsPath: oldFolderFsPath, newFsPath: newFolderFsPath }];
  const out = new Set<string>();
  for (const rel of indexedDocRelPaths) {
    if (!MARKDOWN_EXTENSIONS.has(path.extname(rel).toLowerCase())) continue;
    const abs = absPathFromWorkspaceRelative(rel, workspacePath);
    let candidate: string;
    if (isSameOrUnder(abs, oldFolderFsPath)) {
      candidate = remapMovedPath(abs, moves);
    } else if (isSameOrUnder(abs, newFolderFsPath)) {
      candidate = abs;
    } else {
      continue;
    }
    if (fileExists(candidate)) out.add(candidate);
  }
  return [...out];
}

/** Everything needed to plan one rename from a (possibly multi-entry) rename event. */
export interface RenameJob extends PathMove {
  isDirectory: boolean;
  workspacePath: string;
  backlinks: BacklinkHit[];
  /** Wikilinks pointing at the moved file/folder (collected before DB updates). */
  wikilinkBacklinks?: WikilinkBacklinkHit[];
  /** Single-file rename only: the moved file's current content. */
  movedFileContent: string | null;
  /** Folder rename only: markdown files now inside the folder (new paths). */
  nestedFiles: string[];
}

export interface BatchRenamePlan {
  /** One edit per file — a file touched by several renames gets one combined edit. */
  edits: Array<FileEdit & { workspacePath: string }>;
  refsFixed: number;
  /** Per job: the moved files whose own links were re-based. */
  jobs: Array<{ job: RenameJob; ownLinkFiles: string[]; refsFixed: number }>;
  /** True when the checkpoint requested cancellation; `edits` is then empty. */
  cancelled: boolean;
}

function batchMoves(jobs: RenameJob[]): PathMove[] {
  return jobs.map(({ oldFsPath, newFsPath }) => ({ oldFsPath, newFsPath }));
}

function relIdentifier(workspacePath: string, fsPath: string): string {
  return pathStyleFor(workspacePath, fsPath)
    .relative(workspacePath, fsPath)
    .split(/[\\/]/)
    .join("/")
    .replace(/\.(md|markdown)$/i, "");
}

function baseIdentifier(rel: string): string {
  const slash = rel.lastIndexOf("/");
  return slash === -1 ? rel : rel.slice(slash + 1);
}

/** Wikilink hits grouped by source file, skipping sources inside the batch's moves. */
function wikilinkSourceGroups(
  job: RenameJob,
  moves: PathMove[],
): Map<string, WikilinkBacklinkHit[]> {
  const groups = new Map<string, WikilinkBacklinkHit[]>();
  for (const hit of job.wikilinkBacklinks ?? []) {
    const sourceFsPath = absPathFromWorkspaceRelative(
      hit.sourcePath,
      job.workspacePath,
    );
    if (isUnderAnyMove(sourceFsPath, moves)) continue;
    const list = groups.get(sourceFsPath) ?? [];
    list.push(hit);
    groups.set(sourceFsPath, list);
  }
  return groups;
}

function applyWikilinkRename(
  content: string,
  job: RenameJob,
): { content: string; replacements: number } {
  const oldRel = relIdentifier(job.workspacePath, job.oldFsPath);
  const newRel = relIdentifier(job.workspacePath, job.newFsPath);
  if (job.isDirectory) {
    return rewriteWikilinksForFolderRename(content, oldRel, newRel);
  }
  return rewriteWikilinksForRename(
    content,
    baseIdentifier(oldRel),
    baseIdentifier(newRel),
    oldRel,
    newRel,
  );
}

/** Backlink hits grouped by source file, skipping sources that themselves moved in the batch. */
function backlinkSourceGroups(
  job: RenameJob,
  moves: PathMove[],
): Map<string, BacklinkHit[]> {
  const groups = new Map<string, BacklinkHit[]>();
  for (const hit of job.backlinks) {
    const sourceFsPath = absPathFromWorkspaceRelative(
      hit.sourcePath,
      job.workspacePath,
    );
    // A source inside a moved entry has its links fully handled by that
    // entry's own-links pass (which maps targets through every move in the
    // batch). Rewriting it here too would read a path that no longer exists
    // and compute hrefs relative to the wrong directory.
    if (isUnderAnyMove(sourceFsPath, moves)) continue;
    const list = groups.get(sourceFsPath) ?? [];
    list.push(hit);
    groups.set(sourceFsPath, list);
  }
  return groups;
}

/** The moved file(s) whose own links need re-basing for one job. */
function ownLinkTargets(
  job: RenameJob,
): Array<{ oldFsPath: string; newFsPath: string; content: string | null }> {
  if (!job.isDirectory) {
    return job.movedFileContent === null
      ? []
      : [
          {
            oldFsPath: job.oldFsPath,
            newFsPath: job.newFsPath,
            content: job.movedFileContent,
          },
        ];
  }
  const reverse = [{ oldFsPath: job.newFsPath, newFsPath: job.oldFsPath }];
  return job.nestedFiles.map((newFsPath) => ({
    oldFsPath: remapMovedPath(newFsPath, reverse),
    newFsPath,
    content: null,
  }));
}

/** Units of work (files to scan) in a batch — the progress denominator. */
export function countRenameWork(jobs: RenameJob[]): number {
  const moves = batchMoves(jobs);
  return jobs.reduce(
    (sum, job) =>
      sum +
      backlinkSourceGroups(job, moves).size +
      wikilinkSourceGroups(job, moves).size +
      ownLinkTargets(job).length,
    0,
  );
}

/**
 * Plans every edit for one rename event, which may contain several renames
 * (multi-select move in the Explorer). Pure: all I/O goes through the
 * callbacks and nothing is written — the caller applies `edits` as one
 * atomic WorkspaceEdit, so a cancellation leaves the workspace untouched.
 *
 * Renames in the batch share one in-memory content overlay, so a file
 * affected by two renames gets both fixes in a single edit; and own-link
 * re-basing maps targets through every move in the batch, so two folders
 * moved together resolve independently of processing order.
 *
 * `checkpoint(done, total)` runs before each file is scanned; returning
 * false cancels. It may be async (e.g. to yield to the event loop so a
 * cancellation token can update).
 */
export async function buildBatchRenamePlan(params: {
  jobs: RenameJob[];
  readFile: (fsPath: string) => string;
  fileExists: (fsPath: string) => boolean;
  checkpoint?: (done: number, total: number) => boolean | Promise<boolean>;
  /** Workspace-relative path predicate for the Link Guardian ignore list (spec 155). */
  isIgnored?: (relPath: string) => boolean;
}): Promise<BatchRenamePlan> {
  const { jobs, readFile, fileExists, checkpoint } = params;
  const isIgnored = params.isIgnored ?? isLinkIgnored;
  const ignoredFs = (fsPath: string, workspacePath: string): boolean =>
    isIgnored(
      pathStyleFor(workspacePath, fsPath)
        .relative(workspacePath, fsPath)
        .replace(/\\/g, "/"),
    );
  const moves = batchMoves(jobs);
  const total = countRenameWork(jobs);
  const cancelledPlan: BatchRenamePlan = {
    edits: [],
    refsFixed: 0,
    jobs: [],
    cancelled: true,
  };

  const overlay = new Map<string, { content: string; workspacePath: string }>();
  const original = new Map<string, string>();
  const read = (fsPath: string): string => {
    const pending = overlay.get(fsPath);
    if (pending) return pending.content;
    const content = readFile(fsPath);
    original.set(fsPath, content);
    return content;
  };

  let done = 0;
  const proceed = async (): Promise<boolean> =>
    checkpoint ? await checkpoint(done++, total) : true;

  const jobResults: BatchRenamePlan["jobs"] = [];
  let refsFixed = 0;

  for (const job of jobs) {
    let jobRefs = 0;
    const ownLinkFiles: string[] = [];

    // requiresPathToExist guard — never apply an edit whose new target isn't real.
    if (!job.isDirectory && !fileExists(job.newFsPath)) {
      jobResults.push({ job, ownLinkFiles, refsFixed: 0 });
      continue;
    }

    // Edit set 1: other files that link into the moved file/folder.
    for (const [sourceFsPath, hits] of backlinkSourceGroups(job, moves)) {
      if (!(await proceed())) return cancelledPlan;
      // Ignored notes are never edited (spec 155 FR-005).
      if (ignoredFs(sourceFsPath, job.workspacePath)) continue;
      let content = read(sourceFsPath);
      for (const hit of hits) {
        // For a folder move the hit targets a file NESTED in the folder, so
        // re-base it onto the corresponding path under the new folder.
        const hitOldTarget = hit.resolvedAbsolutePath;
        const p = pathStyleFor(
          hitOldTarget,
          hit.resolvedAbsolutePath,
          job.newFsPath,
          job.oldFsPath,
        );
        const hitNewTarget = p.join(
          job.newFsPath,
          p.relative(job.oldFsPath, hitOldTarget),
        );
        const result = rewriteMarkdownLinksCounted(
          content,
          sourceFsPath,
          hitOldTarget,
          hitNewTarget,
          job.workspacePath,
        );
        content = result.content;
        jobRefs += result.replacements;
      }
      overlay.set(sourceFsPath, { content, workspacePath: job.workspacePath });
    }

    // Edit set 1b: wikilinks/embeds pointing into the moved file/folder.
    for (const [sourceFsPath] of wikilinkSourceGroups(job, moves)) {
      if (!(await proceed())) return cancelledPlan;
      if (ignoredFs(sourceFsPath, job.workspacePath)) continue;
      const content = read(sourceFsPath);
      const result = applyWikilinkRename(content, job);
      if (result.replacements > 0) {
        overlay.set(sourceFsPath, {
          content: result.content,
          workspacePath: job.workspacePath,
        });
        jobRefs += result.replacements;
      }
    }

    // Edit set 2: the moved file's (or each nested file's) own outgoing
    // relative links, since its directory changed.
    for (const target of ownLinkTargets(job)) {
      if (!(await proceed())) return cancelledPlan;
      if (
        ignoredFs(target.oldFsPath, job.workspacePath) ||
        ignoredFs(target.newFsPath, job.workspacePath)
      ) {
        continue;
      }
      let content: string;
      if (target.content === null) {
        content = read(target.newFsPath);
      } else {
        content = target.content;
        original.set(target.newFsPath, content);
      }
      const result = rebaseOwnLinks(
        content,
        target.oldFsPath,
        target.newFsPath,
        moves,
      );
      content = result.content;
      let replacements = result.replacements;
      // Wikilink targets are vault-relative; only targets that themselves
      // moved anywhere in this batch need their path form re-based.
      for (const moveJob of jobs) {
        const wiki = applyWikilinkRename(content, moveJob);
        content = wiki.content;
        replacements += wiki.replacements;
      }
      if (replacements > 0) {
        overlay.set(target.newFsPath, {
          content,
          workspacePath: job.workspacePath,
        });
        ownLinkFiles.push(target.newFsPath);
        jobRefs += replacements;
      }
    }

    refsFixed += jobRefs;
    jobResults.push({ job, ownLinkFiles, refsFixed: jobRefs });
  }

  const edits: BatchRenamePlan["edits"] = [];
  for (const [fsPath, { content, workspacePath }] of overlay) {
    if (content !== original.get(fsPath)) {
      edits.push({ fsPath, newContent: content, workspacePath });
    }
  }
  return { edits, refsFixed, jobs: jobResults, cancelled: false };
}

function absPathFromWorkspaceRelative(
  relPath: string,
  workspacePath: string,
): string {
  const p = pathStyleFor(workspacePath, relPath);
  return p.isAbsolute(relPath) ? relPath : p.resolve(workspacePath, relPath);
}
