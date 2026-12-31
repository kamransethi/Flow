/**
 * homeSources.ts: reads the world for Flow Home (spec 160): the active note,
 * the link index, Link Health, the status state, integrations, plugins, skills
 * and persisted state, and returns the plain `HomeSources` the pure builders
 * turn into a snapshot. The only Home file that talks to VS Code and the
 * database.
 */

import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { getExtensionConfig } from "../../config/extensionConfig";
import { createSnapshotCache } from "../../core/graph/load";
import { getSemanticIndexService } from "../../services/semanticIndex";
import { logWarn } from "../../core/logger";
import { getFlowStatus } from "../../services/flowStatusState";
import type { FlowHomeState } from "../../services/flowHomeState";
import { toErrorMessage } from "../../shared/errorUtils";
import {
  computeSkillSummary,
  getActiveDocumentUri,
  getSkillStates,
  parseSkillFolders,
} from "../agentMarkdown/skillStatusBar";
import { isMarkdownFileUri } from "../agentMarkdown/diagnostics";
import { getProgressState } from "../flow/flowCallbacks";
import { getScopedProjectionContexts } from "../flow/flowWikilinkQueries";
import type { GraphDatabase } from "../../core/graph/database";
import { fixCandidatesFor } from "../flow/linkGuardian/linkHealthFix";
import { getLinkHealthRegistration } from "../flow/linkGuardian/linkHealthView";
import { isLinkIgnored } from "../flow/linkGuardian/linkIgnore";
import { issueKey, type LinkIssue } from "../../core/graph/linkHealthModel";
import {
  getBundledPluginsDir,
  getExternalPluginsDir,
  isInstallingPlugins,
} from "../plugins/index";
import { readPluginInstallState } from "../plugins/pythonEnv";
import { discoverPlugins } from "../plugins/registry";
import { readIntegrations, type GitState } from "./integrationsView";
import { readGitShareInfo } from "../gitSync/gitShareService";
import { getAllDocumentsWithMeta } from "../../core/graph/sheetStore";
import {
  extractFrontmatter,
  parseFrontmatter,
} from "../../shared/frontmatterUtils";
import { listReviewComments } from "../../shared/reviewComments";
import { isPlaceholderTarget } from "../../shared/placeholderLinks";
import type { HomeDocInput } from "./homePipelineModel";
import type { HomeCommentInput } from "./homeLeftPanelModel";
import { computeHomeBadge } from "./homeLeftPanelModel";
import type { HomeSources } from "./homeSnapshot";
import type { NoteLink, NoteModelInput, OutgoingLink } from "./homeNoteModel";
import { fileKey, type WorkspaceModelInput } from "./homeWorkspaceModel";
import type { SkillState } from "./homeSetupModel";
import {
  getBundledSkillsDir,
  loadBundledSkills,
  type BundledSkill,
} from "../../services/bundledSkills";
import { SKILL_NAMES } from "../../shared/skillCommands";

const SCOPE = "[Flow home]";
const MAX_COUNTED_ISSUES = 200;
const MAX_TAGS = 10;
const snapshotCache = createSnapshotCache();

/** The subset of the vscode.git API used for the Integrations Git row. */
export interface GitApiRepository {
  state: {
    workingTreeChanges: readonly unknown[];
    indexChanges: readonly unknown[];
    onDidChange: vscode.Event<void>;
  };
}
export interface GitApi {
  repositories: GitApiRepository[];
  onDidOpenRepository: vscode.Event<GitApiRepository>;
}
interface GitExtension {
  getAPI(version: 1): GitApi;
}

export async function getGitApi(): Promise<GitApi | undefined> {
  const ext = vscode.extensions.getExtension<GitExtension>("vscode.git");
  if (!ext) return undefined;
  const exports = ext.isActive ? ext.exports : await ext.activate();
  return exports?.getAPI(1);
}

export function readGitState(api: GitApi | undefined): GitState | undefined {
  if (!api) return undefined;
  return {
    repositories: api.repositories.length,
    changes: api.repositories.reduce(
      (n, r) =>
        n + r.state.workingTreeChanges.length + r.state.indexChanges.length,
      0,
    ),
  };
}

