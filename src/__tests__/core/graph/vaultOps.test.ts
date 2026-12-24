/** @jest-environment node */
/**
 * Shared engine operations used by the CLI (ADR 0023): unlinked/docs
 * suggestions and the idempotent link write plan.
 */
import { describe, expect, it, afterEach } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import type { GraphSnapshot } from "../../../core/graph/types";
import { findUnlinkedDocs, getLinkSuggestions } from "../../../core/graph";
import {
  linkNote,
  resolveNoteDocumentPath,
} from "../../../core/graph/writeTools";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0))
    fs.rmSync(d, { recursive: true, force: true });
});

function makeWorkspace(): string {
  const ws = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "flow-ops-")),
  );
  dirs.push(ws);
  fs.mkdirSync(path.join(ws, "projects"), { recursive: true });
  fs.writeFileSync(
    path.join(ws, "projects", "roadmap.md"),
    "---\ntitle: Roadmap\ntags: [plan]\n---\n# Roadmap\n\n## Related\n\n- [[MOC]]\n",
  );
  fs.writeFileSync(
    path.join(ws, "notes.md"),
    "---\ntitle: Meeting Notes\ntags: [plan]\n---\n# Meeting Notes\n\nBody.\n",
  );
  fs.writeFileSync(path.join(ws, "lone.md"), "# Lone\n");
  return ws;
}

function makeGraph(ws: string): GraphSnapshot {
  const base = {
    hash: "h",
    indexed: "2026-01-01T00:00:00Z",
    properties: {},
  };
  return {
    meta: {
      version: 9,
      generator: "test",
      workspace: ws,
      generated: "2026-01-01T00:00:00Z",
      documentCount: 3,
      linkCount: 1,
      brokenLinkCount: 0,
      tagCount: 1,
      orphanCount: 1,
    },
    documents: {
      "projects/roadmap.md": {
        ...base,
        title: "Roadmap",
        tags: ["plan"],
        outgoing: [{ to: "notes.md", target: "notes", text: "notes", line: 3 }],
        incoming: [],
      },
      "notes.md": {
        ...base,
        title: "Meeting Notes",
        tags: ["plan"],
        outgoing: [],
        incoming: [{ from: "projects/roadmap.md", text: "notes", line: 3 }],
      },
      "lone.md": {
        ...base,
        title: "Lone",
        tags: [],
        outgoing: [],
        incoming: [],
      },
    },
    tagIndex: { plan: ["notes.md", "projects/roadmap.md"] },
    orphans: ["lone.md"],
    brokenLinks: [],
  };
}

