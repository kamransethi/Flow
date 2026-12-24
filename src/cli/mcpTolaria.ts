/**
 * Tolaria-compatible MCP tools (spec 217): same names and core contracts as
 * Tolaria's MCP server (search_notes, get_vault_context, list_vaults,
 * attach_vault, get_note, create_note, update_note, append_to_note), backed by
 * the Flow CLI/engine and returning Flow's richer fields on top.
 */

import * as fs from "fs";
import * as path from "path";
import * as yaml from "js-yaml";
import { getCliStorageRoot } from "../core/graph/storagePaths";
import { ensureIndexed, readVaultState } from "./vaultCache";
import { readWorkspaceSettings } from "./workspace";
import {
  pickString,
  requireString,
  runCliCapture,
  textResult,
  type McpCallContext,
  type McpProp,
  type McpToolResult,
  type McpToolSpec,
} from "./mcpTypes";

const VAULT: McpProp = {
  type: "string",
  description:
    "Target vault root (Tolaria's vaultPath; workspace is an alias).",
};

function workspaceArg(args: Record<string, unknown>): string | undefined {
  return pickString(args, "vaultPath", "workspace");
}

function realDir(candidate: string): string {
  const abs = path.resolve(candidate);
  try {
    const real = fs.realpathSync(abs);
    if (!fs.statSync(real).isDirectory()) {
      throw new Error("not a directory");
    }
    return real;
  } catch {
    throw new Error(
      `Vault folder does not exist or is not a directory: ${abs}`,
    );
  }
}

function allowedVaultPaths(ctx: McpCallContext): Set<string> {
  const allowed = new Set<string>();
  const add = (p: string) => {
    try {
      allowed.add(fs.realpathSync(p));
    } catch {
      allowed.add(path.resolve(p));
    }
  };
  add(ctx.cwd);
  for (const vault of ctx.activeVaults) add(vault);
  const envPath = ctx.env.FLOW_WORKSPACE_PATH?.trim();
  if (envPath) add(path.resolve(ctx.cwd, envPath));
  return allowed;
}

function resolveWorkspace(
  args: Record<string, unknown>,
  ctx: McpCallContext,
): string {
  const explicit = workspaceArg(args);
  if (explicit) {
    const real = realDir(path.resolve(ctx.cwd, explicit));
    if (!allowedVaultPaths(ctx).has(real)) {
      throw new Error(
        `Vault is not active in this MCP session: ${real}. Call attach_vault first or omit vaultPath.`,
      );
    }
    return real;
  }
  if (ctx.activeVaults.size === 1) return [...ctx.activeVaults][0];
  if (ctx.activeVaults.size > 1) {
    throw new Error(
      "Multiple vaults are attached; pass vaultPath (or workspace).",
    );
  }
  const envPath = ctx.env.FLOW_WORKSPACE_PATH?.trim();
  return realDir(envPath ? path.resolve(ctx.cwd, envPath) : ctx.cwd);
}