export interface HomeSourcesContext {
  context: vscode.ExtensionContext;
  state: FlowHomeState;
  /** Git row of Integrations; undefined when the Git extension is missing. */
  git: () => Promise<GitState | undefined>;
}

const posix = (p: string) => p.split(path.sep).join("/");
const stemOf = (p: string) => path.posix.basename(p).replace(/\.md$/i, "");

export interface ActiveNote {
  kind: NoteModelInput["kind"];
  uri?: vscode.Uri;
  folder?: vscode.WorkspaceFolder;
  rel?: string;
}

export function readActiveNote(): ActiveNote {
  if ((vscode.workspace.workspaceFolders?.length ?? 0) === 0) {
    return { kind: "noFolder" };
  }
  const uri = getActiveDocumentUri();
  if (!uri || !isMarkdownFileUri(uri)) return { kind: "none" };
  const folder = vscode.workspace.getWorkspaceFolder(uri);
  if (!folder) return { kind: "outside", uri };
  return {
    kind: "note",
    uri,
    folder,
    rel: posix(path.relative(folder.uri.fsPath, uri.fsPath)),
  };
}

function titleOf(db: GraphDatabase | undefined, rel: string): string {
  return db?.getDocumentByPath(rel)?.title || stemOf(rel);
}

function noteLink(
  workspacePath: string,
  db: GraphDatabase | undefined,
  rel: string,
  weight?: number,
): NoteLink {
  return { workspacePath, path: rel, title: titleOf(db, rel), weight };
}

function readNoteGraph(
  workspacePath: string,
  rel: string,
  db: GraphDatabase,
): Pick<NoteModelInput, "note" | "backlinks" | "outgoing" | "taggedNotes"> {
  const tags = db.getTagsForDocument(rel);
  const backlinkCounts = new Map<string, number>();
  for (const b of db.getBacklinks(rel)) {
    backlinkCounts.set(
      b.sourcePath,
      (backlinkCounts.get(b.sourcePath) ?? 0) + 1,
    );
  }
  const outgoing = new Map<string, OutgoingLink>();
  for (const l of db.getOutgoingLinks(rel)) {
    const key = l.targetPath ?? `?${l.rawTarget}`;
    const prev = outgoing.get(key);
    if (prev) {
      prev.weight = (prev.weight ?? 1) + 1;
      continue;
    }
    outgoing.set(key, {
      target: l.rawTarget,
      ref: l.targetPath
        ? {
            workspacePath,
            path: l.targetPath,
            title: l.targetTitle || stemOf(l.targetPath),
          }
        : null,
      weight: 1,
    });
  }
  const tagged = new Map<string, NoteLink & { tags: string[] }>();
  for (const tag of tags.slice(0, MAX_TAGS)) {
    for (const d of db.getDocsForTag(tag)) {
      if (d.path === rel) continue;
      const hit = tagged.get(d.path);
      if (hit) hit.tags.push(tag);
      else {
        tagged.set(d.path, {
          workspacePath,
          path: d.path,
          title: d.title || stemOf(d.path),
          tags: [tag],
        });
      }
    }
  }
  const dir = path.posix.dirname(rel);
  return {
    note: {
      ...noteLink(workspacePath, db, rel),
      folder: dir === "." ? "" : dir,
      tags,
    },
    backlinks: [...backlinkCounts].map(([p, n]) =>
      noteLink(workspacePath, db, p, n),
    ),
    outgoing: [...outgoing.values()],
    taggedNotes: [...tagged.values()],
  };
}

async function candidateCounts(
  issues: readonly LinkIssue[],
): Promise<Record<string, number>> {
  const deps = getLinkHealthRegistration()?.deps;
  const counts: Record<string, number> = {};
  if (!deps) return counts;
  for (const issue of issues.slice(0, MAX_COUNTED_ISSUES)) {
    const key = issueKey(issue);
    if (key in counts) continue;
    try {
      counts[key] = (await fixCandidatesFor(issue, deps)).length;
    } catch (err) {
      logWarn(SCOPE, `Fix candidates failed: ${toErrorMessage(err)}`);
    }
  }
  return counts;
}

