/** @jest-environment node */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { queryReviewComments } from "../../../core/graph";
import type { GraphSnapshot } from "../../../core/graph";

function emptyDoc(title: string): GraphSnapshot["documents"][string] {
  return {
    title,
    hash: title,
    indexed: "2026-12-22T00:00:00Z",
    tags: [],
    properties: {},
    outgoing: [],
    incoming: [],
  };
}

function makeGraph(paths: string[]): GraphSnapshot {
  return {
    meta: {
      version: 8,
      generator: "test",
      workspace: "/ws",
      generated: "2026-12-22T00:00:00Z",
      documentCount: paths.length,
      linkCount: 0,
      brokenLinkCount: 0,
      tagCount: 0,
      orphanCount: paths.length,
    },
    documents: Object.fromEntries(
      paths.map((p) => [p, emptyDoc(path.basename(p, ".md"))]),
    ),
    tagIndex: {},
    orphans: paths,
    brokenLinks: [],
  };
}

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "flow-review-q-"));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function write(rel: string, content: string): void {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
}

describe("queryReviewComments", () => {
  it("returns comments in document order with ids, kinds, lines, raw and context", () => {
    write(
      "docs/plan.md",
      [
        "# Plan",
        "",
        "The release ships on March 3. %% Dana: Confirm the rollout date with infra. %%",
        "",
        "%% Priya: This table needs a source for the latency numbers. %%",
        "",
        "| Region | Latency |",
      ].join("\n"),
    );
    const result = queryReviewComments(makeGraph(["docs/plan.md"]), {
      doc: "plan.md",
      workspace: root,
    }) as {
      file: string;
      total: number;
      comments: Array<Record<string, unknown>>;
    };
    expect(result.file).toBe("docs/plan.md");
    expect(result.total).toBe(2);
    expect(result.comments[0]).toMatchObject({
      id: "R1",
      kind: "inline",
      line: 3,
      author: "Dana",
      text: "Confirm the rollout date with infra.",
      raw: "%% Dana: Confirm the rollout date with infra. %%",
    });
    expect(result.comments[0].context).toContain(
      "The release ships on March 3.",
    );
    expect(result.comments[1]).toMatchObject({
      id: "R2",
      kind: "block",
      line: 5,
      author: "Priya",
    });
    expect(result.comments[1].context).toContain(
      "The release ships on March 3.",
    );
  });

  it("pages with limit/offset while total counts every comment", () => {
    write("note.md", "%% A: one %%\n\n%% B: two %%\n\n%% C: three %%\n");
    const graph = makeGraph(["note.md"]);
    const page = queryReviewComments(graph, {
      doc: "note.md",
      workspace: root,
      limit: 1,
      offset: 1,
    }) as { total: number; comments: Array<{ id: string; author: string }> };
    expect(page.total).toBe(3);
    expect(page.comments.map((c) => c.id)).toEqual(["R2"]);
    expect(page.comments[0].author).toBe("B");
  });

  it("returns found:false with the file key for a missing doc", () => {
    const result = queryReviewComments(makeGraph(["a.md"]), {
      doc: "nope.md",
      workspace: root,
    });
    expect(result).toMatchObject({ found: false, file: "nope.md" });
    expect(result).not.toHaveProperty("doc");
  });

  it("reports ambiguous docs with matches and the file key", () => {
    const graph = makeGraph(["a/note.md", "b/note.md"]);
    const result = queryReviewComments(graph, {
      doc: "note.md",
      workspace: root,
    });
    expect(result).toMatchObject({
      found: false,
      ambiguous: true,
      file: "note.md",
      matches: ["a/note.md", "b/note.md"],
    });
  });

  it("reads current bytes from disk", () => {
    write("note.md", "%% A: before %%\n");
    const graph = makeGraph(["note.md"]);
    write("note.md", "%% A: after %%\n");
    const result = queryReviewComments(graph, {
      doc: "note.md",
      workspace: root,
    }) as { comments: Array<{ text: string }> };
    expect(result.comments[0].text).toBe("after");
  });
});
