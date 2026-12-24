/**
 * skillCatalog.ts — the Skills Library catalog.
 *
 * Custom sources are GitHub repository folders read through `gh`: one
 * recursive tree call lists every `<skillsPath>/<name>/SKILL.md`, then
 * batched GraphQL fetches changed skills. The built-in Best Skills source
 * reads LinklyAI/best-skills `data/latest/rankings/best-100.csv` and resolves
 * each GitHub-installable row to its upstream skill folder.
 *
 * The catalog is cached in one JSON file in global storage, so the panel opens
 * from cache and works offline.
 *
 * No `vscode` import: the panel feature wires storage paths and progress.
 */

import * as fs from "fs";
import * as path from "path";
import {
  compareVersions,
  isSafeSkillName,
  normalizeCategory,
  type CatalogSkill,
  type SkillDetail,
  type SkillSourceInfo,
  type SkillSourceStatus,
  type SkillVersionInfo,
  type SkillsStatus,
} from "../shared/skillsLibrary";
import {
  BEST_SKILLS_SOURCE_ID,
  BEST_SKILLS_URL,
  bestSkillsRowsFromCsv,
  createUpstreamResolver,
  githubRepoFromUrl,
  type UpstreamSkill,
} from "./bestSkillsCatalog";
import { GhError, type GhClient } from "./githubCli";
import {
  buildCatalogSkill,
  parseSkillMarkdown,
  type SkillSourceDef,
} from "./skillMetadata";

/** The built-in catalog reads LinklyAI/best-skills rankings. */
export const BUILT_IN_SKILL_SOURCES: SkillSourceDef[] = [
  {
    id: BEST_SKILLS_SOURCE_ID,
    label: "Best Skills",
    host: "github.com",
    owner: "LinklyAI",
    repo: "best-skills",
    skillsPath: "data/latest/rankings",
    kind: "best-skills",
  },
];

export const BEST_SKILLS_HUB_URL = BEST_SKILLS_URL;

/** 3: built-in ranking source and upstream skill metadata. */
const CACHE_SCHEMA = 3;
const SKILLS_PER_QUERY = 30;
const FILES_PER_QUERY = 40;
const MAX_SKILL_BYTES = 25 * 1024 * 1024;
const SIDE_FILES = ["metadata.json"] as const;

interface CachedSkill {
  /** SHAs of SKILL.md and the side files; a change triggers a re-fetch. */
  key: string;
  skill: CatalogSkill;
  body: string;
  files: Array<{ path: string; size: number }>;
  /** Upstream folder for a ranking-backed skill. */
  upstream?: UpstreamSkill;
}

interface CachedSource {
  status: SkillSourceStatus;
  /** Failure text for `error`, so Home can show it as a tooltip. */
  detail?: string;
  branch: string | null;
  skills: Record<string, CachedSkill>;
}

interface CatalogCache {
  schema: number;
  fetchedAt: number | null;
  sources: Record<string, CachedSource>;
}

interface TreeEntry {
  path: string;
  type: string;
  sha: string;
  size?: number;
}

interface BlobNode {
  text: string | null;
  isBinary: boolean;
  oid: string;
}

export interface RefreshResult {
  status: Exclude<SkillsStatus, "loading">;
  message: string | null;
}

export interface FetchedSkillFiles {
  files: Array<{ path: string; content: Buffer }>;
  commit: string | null;
}

export interface SkillCatalogOptions {
  cacheFile: string;
  sources: () => SkillSourceDef[];
  ghFor: (host: string) => GhClient;
  now?: () => number;
}

const gqlString = (value: string): string => JSON.stringify(value);

/** GraphQL batches in flight at once per source. */
const QUERY_CONCURRENCY = 3;

/** Run `fn` over `items`, at most `limit` at a time; rejects on the first failure. */
async function forEachLimited<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) await fn(items[next++]);
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
}

/** SKILL.md first, then the rest in code-point order. */
const byFilePath = (a: { path: string }, b: { path: string }): number =>
  a.path === "SKILL.md"
    ? -1
    : b.path === "SKILL.md"
      ? 1
      : a.path < b.path
        ? -1
        : a.path > b.path
          ? 1
          : 0;