function readOrphans(workspacePath: string): NoteLink[] {
  try {
    const { graph } = snapshotCache.get(workspacePath);
    return graph.orphans.map((p) => ({
      workspacePath,
      path: p,
      title: graph.documents[p]?.title || stemOf(p),
    }));
  } catch {
    // No graph.json yet: the index has not run.
    return [];
  }
}

interface CommentScan {
  mtimeMs: number;
  size: number;
  count: number;
}

const commentScans = new Map<string, CommentScan>();
const MAX_COMMENT_SCANS = 5000;
const isMarkdownPath = (rel: string) => /\.(md|markdown)$/i.test(rel);
const scanKey = (workspacePath: string, rel: string) =>
  `${workspacePath}\u0000${rel}`;

function rememberCommentScan(key: string, entry: CommentScan): void {
  if (!commentScans.has(key) && commentScans.size >= MAX_COMMENT_SCANS) {
    commentScans.clear();
  }
  commentScans.set(key, entry);
}

/** Per-file unresolved review-comment count, cached by mtime + size. */
function scanCommentCount(workspacePath: string, rel: string): number {
  const abs = path.join(workspacePath, rel);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(abs);
  } catch {
    commentScans.delete(scanKey(workspacePath, rel));
    return 0;
  }
  const key = scanKey(workspacePath, rel);
  const cached = commentScans.get(key);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached.count;
  }
  let count: number;
  try {
    count = listReviewComments(fs.readFileSync(abs, "utf8")).length;
  } catch {
    count = 0;
  }
  rememberCommentScan(key, {
    mtimeMs: stat.mtimeMs,
    size: stat.size,
    count,
  });
  return count;
}

function propertyText(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed || null;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      const text = propertyText(entry);
      if (text) return text;
    }
  }
  return null;
}

function propertyByName(
  props: Record<string, unknown>,
  key: string,
): string | null {
  const wanted = key.toLowerCase();
  for (const [name, value] of Object.entries(props)) {
    if (name.toLowerCase() === wanted) return propertyText(value);
  }
  return null;
}

export interface HomePipelineData {
  docs: HomeDocInput[];
  comments: HomeCommentInput[];
}

/**
 * Reads status/owner frontmatter and unresolved review comments straight from
 * each Markdown file, so the Pipeline and Inbox work even when the knowledge
 * graph indexer (which fills the properties table) is off or stale.
 */
export function readPipelineData(
  workspacePath: string,
  db: GraphDatabase,
): HomePipelineData {
  const docs: HomeDocInput[] = [];
  const comments: HomeCommentInput[] = [];
  for (const doc of getAllDocumentsWithMeta(db)) {
    if (!isMarkdownPath(doc.path)) continue;
    const abs = path.join(workspacePath, doc.path);
    let content: string | null;
    let stat: fs.Stats | null;
    try {
      stat = fs.statSync(abs);
      content = fs.readFileSync(abs, "utf8");
    } catch {
      stat = null;
      content = null;
    }
    const frontmatter = content !== null ? extractFrontmatter(content) : null;
    const props = frontmatter ? parseFrontmatter(content ?? "") : {};
    const count = content !== null ? listReviewComments(content).length : 0;
    if (content !== null && stat !== null) {
      rememberCommentScan(scanKey(workspacePath, doc.path), {
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        count,
      });
    }
    docs.push({
      path: doc.path,
      title: doc.title || stemOf(doc.path),
      status: propertyByName(props, "status"),
      owner: propertyByName(props, "owner"),
      mtimeMs: stat?.mtimeMs ?? 0,
      hasFrontmatter: frontmatter !== null,
    });
    if (count > 0) comments.push({ file: doc.path, count });
  }
  return { docs, comments };
}

function readInboxComments(
  workspacePath: string,
  db: GraphDatabase,
): HomeCommentInput[] {
  const out: HomeCommentInput[] = [];
  for (const doc of getAllDocumentsWithMeta(db)) {
    if (!isMarkdownPath(doc.path)) continue;
    const count = scanCommentCount(workspacePath, doc.path);
    if (count > 0) out.push({ file: doc.path, count });
  }
  return out;
}

function brokenLinkFiles(
  workspacePath: string,
  issues: readonly LinkIssue[],
): number {
  const files = new Set<string>();
  for (const issue of issues) {
    if (issue.workspacePath !== workspacePath) continue;
    if (issue.kind !== "broken") continue;
    if (isPlaceholderTarget(issue.target)) continue;
    files.add(issue.file);
  }
  return files.size;
}

