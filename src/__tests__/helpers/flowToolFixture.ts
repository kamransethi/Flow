/**
 * Fixture for the flow_* tool tests (spec 140): a temp workspace of notes plus
 * the graph.json / search.json the Flow extension would have indexed for it,
 * written under FLOW_STORAGE_ROOT_OVERRIDE so both the in-process LM tools and
 * the spawned MCP server read the same data.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  getWorkspaceStorageDir,
  resolveGraphJsonPath,
  resolveSearchJsonPath,
} from "../../core/graph/storagePaths";
import type { GraphSnapshot } from "../../core/graph/types";
import { editorContextPath } from "../../core/graph/editorContext";

export interface ToolFixture {
  /** Workspace root (a real, realpath'd temp dir). */
  ws: string;
  /** Storage root override (graph.json, search.json, editor-context.json live below it). */
  storageRoot: string;
  /** Dir holding `ws`'s editor-context.json (machine-local state, spec 153 B5). */
  flowDir: string;
  /** Read a workspace file. */
  read(rel: string): string;
  exists(rel: string): boolean;
  /** Snapshot of every file in the workspace: rel path to content. */
  snapshot(): Record<string, string>;
  cleanup(): void;
}

export const NOTES: Record<string, string> = {
  "roadmap.md":
    "---\ntitle: Roadmap\ntags: [plan]\n---\n# Roadmap\n\nSee [[q3-plan]] and [[okrs]].\n\nAlso [[okrs]] again.\n",
  "okrs.md": "# OKRs\n\nBack to [[roadmap]].\n",
  "team-sync.md": "# Team sync\n\nNotes on [[roadmap]].\n",
  "lonely.md": "# Lonely\n\nNobody links here.\n",
};

function emptyDoc(title: string): GraphSnapshot["documents"][string] {
  return {
    title,
    hash: title,
    indexed: "2026-11-01T00:00:00Z",
    tags: [],
    properties: {},
    outgoing: [],
    incoming: [],
  };
}

export function buildGraph(ws: string): GraphSnapshot {
  const documents: GraphSnapshot["documents"] = {
    "roadmap.md": {
      ...emptyDoc("Roadmap"),
      tags: ["plan"],
      outgoing: [
        { to: null, target: "q3-plan", text: "q3-plan", line: 6 },
        { to: "okrs.md", target: "okrs", text: "okrs", line: 6 },
        { to: "okrs.md", target: "okrs", text: "okrs", line: 8 },
      ],
      incoming: [
        { from: "okrs.md", text: "roadmap", line: 3 },
        { from: "team-sync.md", text: "roadmap", line: 3 },
      ],
    },
    "okrs.md": {
      ...emptyDoc("OKRs"),
      outgoing: [
        { to: "roadmap.md", target: "roadmap", text: "roadmap", line: 3 },
      ],
      incoming: [{ from: "roadmap.md", text: "okrs", line: 6 }],
    },
    "team-sync.md": {
      ...emptyDoc("Team sync"),
      outgoing: [
        { to: "roadmap.md", target: "roadmap", text: "roadmap", line: 3 },
      ],
    },
    "lonely.md": emptyDoc("Lonely"),
  };
  return {
    meta: {
      version: 8,
      generator: "test",
      workspace: ws,
      generated: "2026-11-01T00:00:00Z",
      documentCount: 4,
      linkCount: 4,
      brokenLinkCount: 1,
      tagCount: 1,
      orphanCount: 1,
    },
    documents,
    tagIndex: { plan: ["roadmap.md"] },
    orphans: ["lonely.md"],
    brokenLinks: [
      {
        from: "roadmap.md",
        target: "q3-plan",
        line: 6,
        text: "q3-plan",
        reason: "unresolved-wikilink",
        linkType: "wikilink",
      },
    ],
  };
}

function walk(dir: string, base: string, out: Record<string, string>): void {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, base, out);
    else out[path.relative(base, abs)] = fs.readFileSync(abs, "utf8");
  }
}

export interface ToolFixtureOptions {
  /** Write graph.json/search.json (default true); false simulates an unindexed workspace. */
  writeGraph?: boolean;
}

export function createToolFixture(
  notes: Record<string, string> = NOTES,
  options: ToolFixtureOptions = {},
): ToolFixture {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "flow-tools-")),
  );
  const ws = path.join(root, "vault");
  const storageRoot = path.join(root, "storage");
  fs.mkdirSync(ws, { recursive: true });
  fs.mkdirSync(storageRoot, { recursive: true });
  for (const [rel, body] of Object.entries(notes)) {
    const abs = path.join(ws, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, body);
  }
  const previous = process.env.FLOW_STORAGE_ROOT_OVERRIDE;
  process.env.FLOW_STORAGE_ROOT_OVERRIDE = storageRoot;
  fs.mkdirSync(getWorkspaceStorageDir(ws), { recursive: true });
  if (options.writeGraph !== false) {
    fs.writeFileSync(resolveGraphJsonPath(ws), JSON.stringify(buildGraph(ws)));
    fs.writeFileSync(
      resolveSearchJsonPath(ws),
      JSON.stringify({
        version: 3,
        documents: Object.fromEntries(
          Object.entries(notes).map(([k, v]) => [k, { body: v }]),
        ),
      }),
    );
  }
  return {
    ws,
    storageRoot,
    flowDir: path.dirname(editorContextPath(ws)),
    read: (rel) => fs.readFileSync(path.join(ws, rel), "utf8"),
    exists: (rel) => fs.existsSync(path.join(ws, rel)),
    snapshot: () => {
      const out: Record<string, string> = {};
      walk(ws, ws, out);
      return out;
    },
    cleanup: () => {
      if (previous === undefined) delete process.env.FLOW_STORAGE_ROOT_OVERRIDE;
      else process.env.FLOW_STORAGE_ROOT_OVERRIDE = previous;
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}