/** Skills from a source the user added never show a reviewed/certified badge. */
function withSourceTrust(
  def: SkillSourceDef,
  skill: CatalogSkill,
): CatalogSkill {
  const custom = def.origin === "workspace" || def.origin === "user";
  return custom ? { ...skill, trust: "none" } : skill;
}

export type ProbeSourceResult =
  | { ok: true; branch: string; skillCount: number }
  | {
      ok: false;
      reason:
        | "not-installed"
        | "signed-out"
        | "no-access"
        | "offline"
        | "path-missing"
        | "no-skills"
        | "failed";
      message: string;
    };

export class SkillCatalog {
  private cache: CatalogCache;
  private readonly now: () => number;

  constructor(private readonly opts: SkillCatalogOptions) {
    this.now = opts.now ?? Date.now;
    this.cache = this.readCache();
  }

  fetchedAt(): number | null {
    return this.cache.fetchedAt;
  }

  skills(): CatalogSkill[] {
    return this.opts.sources().flatMap((def) => this.listed(def));
  }

  sources(): SkillSourceInfo[] {
    return this.opts.sources().map((def) => {
      const cached = this.cache.sources[def.id];
      const origin = def.origin ?? "built-in";
      return {
        id: def.id,
        label: def.label,
        status: cached?.status ?? "ok",
        count: this.listed(def).length,
        repoUrl: `https://${def.host}/${def.owner}/${def.repo}`,
        host: def.host,
        origin,
        removable: origin === "workspace" || origin === "user",
        ...(cached?.detail ? { detail: cached.detail } : {}),
      };
    });
  }

  findSkill(skillId: string): CatalogSkill | undefined {
    return this.lookup(skillId)?.cached.skill;
  }

  /** Where a skill lives: `owner/repo`, folder path and the branch read. */
  origin(
    skillId: string,
  ): { repo: string; path: string; branch: string } | undefined {
    const found = this.lookup(skillId);
    if (!found) return undefined;
    const { def, source, cached } = found;
    if (cached.upstream) {
      return {
        repo: `${cached.upstream.owner}/${cached.upstream.repo}`,
        path: cached.upstream.path || ".",
        branch: cached.upstream.branch,
      };
    }
    return {
      repo: `${def.owner}/${def.repo}`,
      path: `${def.skillsPath}/${cached.skill.name}`,
      branch: source.branch ?? "main",
    };
  }

  /** Version tags of a cataloged skill, newest first. */
  async versionsFor(skillId: string): Promise<SkillVersionInfo[]> {
    const found = this.lookup(skillId);
    if (!found) throw new Error(`Unknown skill ${skillId}`);
    return this.listVersions(found.def, found.cached.skill.name);
  }

  /** Re-read every source; keeps cached skills when the network is down. */
  async refresh(): Promise<RefreshResult> {
    let offline = 0;
    let reached = 0;
    let failure: string | null = null;
    const defs = this.opts.sources();
    const outcomes = await Promise.all(
      defs.map((def) =>
        this.refreshSource(def).then(
          (source) => ({ source }),
          (error: unknown) => ({ error }),
        ),
      ),
    );
    for (const [i, def] of defs.entries()) {
      const outcome = outcomes[i];
      if ("source" in outcome) {
        this.cache.sources[def.id] = outcome.source;
        reached++;
        continue;
      }
      const err = outcome.error;
      {
        const kind = err instanceof GhError ? err.kind : "failed";
        if (kind === "signed-out" || kind === "not-installed") {
          // Keep what each source knew, and say why it can't be read now.
          this.cache.sources[def.id] = {
            status: "signed-out",
            branch: this.cache.sources[def.id]?.branch ?? null,
            skills: this.cache.sources[def.id]?.skills ?? {},
          };
          return {
            status: "signed-out",
            message:
              kind === "not-installed"
                ? "The GitHub CLI (gh) isn't installed. Install it from https://cli.github.com/ and refresh."
                : "Sign in to GitHub with `gh auth login` to browse skills.",
          };
        }
        if (kind === "offline") {
          offline++;
          continue;
        }
        const previous = this.cache.sources[def.id];
        const message = err instanceof Error ? err.message : String(err);
        // GitHub answers 404 for private repos too, so only a source the user
        // typed in is reported as "not found"; built-ins stay "no access".
        const custom = def.origin === "workspace" || def.origin === "user";
        const missing = custom && kind === "no-access" && /404/.test(message);
        this.cache.sources[def.id] = {
          status: missing
            ? "not-found"
            : kind === "no-access"
              ? "no-access"
              : "error",
          ...(kind === "no-access" ? {} : { detail: message }),
          branch: previous?.branch ?? null,
          skills: kind === "no-access" ? {} : (previous?.skills ?? {}),
        };
        reached++;
        if (kind !== "no-access")
          failure = err instanceof Error ? err.message : String(err);
      }
    }
    if (reached === 0 && offline > 0) {
      return {
        status: "offline",
        message:
          "Can't reach GitHub. Showing the cached catalog; adding skills is paused.",
      };
    }
    this.cache.fetchedAt = this.now();
    this.writeCache();
    return failure
      ? { status: "ready", message: failure }
      : { status: "ready", message: null };
  }