/**
 * Hidden refresh reads only the tier-1 badge: unresolved comment files and
 * broken-link files, never a snapshot or Git state.
 */
export async function readHomeBadge(): Promise<{
  count: number;
  tooltip?: string;
}> {
  const active = readActiveNote();
  const folder = active.folder ?? vscode.workspace.workspaceFolders?.[0];
  if (!folder) return { count: 0 };
  const workspacePath = folder.uri.fsPath;
  const db = getScopedProjectionContexts().find(
    (c) => c.workspacePath === workspacePath,
  )?.db;
  const comments = db ? readInboxComments(workspacePath, db).length : 0;
  const store = getLinkHealthRegistration()?.store;
  const broken = brokenLinkFiles(workspacePath, store?.visibleIssues ?? []);
  return computeHomeBadge(comments + broken);
}

/** Template notes: Markdown files inside a `templates` (or `_templates`) folder, max two. */
export function readTemplateNotes(
  workspacePath: string,
): { path: string; title: string }[] {
  try {
    const { graph } = snapshotCache.get(workspacePath);
    return Object.keys(graph.documents)
      .filter((p) => /\.md$/i.test(p) && /(^|\/)_?templates?(\/|$)/i.test(p))
      .sort((a, b) => a.localeCompare(b))
      .slice(0, 2)
      .map((p) => ({
        path: p,
        title: graph.documents[p]?.title || stemOf(p),
      }));
  } catch {
    // No graph.json yet: no templates.
    return [];
  }
}

function scopeLabel(scope: string | undefined): string {
  if (!scope) return "Whole workspace";
  for (const f of vscode.workspace.workspaceFolders ?? []) {
    const rel = path.relative(f.uri.fsPath, scope);
    if (!rel.startsWith("..") && !path.isAbsolute(rel)) {
      return rel ? posix(rel) : f.name;
    }
  }
  return scope;
}

async function readWorkspace(
  workspacePath: string,
  state: FlowHomeState,
): Promise<Omit<WorkspaceModelInput, "graph">> {
  const db = getScopedProjectionContexts().find(
    (c) => c.workspacePath === workspacePath,
  )?.db;
  const store = getLinkHealthRegistration()?.store;
  const issues = store?.visibleIssues ?? [];
  const backlinkCounts: Record<string, number> = {};
  if (db) {
    for (const issue of issues.slice(0, MAX_COUNTED_ISSUES)) {
      const key = fileKey(issue.workspacePath, issue.file);
      if (key in backlinkCounts) continue;
      backlinkCounts[key] = new Set(
        db.getBacklinks(issue.file).map((b) => b.sourcePath),
      ).size;
    }
  }
  const orphans = db ? readOrphans(workspacePath) : [];
  return {
    totals: db
      ? {
          notes: db.getDocumentCount(),
          links: db.getLinkCount(),
          orphans: orphans.length,
        }
      : null,
    scopeLabel: scopeLabel(store?.scope),
    issues,
    backlinkCounts,
    candidateCounts: await candidateCounts(issues),
    orphans,
    recent: state
      .recent(workspacePath)
      .map((rel) => noteLink(workspacePath, db, rel)),
  };
}

let skillCatalog: Promise<readonly BundledSkill[]> | undefined;

/** The bundled skills (`skills/` in the extension), loaded once per session. */
function bundledSkills(
  extensionPath: string,
): Promise<readonly BundledSkill[]> {
  skillCatalog ??= loadBundledSkills(getBundledSkillsDir(extensionPath)).then(
    ({ skills }) => skills,
    (err: unknown) => {
      logWarn(
        "[Flow][Home]",
        `bundled skills unreadable: ${toErrorMessage(err)}`,
      );
      return [];
    },
  );
  return skillCatalog;
}