describe("shared vault operations", () => {
  it("findUnlinkedDocs includes tagged notes with no links", () => {
    const ws = makeWorkspace();
    const graph = makeGraph(ws);
    const result = findUnlinkedDocs(graph) as {
      total: number;
      results: Array<{ path: string }>;
    };
    expect(result.results.map((r) => r.path)).toEqual(["lone.md"]);
  });

  it("getLinkSuggestions ranks shared tags, excludes linked notes and pages", () => {
    const ws = makeWorkspace();
    const graph = makeGraph(ws);
    // notes.md has no neighbours; roadmap links to notes so roadmap is not
    // suggested for itself, and lone has no metadata signal.
    const result = getLinkSuggestions(graph, {
      doc: "lone",
      workspace: ws,
    }) as { candidates: unknown[] };
    expect(result.candidates).toEqual([]);
    const linked = getLinkSuggestions(graph, {
      doc: "roadmap",
      workspace: ws,
    }) as { candidates: Array<{ path: string }>; total: number };
    expect(linked.total).toBe(0);
    expect(linked.candidates).toEqual([]);

    graph.documents["projects/roadmap.md"].outgoing = [];
    graph.documents["notes.md"].incoming = [];
    const suggested = getLinkSuggestions(graph, {
      doc: "roadmap",
      workspace: ws,
    }) as {
      candidates: Array<{ path: string; reasons: string[] }>;
      total: number;
    };
    expect(suggested.total).toBe(1);
    expect(suggested.candidates[0].path).toBe("notes.md");
    expect(suggested.candidates[0].reasons.join(" ")).toContain("#plan");

    const page = getLinkSuggestions(graph, {
      doc: "roadmap",
      workspace: ws,
      limit: 1,
      offset: 1,
    }) as { candidates: unknown[]; total: number };
    expect(page.total).toBe(1);
    expect(page.candidates).toEqual([]);
  });

  it("getLinkSuggestions reports ambiguous notes with matches", () => {
    const ws = makeWorkspace();
    const graph = makeGraph(ws);
    graph.documents["other/notes.md"] = {
      ...graph.documents["notes.md"],
      title: "Other Notes",
      outgoing: [],
      incoming: [],
    };
    const result = getLinkSuggestions(graph, {
      doc: "notes",
      workspace: ws,
    }) as {
      found: boolean;
      ambiguous?: boolean;
      matches?: string[];
      message?: string;
      candidates: unknown[];
    };
    expect(result).toMatchObject({
      found: false,
      ambiguous: true,
      candidates: [],
    });
    expect(result.matches).toEqual(
      expect.arrayContaining(["notes.md", "other/notes.md"]),
    );
    expect(result.message).toMatch(/Multiple docs match/);
  });

  it("resolves bare note names and dry-runs linkNote without writing", () => {
    const ws = makeWorkspace();
    const graph = makeGraph(ws);
    graph.documents["projects/roadmap.md"].outgoing = [];
    graph.documents["notes.md"].incoming = [];
    expect(resolveNoteDocumentPath(graph, ws, "roadmap")).toBe(
      "projects/roadmap.md",
    );
    const before = fs.readFileSync(
      path.join(ws, "projects", "roadmap.md"),
      "utf8",
    );
    const dry = linkNote(
      ws,
      graph,
      { source: "roadmap", target: "notes", alias: "weekly" },
      { dryRun: true },
    );
    expect(dry).toMatchObject({ changed: true, dryRun: true });
    expect(dry.preview).toContain("- [[notes|weekly]]");
    expect(
      fs.readFileSync(path.join(ws, "projects", "roadmap.md"), "utf8"),
    ).toBe(before);
  });

  it("writes the link once under Related and formats heading then alias", () => {
    const ws = makeWorkspace();
    const graph = makeGraph(ws);
    graph.documents["projects/roadmap.md"].outgoing = [];
    graph.documents["notes.md"].incoming = [];
    const first = linkNote(ws, graph, {
      source: "roadmap",
      target: "notes",
      heading: "Meeting Notes",
      alias: "weekly",
    });
    expect(first.changed).toBe(true);
    const after = fs.readFileSync(
      path.join(ws, "projects", "roadmap.md"),
      "utf8",
    );
    expect(after).toContain("- [[notes#Meeting Notes|weekly]]");
    // Once the graph knows the edge, a second call is a no-op.
    graph.documents["projects/roadmap.md"].outgoing.push({
      to: "notes.md",
      target: "notes",
      text: "notes",
      line: 9,
    });
    const second = linkNote(ws, graph, {
      source: "roadmap",
      target: "notes",
    });
    expect(second.changed).toBe(false);
  });

  it("refuses missing targets and paths outside the workspace", () => {
    const ws = makeWorkspace();
    const graph = makeGraph(ws);
    expect(() =>
      linkNote(ws, graph, { source: "roadmap", target: "missing" }),
    ).toThrow("was not found in the indexed vault");
    expect(() =>
      linkNote(ws, graph, {
        source: "../outside.md",
        target: "notes",
      }),
    ).toThrow("outside the workspace");
    fs.writeFileSync(path.join(ws, "data.json"), "{}");
    expect(() =>
      linkNote(ws, graph, { source: "data.json", target: "notes" }),
    ).toThrow("must be a Markdown note");
    fs.writeFileSync(path.join(ws, "Makefile"), "all:\n");
    expect(() =>
      linkNote(ws, graph, { source: "Makefile", target: "notes" }),
    ).toThrow("must be a Markdown note");
  });

  it("rejects wikilink syntax in aliases and headings", () => {
    const ws = makeWorkspace();
    const graph = makeGraph(ws);
    graph.documents["projects/roadmap.md"].outgoing = [];
    graph.documents["notes.md"].incoming = [];
    for (const bad of [
      { alias: "A|B" },
      { alias: "A]] B" },
      { heading: "Sec #1" },
      { heading: "Sec|1" },
    ]) {
      expect(() =>
        linkNote(ws, graph, {
          source: "roadmap",
          target: "notes",
          ...bad,
        }),
      ).toThrow(/must not contain/);
    }
  });

  it("separates a new Related bullet from a paragraph and the next heading", () => {
    const ws = makeWorkspace();
    const graph = makeGraph(ws);
    const sourcePath = path.join(ws, "projects", "roadmap.md");
    fs.writeFileSync(
      sourcePath,
      "# Roadmap\n\n## Related\n\nParagraph.\n\n## Next\n",
    );
    graph.documents["projects/roadmap.md"].outgoing = [];
    graph.documents["notes.md"].incoming = [];
    linkNote(ws, graph, { source: "roadmap", target: "notes" });
    expect(fs.readFileSync(sourcePath, "utf8")).toBe(
      "# Roadmap\n\n## Related\n\nParagraph.\n\n- [[notes]]\n\n## Next\n",
    );

    fs.writeFileSync(sourcePath, "# Roadmap\n\n## Related\n\n## Next\n");
    linkNote(ws, graph, { source: "roadmap", target: "notes" });
    expect(fs.readFileSync(sourcePath, "utf8")).toBe(
      "# Roadmap\n\n## Related\n\n- [[notes]]\n\n## Next\n",
    );
  });
});