  async getDetail(skillId: string): Promise<SkillDetail> {
    const found = this.lookup(skillId);
    if (!found) throw new Error(`Unknown skill ${skillId}`);
    const { def, source, cached } = found;
    if (cached.upstream) {
      const fetched = await this.fetchFiles(skillId, cached.upstream.branch);
      const skillMd = fetched.files.find((f) => f.path === "SKILL.md");
      return {
        skillId,
        body: skillMd
          ? parseSkillMarkdown(skillMd.content.toString("utf8")).body
          : "",
        files: fetched.files.map((f) => ({
          path: f.path,
          size: f.content.length,
        })),
        versions: [],
        defaultRef: cached.upstream.branch,
      };
    }
    const versions = await this.listVersions(def, cached.skill.name).catch(
      (): SkillVersionInfo[] => [],
    );
    return {
      skillId,
      body: cached.body,
      files: cached.files,
      versions,
      defaultRef: source.branch ?? "main",
    };
  }

  /**
   * Checks a source the user is about to add: the repo is reachable, the
   * skills folder exists on the branch and at least one child folder has a
   * SKILL.md. Reads one tree; never writes the cache.
   */
  async probeSource(def: SkillSourceDef): Promise<ProbeSourceResult> {
    const where = `${def.owner}/${def.repo}`;
    const fail = (
      reason: Extract<ProbeSourceResult, { ok: false }>["reason"],
      message: string,
    ): ProbeSourceResult => ({ ok: false, reason, message });
    const gh = this.opts.ghFor(def.host);
    let branch = def.branch;
    try {
      const repo = await gh.rest<{ default_branch: string }>(
        `repos/${def.owner}/${def.repo}`,
      );
      branch ??= repo.default_branch;
    } catch (err) {
      return probeFailure(err, def, fail);
    }
    let tree: { tree: Array<{ path: string; type: string }> };
    try {
      tree = await gh.rest(
        `repos/${def.owner}/${def.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      );
    } catch (err) {
      if (err instanceof GhError && err.kind === "no-access") {
        return fail("path-missing", `${where} has no branch named ${branch}.`);
      }
      return probeFailure(err, def, fail);
    }
    const prefix = `${def.skillsPath}/`;
    const inFolder = tree.tree.filter((e) => e.path.startsWith(prefix));
    if (inFolder.length === 0) {
      return fail(
        "path-missing",
        `${where} has no folder named ${def.skillsPath} on branch ${branch}.`,
      );
    }
    const names = new Set<string>();
    for (const e of inFolder) {
      const rest = e.path.slice(prefix.length).split("/");
      if (e.type === "blob" && rest.length === 2 && rest[1] === "SKILL.md") {
        if (isSafeSkillName(rest[0])) names.add(rest[0]);
      }
    }
    if (names.size === 0) {
      return fail(
        "no-skills",
        `No skills found in ${where}/${def.skillsPath}. Each skill needs its own folder with SKILL.md.`,
      );
    }
    return { ok: true, branch, skillCount: names.size };
  }

  /** Newest version tag first (`<name>@v<version>`). */
  async listVersions(
    def: SkillSourceDef,
    name: string,
  ): Promise<SkillVersionInfo[]> {
    if (def.kind === "best-skills") return [];
    const gh = this.opts.ghFor(def.host);
    const refs = await gh.rest<Array<{ ref?: string }>>(
      `repos/${def.owner}/${def.repo}/git/matching-refs/tags/${encodeURIComponent(`${name}@`)}`,
    );
    return refs
      .map((r) => (r.ref ?? "").replace(/^refs\/tags\//, ""))
      .filter((tag) => tag.startsWith(`${name}@v`))
      .map((tag) => ({ ref: tag, version: tag.slice(name.length + 2) }))
      .sort((a, b) => compareVersions(b.version, a.version));
  }

  /** Every file of the skill folder at `ref`, paths relative to the folder. */
  async fetchFiles(
    skillId: string,
    ref: string,
    onProgress: (done: number, total: number) => void = () => {},
  ): Promise<FetchedSkillFiles> {
    const found = this.lookup(skillId);
    if (!found) throw new Error(`Unknown skill ${skillId}`);
    const { def, cached } = found;
    const upstream = cached.upstream;
    const gh = this.opts.ghFor(upstream ? upstream.host : def.host);
    const owner = upstream ? upstream.owner : def.owner;
    const repo = upstream ? upstream.repo : def.repo;
    const folder = upstream
      ? upstream.path
        ? `${upstream.path}/`
        : ""
      : `${def.skillsPath}/${cached.skill.name}/`;
    const tree = await gh.rest<{ tree: TreeEntry[] }>(
      `repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
    );
    const entries = tree.tree.filter(
      (e) => e.type === "blob" && e.path.startsWith(folder),
    );
    if (!entries.some((e) => e.path === `${folder}SKILL.md`)) {
      throw new Error(`${cached.skill.name} has no SKILL.md at ${ref}`);
    }
    const total = entries.reduce((sum, e) => sum + (e.size ?? 0), 0);
    if (total > MAX_SKILL_BYTES)
      throw new Error(
        `${cached.skill.name} is too large to add (${Math.round(total / 1048576)} MB)`,
      );

    const files: FetchedSkillFiles["files"] = [];
    let commit: string | null = null;
    for (let i = 0; i < entries.length; i += FILES_PER_QUERY) {
      const batch = entries.slice(i, i + FILES_PER_QUERY);
      const aliases = batch
        .map(
          (e, j) =>
            `f${j}: object(expression: ${gqlString(`${ref}:${e.path}`)}) { ... on Blob { text isBinary oid } }`,
        )
        .join(" ");
      const head =
        i === 0 ? ` c: object(expression: ${gqlString(ref)}) { oid }` : "";
      const data = await gh.graphql<{
        repository: Record<string, BlobNode | { oid: string } | null>;
      }>(
        `query { repository(owner: ${gqlString(owner)}, name: ${gqlString(repo)}) { ${aliases}${head} } }`,
      );
      if (i === 0)
        commit = (data.repository.c as { oid?: string } | null)?.oid ?? null;
      for (let j = 0; j < batch.length; j++) {
        const node = data.repository[`f${j}`] as BlobNode | null;
        const rel = batch[j].path.slice(folder.length);
        if (node && !node.isBinary && node.text !== null) {
          files.push({ path: rel, content: Buffer.from(node.text, "utf8") });
        } else {
          const blob = await gh.rest<{ content: string; encoding: string }>(
            `repos/${owner}/${repo}/git/blobs/${node?.oid ?? batch[j].sha}`,
          );
          files.push({
            path: rel,
            content: Buffer.from(
              blob.content,
              blob.encoding === "base64" ? "base64" : "utf8",
            ),
          });
        }
        onProgress(files.length, entries.length);
      }
    }
    return { files, commit };
  }

  /** A source's cached skills. */
  private listed(def: SkillSourceDef): CatalogSkill[] {
    return Object.values(this.cache.sources[def.id]?.skills ?? {}).map(
      (c) => c.skill,
    );
  }

  private lookup(
    skillId: string,
  ):
    | { def: SkillSourceDef; source: CachedSource; cached: CachedSkill }
    | undefined {
    const slash = skillId.lastIndexOf("/");
    const def = this.opts
      .sources()
      .find((s) => s.id === skillId.slice(0, slash));
    const source = def && this.cache.sources[def.id];
    const cached = source?.skills[skillId.slice(slash + 1)];
    return def && source && cached ? { def, source, cached } : undefined;
  }

  private async refreshBestSkills(def: SkillSourceDef): Promise<CachedSource> {
    const gh = this.opts.ghFor(def.host);
    const file = await gh.rest<{ content: string; encoding: string }>(
      "repos/LinklyAI/best-skills/contents/data/latest/rankings/best-100.csv",
    );
    const csv = Buffer.from(
      file.content,
      file.encoding === "base64" ? "base64" : "utf8",
    ).toString("utf8");
    const rows = bestSkillsRowsFromCsv(csv);
    const resolver = createUpstreamResolver(gh);
    const next: Record<string, CachedSkill> = {};
    const used = new Set<string>();
    const resolved = await Promise.all(
      rows.map((row) =>
        resolver
          .resolve(row.repoUrl, row.skill)
          .then((upstream) => ({ row, upstream }))
          .catch((err: unknown) => {
            if (err instanceof GhError && err.kind === "no-access") {
              return { row, upstream: null };
            }
            throw err;
          }),
      ),
    );
    for (const { row, upstream } of resolved) {
      if (!upstream) continue;
      const parsed = githubRepoFromUrl(row.repoUrl);
      if (!parsed || !isSafeSkillName(row.skill)) continue;
      let key = `${row.vendor || parsed.owner}--${row.skill}`
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, "-")
        .replace(/^-+|-+$/g, "");
      if (!key || used.has(key)) key = `${key || "skill"}-${row.rank}`;
      used.add(key);
      const folderUrl = `https://${upstream.host}/${upstream.owner}/${upstream.repo}/tree/${upstream.branch}/${upstream.path}`;
      const files = upstream.files.map((f) => ({ path: f.path, size: f.size }));
      const skill: CatalogSkill = {
        id: `${def.id}/${key}`,
        sourceId: def.id,
        sourceLabel: def.label,
        name: row.skill,
        description:
          row.description.trim() ||
          `Ranked #${row.rank} in Best Skills${row.vendor ? ` by ${row.vendor}` : ""}.`,
        category: normalizeCategory(row.category),
        rawCategory: row.category || null,
        lifecycle: null,
        risk: null,
        audience: null,
        owner: row.vendor || null,
        tags: [`#${row.rank}`, row.vendor].filter(Boolean),
        version: null,
        trust: "none",
        needsHarness: false,
        alwaysOn: false,
        userInvokedOnly: false,
        requiresCli: null,
        triggers: [],
        reviews: [],
        allowedTools: null,
        fileCount: files.length,
        sizeBytes: files.reduce((sum, f) => sum + f.size, 0),
        folderUrl,
      };
      next[key] = {
        key: upstream.branch,
        skill,
        body: "",
        files,
        upstream,
      };
    }
    return {
      status: Object.keys(next).length === 0 ? "empty" : "ok",
      branch: "main",
      skills: next,
    };
  }