async function readSkills(
  folder: vscode.WorkspaceFolder | undefined,
  extensionPath: string,
): Promise<{ markdown: SkillState; presentation: SkillState }> {
  const folders = parseSkillFolders(
    getExtensionConfig().agentMarkdownSkillFolders,
  );
  if (!folder || folders.length === 0) {
    return { markdown: "n/a", presentation: "n/a" };
  }
  const catalog = await bundledSkills(extensionPath);
  const [markdown, presentation] = await Promise.all(
    [SKILL_NAMES.markdown, SKILL_NAMES.presentation].map(async (name) => {
      const skill = catalog.find((s) => s.name === name);
      return skill
        ? computeSkillSummary(await getSkillStates(folder, folders, skill))
        : "n/a";
    }),
  );
  return { markdown, presentation };
}

export async function readHomeSources(
  ctx: HomeSourcesContext,
): Promise<HomeSources> {
  const { context, state } = ctx;
  const cfg = getExtensionConfig();
  const status = getFlowStatus();
  const active = readActiveNote();
  const folders = vscode.workspace.workspaceFolders ?? [];
  const workspaceFolder = active.folder ?? folders[0];
  const workspacePath = workspaceFolder?.uri.fsPath;
  const store = getLinkHealthRegistration()?.store;
  const progress = getProgressState();
  const contexts = getScopedProjectionContexts();
  const graphKind: NoteModelInput["graphKind"] = !cfg.indexerEnabled
    ? "off"
    : progress.phase === "indexing"
      ? "indexing"
      : "ok";

  const noteIssues =
    active.kind === "note" && store
      ? store.allIssues.filter(
          (i) => i.workspacePath === workspacePath && i.file === active.rel,
        )
      : [];
  const db = contexts.find((c) => c.workspacePath === workspacePath)?.db;
  const graphPart: Partial<NoteModelInput> =
    active.kind === "note" && workspacePath && active.rel
      ? db
        ? readNoteGraph(workspacePath, active.rel, db)
        : {
            note: {
              ...noteLink(workspacePath, undefined, active.rel),
              folder: path.posix.dirname(active.rel).replace(/^\.$/, ""),
              tags: [],
            },
          }
      : {};
  const note: NoteModelInput = {
    kind: active.kind,
    graphKind,
    backlinks: [],
    outgoing: [],
    taggedNotes: [],
    issues: noteIssues,
    candidateCounts: await candidateCounts(noteIssues),
    writing: status.writing,
    ignored: !!active.rel && isLinkIgnored(active.rel),
    ...graphPart,
  };

  const integrations = await readIntegrations({ git: ctx.git });
  const { plugins } = discoverPlugins(
    getBundledPluginsDir(context.extensionPath),
    getExternalPluginsDir(),
  );
  const checker = status.updates.checker;
  const started = state.getStarted();

  const pipelineData =
    workspacePath && db
      ? readPipelineData(workspacePath, db)
      : { docs: [], comments: [] };

  return {
    hasFolder: folders.length > 0,
    shareEnabled: cfg.homeShareEnabled,
    skillsMarketplaceEnabled: cfg.skillsMarketplaceEnabled,
    restricted: vscode.workspace.isTrusted === false,
    workspacePath: workspacePath ?? "",
    docs: pipelineData.docs,
    comments: pipelineData.comments,
    note,
    workspace: workspacePath ? await readWorkspace(workspacePath, state) : null,
    share:
      cfg.homeShareEnabled && workspacePath
        ? {
            workspaceLabel: workspaceFolder?.name || "Main workspace",
            ...(await readGitShareInfo(workspacePath)),
          }
        : null,
    setup: {
      hasWorkspace: folders.length > 0,
      graph: {
        hasWorkspace: folders.length > 0,
        indexerEnabled: cfg.indexerEnabled,
        progress,
        noteCount: contexts.reduce((n, c) => n + c.db.getDocumentCount(), 0),
        semantic: cfg.indexerSemanticEnabled
          ? getSemanticIndexService()?.getStatus()
          : undefined,
      },
      integrations,
      plugins,
      readPluginInstallState: (p) => readPluginInstallState(p.projectDir),
      installingPlugins: isInstallingPlugins(),
      skills: await readSkills(workspaceFolder, context.extensionPath),
      getStarted: {
        dismissed: started.dismissed,
        walkthroughOpened: started.walkthroughOpened,
      },
      update:
        checker.state === "available"
          ? { version: checker.version }
          : undefined,
    },
    graphStatus: status.graph,
    logSeverity: status.updates.logSeverity,
  };
}