function workspaceFlags(workspace: string): string[] {
  return [`--workspace=${workspace}`];
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function failure(code: number, out: string, err: string): McpToolResult | null {
  if (code === 0) return null;
  return textResult(out.trim() || err.trim() || "Command failed", true);
}

function isInside(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return (
    rel !== "" &&
    rel !== ".." &&
    !rel.startsWith(`..${path.sep}`) &&
    !rel.startsWith("../") &&
    !path.isAbsolute(rel)
  );
}

function parseNote(raw: string): {
  frontmatter: Record<string, unknown>;
  content: string;
} {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(
    raw,
  );
  if (!match) return { frontmatter: {}, content: raw.trim() };
  let frontmatter: Record<string, unknown> = {};
  try {
    const loaded = yaml.load(match[1]);
    if (loaded && typeof loaded === "object" && !Array.isArray(loaded)) {
      frontmatter = loaded as Record<string, unknown>;
    }
  } catch {
    frontmatter = {};
  }
  return { frontmatter, content: match[2].trim() };
}

async function vaultContext(
  workspace: string,
  ctx: McpCallContext,
): Promise<Record<string, unknown>> {
  const settings = readWorkspaceSettings(workspace);
  const storageRoot = ctx.storageRoot ?? getCliStorageRoot();
  await ensureIndexed(workspace, settings, storageRoot);
  const { graph } = readVaultState(workspace, storageRoot);
  const types = new Set<string>();
  const folders = new Set<string>();
  const notes: Array<{
    path: string;
    title: string;
    type: string | null;
    mtime: number;
  }> = [];
  for (const [rel, doc] of Object.entries(graph.documents)) {
    if (!/\.(md|markdown)$/i.test(rel)) continue;
    const base = path.basename(rel).toLowerCase();
    if (base === "agents.md" || base === "claude.md") continue;
    const properties = doc.properties ?? {};
    const type =
      typeof properties.type === "string"
        ? properties.type
        : typeof properties.is_a === "string"
          ? properties.is_a
          : null;
    if (type) types.add(type);
    const top = rel.includes("/") ? rel.slice(0, rel.indexOf("/")) : null;
    if (top) folders.add(top);
    let mtime: number;
    try {
      mtime = fs.statSync(path.join(workspace, rel)).mtimeMs;
    } catch {
      mtime = 0;
    }
    notes.push({
      path: rel,
      title: doc.title || path.basename(rel, path.extname(rel)),
      type,
      mtime,
    });
  }
  const configFiles = ["AGENTS.md", "CLAUDE.md", ".cursorrules"].filter(
    (name) => fs.existsSync(path.join(workspace, name)),
  );
  return {
    types: [...types].sort(),
    noteCount: notes.length,
    folders: [...folders].sort(),
    recentNotes: notes
      .sort((a, b) => b.mtime - a.mtime)
      .slice(0, 20)
      .map(({ path: p, title, type }) => ({ path: p, title, type })),
    configFiles,
    vaultPath: workspace,
  };
}

function agentInstructions(workspace: string): {
  path: string;
  content: string;
} | null {
  const file = path.join(workspace, "AGENTS.md");
  try {
    return { path: file, content: fs.readFileSync(file, "utf8") };
  } catch {
    return null;
  }
}

const countLimit = (
  args: Record<string, unknown>,
  fallback: number,
  key = "limit",
): number => {
  const value = args[key];
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

function resultJson(value: unknown): McpToolResult {
  return textResult(JSON.stringify(value, null, 2));
}

const updateCommon: Record<string, McpProp> = {
  path: { type: "string", description: "Relative note path inside the vault." },
  content: { type: "string", description: "Full Markdown content." },
  expectedMtime: {
    type: "number",
    description: "Optional on-disk mtimeMs from get_note.",
  },
  dry_run: { type: "boolean", description: "Preview without writing." },
  vaultPath: VAULT,
  workspace: VAULT,
};

async function writeNote(
  command: "update-note" | "append-note",
  args: Record<string, unknown>,
  ctx: McpCallContext,
): Promise<McpToolResult> {
  const notePath = requireString(args, "path", "note");
  const content = requireString(args, "content");
  const workspace = resolveWorkspace(args, ctx);
  const expected = pickString(args, "expectedMtime", "expected_mtime");
  const flags = [
    `--content=${content}`,
    ...(expected !== undefined ? [`--expected-mtime=${expected}`] : []),
    ...(args.dry_run === true ? ["--dry-run"] : []),
  ];
  const result = await runCliCapture(
    [command, ...flags, ...workspaceFlags(workspace), "--json", "--", notePath],
    ctx,
  );
  const bad = failure(result.code, result.out, result.err);
  if (bad) return bad;
  const body = parseJsonObject(result.out);
  if (!body) return textResult(result.out || "No result", true);
  const file = typeof body.file === "string" ? body.file : notePath;
  return resultJson({
    path: file,
    absolutePath: path.resolve(workspace, file),
    vaultPath: workspace,
    mtimeMs: body.mtimeMs,
    changed: body.changed,
    summary: body.summary,
  });
}

export const TOLARIA_TOOLS: McpToolSpec[] = [
  {
    name: "search_notes",
    description:
      "Full-text search across vault notes by title or content. Returns matching paths, titles, and snippets.",
    properties: {
      query: { type: "string", description: "Search query string." },
      limit: {
        type: "number",
        description: "Maximum number of results (default: 10).",
      },
      vaultPath: VAULT,
      workspace: VAULT,
    },
    required: ["query"],
    run: async (args, ctx) => {
      const query = requireString(args, "query");
      const workspace = resolveWorkspace(args, ctx);
      const limit = countLimit(args, 10);
      const result = await runCliCapture(
        [
          "search",
          `--limit=${limit}`,
          ...workspaceFlags(workspace),
          "--json",
          "--",
          query,
        ],
        ctx,
      );
      const bad = failure(result.code, result.out, result.err);
      if (bad) return bad;
      const body = parseJsonObject(result.out);
      const rows = Array.isArray(body?.results)
        ? (body.results as Array<Record<string, unknown>>)
        : [];
      if (rows.length === 0) return textResult("No matching notes found.");
      const label = path.basename(workspace) || workspace;
      const text = rows
        .map((row) => {
          const p = typeof row.path === "string" ? row.path : "";
          const title =
            typeof row.title === "string" && row.title
              ? row.title
              : path.basename(p, path.extname(p));
          const snippet = typeof row.snippet === "string" ? row.snippet : "";
          return `**${title}** (${label} / ${p})\n${snippet}`;
        })
        .join("\n\n");
      return textResult(text);
    },
  },
  {
    name: "get_vault_context",
    description:
      "Get vault orientation for the active Flow vaults: note types, AGENTS.md instructions, note count, folders, and recent notes.",
    properties: { vaultPath: VAULT, workspace: VAULT },
    required: [],
    run: async (args, ctx) => {
      const workspace = resolveWorkspace(args, ctx);
      return resultJson({
        ...(await vaultContext(workspace, ctx)),
        agentInstructions: agentInstructions(workspace),
      });
    },
  },
  {
    name: "list_vaults",
    description:
      "List the current active Flow vaults available to MCP tools, including whether each vault has AGENTS.md instructions.",
    properties: {},
    required: [],
    run: async (_args, ctx) => {
      const paths =
        ctx.activeVaults.size > 0
          ? [...ctx.activeVaults]
          : [
              (() => {
                try {
                  return fs.realpathSync(ctx.cwd);
                } catch {
                  return path.resolve(ctx.cwd);
                }
              })(),
            ];
      const vaults = paths.map((vault) => {
        const instructions = path.join(vault, "AGENTS.md");
        const has = fs.existsSync(instructions);
        return {
          path: vault,
          label: path.basename(vault) || vault,
          agentInstructionsPath: has ? instructions : null,
          hasAgentInstructions: has,
        };
      });
      return resultJson({ vaults });
    },
  },
  {
    name: "attach_vault",
    description:
      "Register an existing local folder as a mounted vault for this MCP session (session only; does not change the active vault or initialize Git).",
    properties: {
      path: {
        type: "string",
        description:
          "Absolute path (or cwd-relative path) to an existing local folder.",
      },
      label: { type: "string", description: "Optional display label." },
    },
    required: ["path"],
    run: async (args, ctx) => {
      const rawPath = requireString(args, "path");
      let real: string;
      try {
        real = realDir(path.resolve(ctx.cwd, rawPath));
      } catch (err) {
        return textResult(
          err instanceof Error ? err.message : String(err),
          true,
        );
      }
      if (path.parse(real).root === real) {
        return textResult(
          `Refusing to attach a filesystem root: ${real}`,
          true,
        );
      }
      for (const existing of ctx.activeVaults) {
        if (
          existing === real ||
          isInside(existing, real) ||
          isInside(real, existing)
        ) {
          return textResult(
            `Vault is already attached or nested with ${existing}; refusing to attach ${real}.`,
            true,
          );
        }
      }
      ctx.activeVaults.add(real);
      const label =
        typeof args.label === "string" && args.label.trim()
          ? args.label.trim()
          : path.basename(real);
      return resultJson({ path: real, label });
    },
  },
  {
    name: "get_note",
    description:
      "Read a note with parsed YAML frontmatter, markdown content, and mtimeMs for conflict-guarded edits. Returns {path, frontmatter, content, mtimeMs} plus Flow's tags/links.",
    properties: {
      path: {
        type: "string",
        description:
          'Relative path to the note (e.g. "project/my-project.md").',
      },
      vaultPath: VAULT,
      workspace: VAULT,
    },
    required: ["path"],
    run: async (args, ctx) => {
      const notePath = requireString(args, "path", "note");
      const workspace = resolveWorkspace(args, ctx);
      const doc = await runCliCapture(
        ["doc", ...workspaceFlags(workspace), "--json", "--", notePath],
        ctx,
      );
      if (doc.code !== 0) {
        return textResult(
          doc.out.trim() || doc.err.trim() || "Note not found",
          true,
        );
      }
      const body = parseJsonObject(doc.out);
      const documentInfo = body?.document as { path?: unknown } | undefined;
      if (
        !body ||
        body.found !== true ||
        typeof documentInfo?.path !== "string"
      ) {
        return textResult("Note not found", true);
      }
      const rel = documentInfo.path;
      const abs = path.resolve(workspace, rel);
      if (!isInside(path.resolve(workspace), abs)) {
        return textResult("Note path escaped the vault.", true);
      }
      let raw = typeof body.content === "string" ? body.content : "";
      if (!raw) {
        try {
          raw = fs.readFileSync(abs, "utf8");
        } catch {
          return textResult(`Cannot read ${rel}`, true);
        }
      }
      const parsed = parseNote(raw);
      return resultJson({
        path: rel,
        frontmatter: parsed.frontmatter,
        content: parsed.content,
        mtimeMs: body.mtimeMs,
        tags: body.tags,
        outgoing: body.outgoing,
        backlinks: body.backlinks,
      });
    },
  },
  {
    name: "create_note",
    description:
      "Create a new markdown note inside an active vault. Does not overwrite existing files. Use content for full markdown, or title/type for a default frontmatter and H1.",
    properties: {
      path: {
        type: "string",
        description:
          "Relative path inside the vault; must end in .md (appended when missing).",
      },
      content: {
        type: "string",
        description: "Full markdown content (frontmatter + body).",
      },
      title: {
        type: "string",
        description: "Title used when content is omitted.",
      },
      type: {
        type: "string",
        description: "Note type used when content is omitted.",
      },
      is_a: { type: "string", description: "Legacy alias for type." },
      vaultPath: VAULT,
      workspace: VAULT,
    },
    required: ["path"],
    run: async (args, ctx) => {
      const notePath = requireString(args, "path");
      const workspace = resolveWorkspace(args, ctx);
      const title =
        typeof args.title === "string" && args.title.trim()
          ? args.title.trim()
          : undefined;
      const noteType =
        typeof args.type === "string" && args.type.trim()
          ? args.type.trim()
          : typeof args.is_a === "string" && args.is_a.trim()
            ? args.is_a.trim()
            : "Note";
      const content =
        typeof args.content === "string" && args.content.length > 0
          ? args.content
          : undefined;
      const flags =
        content !== undefined
          ? [`--content=${content}`]
          : [
              `--type=${noteType}`,
              ...(title !== undefined ? [`--title=${title}`] : []),
            ];
      const result = await runCliCapture(
        [
          "new-note",
          ...flags,
          ...workspaceFlags(workspace),
          "--json",
          "--",
          notePath,
        ],
        ctx,
      );
      const bad = failure(result.code, result.out, result.err);
      if (bad) return bad;
      const body = parseJsonObject(result.out);
      if (!body) return textResult(result.out || "No result", true);
      const file = typeof body.file === "string" ? body.file : notePath;
      return resultJson({
        path: file,
        absolutePath:
          typeof body.absolutePath === "string"
            ? body.absolutePath
            : path.resolve(workspace, file),
        vaultPath: workspace,
        mtimeMs: body.mtimeMs,
      });
    },
  },
  {
    name: "update_note",
    description:
      "Replace the full content (frontmatter + body) of an existing note. Pass expectedMtime (from get_note) to fail-fast when the note changed between read and write.",
    properties: {
      ...updateCommon,
      expectedMtime: {
        type: "number",
        description: "Optional on-disk mtimeMs from get_note.",
      },
    },
    required: ["path", "content"],
    run: (args, ctx) => writeNote("update-note", args, ctx),
  },
  {
    name: "append_to_note",
    description:
      "Append markdown verbatim to the end of an existing note. Lower-risk than update_note for agents that only need to log or extend content.",
    properties: updateCommon,
    required: ["path", "content"],
    run: (args, ctx) => writeNote("append-note", args, ctx),
  },
];