  private async refreshSource(def: SkillSourceDef): Promise<CachedSource> {
    if (def.kind === "best-skills") return this.refreshBestSkills(def);
    const gh = this.opts.ghFor(def.host);
    const branch =
      def.branch ??
      (
        await gh.rest<{ default_branch: string }>(
          `repos/${def.owner}/${def.repo}`,
        )
      ).default_branch;
    const tree = await gh.rest<{ tree: TreeEntry[] }>(
      `repos/${def.owner}/${def.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    );
    const prefix = `${def.skillsPath}/`;
    const byName = new Map<string, TreeEntry[]>();
    for (const entry of tree.tree) {
      if (entry.type !== "blob" || !entry.path.startsWith(prefix)) continue;
      const rest = entry.path.slice(prefix.length);
      const slash = rest.indexOf("/");
      if (slash <= 0) continue;
      const name = rest.slice(0, slash);
      if (!isSafeSkillName(name)) continue;
      const list = byName.get(name) ?? [];
      list.push(entry);
      byName.set(name, list);
    }

    const previous = this.cache.sources[def.id]?.skills ?? {};
    const next: Record<string, CachedSkill> = {};
    const stale: Array<{ name: string; key: string; files: TreeEntry[] }> = [];
    for (const [name, files] of byName) {
      const rel = (e: TreeEntry) =>
        e.path.slice(prefix.length + name.length + 1);
      const skillMd = files.find((e) => rel(e) === "SKILL.md");
      if (!skillMd) continue;
      const key = [
        skillMd.sha,
        ...SIDE_FILES.map((f) => files.find((e) => rel(e) === f)?.sha ?? ""),
      ].join(":");
      const fileList = files
        .map((e) => ({ path: rel(e), size: e.size ?? 0 }))
        .sort(byFilePath);
      const old = previous[name];
      if (old && old.key === key) {
        const sizeBytes = fileList.reduce((s, f) => s + f.size, 0);
        next[name] = {
          ...old,
          files: fileList,
          skill: { ...old.skill, fileCount: fileList.length, sizeBytes },
        };
      } else {
        stale.push({ name, key, files });
      }
    }

    const batches: (typeof stale)[] = [];
    for (let i = 0; i < stale.length; i += SKILLS_PER_QUERY)
      batches.push(stale.slice(i, i + SKILLS_PER_QUERY));
    await forEachLimited(batches, QUERY_CONCURRENCY, async (batch) => {
      const aliases = batch
        .flatMap((s, j) => {
          const has = (f: string) =>
            s.files.some((e) => e.path === `${prefix}${s.name}/${f}`);
          const obj = (alias: string, file: string) =>
            `${alias}: object(expression: ${gqlString(`${branch}:${prefix}${s.name}/${file}`)}) { ... on Blob { text } }`;
          return [
            obj(`s${j}`, "SKILL.md"),
            ...(has("metadata.json") ? [obj(`m${j}`, "metadata.json")] : []),
          ];
        })
        .join(" ");
      const data = await gh.graphql<{
        repository: Record<string, { text: string | null } | null>;
      }>(
        `query { repository(owner: ${gqlString(def.owner)}, name: ${gqlString(def.repo)}) { ${aliases} } }`,
      );
      batch.forEach((s, j) => {
        const skillMd = data.repository[`s${j}`]?.text;
        if (typeof skillMd !== "string") return;
        const fileList = s.files
          .map((e) => ({
            path: e.path.slice(prefix.length + s.name.length + 1),
            size: e.size ?? 0,
          }))
          .sort(byFilePath);
        next[s.name] = {
          key: s.key,
          body: parseSkillMarkdown(skillMd).body,
          files: fileList,
          skill: withSourceTrust(
            def,
            buildCatalogSkill({
              source: def,
              name: s.name,
              skillMd,
              metadataJson: data.repository[`m${j}`]?.text ?? undefined,
              fileCount: fileList.length,
              sizeBytes: fileList.reduce((sum, f) => sum + f.size, 0),
              folderUrl: `https://${def.host}/${def.owner}/${def.repo}/tree/${branch}/${prefix}${s.name}`,
            }),
          ),
        };
      });
    });
    return {
      status: Object.keys(next).length === 0 ? "empty" : "ok",
      branch,
      skills: next,
    };
  }

  private readCache(): CatalogCache {
    try {
      const parsed = JSON.parse(
        fs.readFileSync(this.opts.cacheFile, "utf8"),
      ) as CatalogCache;
      if (
        parsed.schema === CACHE_SCHEMA &&
        typeof parsed.sources === "object" &&
        parsed.sources !== null
      ) {
        return parsed;
      }
    } catch {
      /* no cache yet, or unreadable: start empty */
    }
    return { schema: CACHE_SCHEMA, fetchedAt: null, sources: {} };
  }

  private writeCache(): void {
    fs.mkdirSync(path.dirname(this.opts.cacheFile), { recursive: true });
    const tmp = `${this.opts.cacheFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.cache));
    fs.renameSync(tmp, this.opts.cacheFile);
  }
}

function probeFailure(
  err: unknown,
  def: SkillSourceDef,
  fail: (
    reason: Extract<ProbeSourceResult, { ok: false }>["reason"],
    message: string,
  ) => ProbeSourceResult,
): ProbeSourceResult {
  const kind = err instanceof GhError ? err.kind : "failed";
  if (kind === "not-installed") {
    return fail(
      "not-installed",
      "The GitHub CLI (gh) isn't installed. Install it from https://cli.github.com/ and refresh.",
    );
  }
  if (kind === "signed-out") {
    return fail(
      "signed-out",
      `Sign in to ${def.host} first: run \`gh auth login --hostname ${def.host}\`.`,
    );
  }
  if (kind === "no-access") {
    return fail(
      "no-access",
      `Can't find ${def.owner}/${def.repo} on ${def.host}, or you don't have access.`,
    );
  }
  if (kind === "offline") {
    return fail(
      "offline",
      `Can't reach ${def.host}. Check the network and try again.`,
    );
  }
  return fail("failed", err instanceof Error ? err.message : String(err));
}
