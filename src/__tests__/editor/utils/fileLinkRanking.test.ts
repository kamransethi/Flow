/**
 * Spec 173: the proximity ranker behind every file link picker. Scenarios
 * 1-5 of specs/173-file-link-picker/spec.md are encoded literally, then one
 * test per typed-query bucket (R8), the group caps and the 50k perf target.
 */

import {
  buildFileLinkGraphContext,
  folderDistance,
  listMtimeCandidates,
  rankFileLinkCandidates,
  resolveLinkTarget,
  type FileLinkGraphSource,
  type FileLinkRankInput,
  type Hop1Entry,
} from "../../../editor/utils/fileLinkRanking";

const DOC = "docs/guides/setup.md";
const FILES = [
  "docs/guides/setup.md",
  "docs/guides/setup/step1.png",
  "docs/guides/install.md",
  "docs/guides/faq.md",
  "docs/api/auth.md",
  "docs/media/flow.svg",
  "docs/archive/old-setup.md",
];

function graphHop1(): Map<string, Hop1Entry> {
  return new Map<string, Hop1Entry>([
    ["docs/api/auth.md", { count: 1, kind: "outgoing" }],
    ["docs/guides/install.md", { count: 1, kind: "backlink" }],
    ["docs/media/flow.svg", { count: 1, kind: "file" }],
  ]);
}

function input(over: Partial<FileLinkRankInput> = {}): FileLinkRankInput {
  return {
    files: FILES,
    docPath: DOC,
    mediaFolder: "docs/guides/setup",
    mediaShared: false,
    recents: [],
    hop1: graphHop1(),
    hop2: new Set(),
    linkedByDoc: new Set(["docs/api/auth.md"]),
    mtimes: new Map(),
    query: "",
    mode: "fileLink",
    ...over,
  };
}

const rows = (i: FileLinkRankInput) =>
  rankFileLinkCandidates(i).map((c) => [c.filename, c.group]);

describe("spec 173 acceptance scenarios", () => {
  it("1. empty query, nothing recent: grouped by proximity", () => {
    const out = rankFileLinkCandidates(input());
    expect(out.map((c) => [c.filename, c.group])).toEqual([
      ["step1.png", "attachments"],
      ["auth.md", "linked"],
      ["install.md", "linked"],
      ["flow.svg", "linked"],
      ["faq.md", "nearby"],
      ["old-setup.md", "workspace"],
    ]);
    expect(out.find((c) => c.filename === "auth.md")?.linked).toBe(true);
    expect(out.find((c) => c.filename === "faq.md")?.linked).toBeUndefined();
    expect(out.some((c) => c.path === DOC)).toBe(false);
  });

  it("2. a picked file is Recent on top and leaves Nearby", () => {
    const out = rows(input({ recents: ["docs/guides/faq.md"] }));
    expect(out[0]).toEqual(["faq.md", "recent"]);
    expect(out.filter(([n]) => n === "faq.md")).toHaveLength(1);
  });

  it("3. image mode, empty query: only images, attachments first", () => {
    expect(rows(input({ mode: "image" }))).toEqual([
      ["step1.png", "attachments"],
      ["flow.svg", "linked"],
    ]);
  });

  it("4. typed 'setup': name substring before path match, no groups, doc absent", () => {
    const out = rankFileLinkCandidates(input({ query: "setup" }));
    expect(out.map((c) => c.filename)).toEqual(["old-setup.md", "step1.png"]);
    expect(out.every((c) => c.group === undefined)).toBe(true);
  });

  it("5. graph not ready: Linked empty, install.md and faq.md Nearby", () => {
    const out = rows(
      input({ hop1: new Map(), hop2: new Set(), linkedByDoc: new Set() }),
    );
    expect(out.filter(([, g]) => g === "linked")).toEqual([]);
    expect(out.filter(([, g]) => g === "nearby").map(([n]) => n)).toEqual(
      expect.arrayContaining(["install.md", "faq.md"]),
    );
  });
});

describe("empty-query groups", () => {
  it("skips stale recents and caps Recent at 5", () => {
    const files = Array.from({ length: 10 }, (_, i) => `r/f${i}.md`);
    const out = rankFileLinkCandidates(
      input({
        files: [...FILES, ...files],
        recents: ["gone.md", ...files],
      }),
    );
    const recent = out.filter((c) => c.group === "recent");
    expect(recent.map((c) => c.filename)).toEqual([
      "f0.md",
      "f1.md",
      "f2.md",
      "f3.md",
      "f4.md",
    ]);
  });

  it("attachments: newest first, subfolders count, capped at 8", () => {
    const media = Array.from(
      { length: 10 },
      (_, i) => `docs/guides/setup/sub/m${i}.png`,
    );
    const mtimes = new Map(media.map((p, i) => [p, i]));
    const out = rankFileLinkCandidates(
      input({ files: [...FILES, ...media], mtimes }),
    );
    const att = out.filter((c) => c.group === "attachments");
    expect(att).toHaveLength(8);
    expect(att[0].filename).toBe("m9.png");
  });

  it("shared workspace media folder: linked files first, then newest", () => {
    const files = [DOC, "media/a.png", "media/b.png", "media/c.png"];
    const out = rankFileLinkCandidates(
      input({
        files,
        mediaFolder: "media",
        mediaShared: true,
        hop1: new Map(),
        linkedByDoc: new Set(["media/a.png"]),
        mtimes: new Map([
          ["media/a.png", 1],
          ["media/b.png", 2],
          ["media/c.png", 3],
        ]),
      }),
    );
    expect(out.map((c) => c.filename)).toEqual(["a.png", "c.png", "b.png"]);
  });

  it("linked: more connecting links first, then name", () => {
    const out = rankFileLinkCandidates(
      input({
        hop1: new Map<string, Hop1Entry>([
          ["docs/api/auth.md", { count: 1, kind: "outgoing" }],
          ["docs/archive/old-setup.md", { count: 3, kind: "outgoing" }],
        ]),
      }),
    );
    const linked = out.filter((c) => c.group === "linked");
    expect(linked.map((c) => c.filename)).toEqual(["old-setup.md", "auth.md"]);
  });

  it("nearby: distance 0, then 1, then hop-2; newest first within a distance", () => {
    const files = [
      "a/b/doc.md",
      "a/b/old.md",
      "a/b/new.md",
      "a/parent.md",
      "a/b/c/child.md",
      "x/y/hop2.md",
      "x/y/far.md",
    ];
    const out = rankFileLinkCandidates(
      input({
        files,
        docPath: "a/b/doc.md",
        mediaFolder: null,
        hop1: new Map(),
        hop2: new Set(["x/y/hop2.md"]),
        linkedByDoc: new Set(),
        mtimes: new Map([
          ["a/b/old.md", 1],
          ["a/b/new.md", 2],
        ]),
      }),
    );
    expect(out.map((c) => [c.filename, c.group])).toEqual([
      ["new.md", "nearby"],
      ["old.md", "nearby"],
      ["child.md", "nearby"],
      ["parent.md", "nearby"],
      ["hop2.md", "nearby"],
      ["far.md", "workspace"],
    ]);
  });

  it("caps the list at the limit", () => {
    const files = Array.from({ length: 100 }, (_, i) => `z/f${i}.md`);
    expect(rankFileLinkCandidates(input({ files }))).toHaveLength(20);
  });

  it("image filter applies before capping", () => {
    const notes = Array.from({ length: 50 }, (_, i) => `docs/guides/n${i}.md`);
    const out = rankFileLinkCandidates(
      input({
        files: [...notes, "deep/a/b/pic.JPG", "x.tiff"],
        mode: "image",
        hop1: new Map(),
        mediaFolder: null,
      }),
    );
    expect(out.map((c) => c.filename).sort()).toEqual(["pic.JPG", "x.tiff"]);
  });
});

describe("typed query buckets (R8)", () => {
  const files = [
    DOC,
    "z/notes/plan-b.md", // substring "plan"
    "z/plan.md", // exact (stem)
    "z/planner.md", // prefix
    "z/p-l-a-n.txt", // fuzzy
    "z/plan/readme.md", // path substring
  ];
  const typed = (query: string, extra: Partial<FileLinkRankInput> = {}) =>
    rankFileLinkCandidates(
      input({
        files,
        query,
        hop1: new Map(),
        linkedByDoc: new Set(),
        ...extra,
      }),
    ).map((c) => c.path);

  it("orders exact, prefix, substring, fuzzy, path", () => {
    expect(typed("plan")).toEqual([
      "z/plan.md",
      "z/planner.md",
      "z/notes/plan-b.md",
      "z/p-l-a-n.txt",
      "z/plan/readme.md",
    ]);
  });

  it("exact name with extension", () => {
    expect(typed("plan.md")[0]).toBe("z/plan.md");
  });

  it("all query words in the path", () => {
    expect(typed("plan readme")).toEqual(["z/plan/readme.md"]);
  });

  it("is case-insensitive and ignores non-matches", () => {
    expect(typed("PLANNER")).toEqual(["z/planner.md"]);
    expect(typed("qqq")).toEqual([]);
  });

  it("ties break by proximity and keep the linked flag", () => {
    const out = rankFileLinkCandidates(
      input({
        files: [DOC, "far/away/x/note.md", "docs/guides/note.md"],
        query: "note",
        hop1: new Map(),
        linkedByDoc: new Set(["far/away/x/note.md"]),
      }),
    );
    expect(out.map((c) => c.path)).toEqual([
      "docs/guides/note.md",
      "far/away/x/note.md",
    ]);
    expect(out[1].linked).toBe(true);
  });
});

describe("helpers", () => {
  it("folderDistance counts steps via the common ancestor", () => {
    expect(folderDistance("a/b/x.md", "a/b/y.md")).toBe(0);
    expect(folderDistance("a/b/x.md", "a/y.md")).toBe(1);
    expect(folderDistance("a/b/x.md", "a/b/c/y.md")).toBe(1);
    expect(folderDistance("a/b/x.md", "a/c/y.md")).toBe(2);
    expect(folderDistance("x.md", "//other/y.md")).toBeGreaterThan(1000);
  });

  it("resolveLinkTarget resolves relative hrefs and drops URLs", () => {
    expect(resolveLinkTarget("../media/flow.svg", "docs/api/auth.md")).toBe(
      "docs/media/flow.svg",
    );
    expect(resolveLinkTarget("<my file.pdf#p=2>", "a/n.md")).toBe(
      "a/my file.pdf",
    );
    expect(resolveLinkTarget("pic%20one.png?x=1", "a/n.md")).toBe(
      "a/pic one.png",
    );
    expect(resolveLinkTarget("/root.png", "a/n.md")).toBe("root.png");
    expect(resolveLinkTarget("https://x.dev/a.png", "a/n.md")).toBeNull();
    expect(resolveLinkTarget("mailto:a@b.c", "a/n.md")).toBeNull();
    expect(resolveLinkTarget("#heading", "a/n.md")).toBeNull();
    expect(resolveLinkTarget("../../../x.md", "a/n.md")).toBeNull();
  });

  it("listMtimeCandidates is bounded and covers media + nearby", () => {
    const many = Array.from({ length: 500 }, (_, i) => `docs/guides/f${i}.md`);
    const out = listMtimeCandidates({
      files: [...FILES, ...many],
      docPath: DOC,
      mediaFolder: "docs/guides/setup",
      hop2: new Set(),
      limit: 200,
    });
    expect(out).toHaveLength(200);
    expect(out[0]).toBe("docs/guides/setup/step1.png");
  });
});

describe("buildFileLinkGraphContext", () => {
  type Out = ReturnType<FileLinkGraphSource["getOutgoingLinks"]>;
  const link = (rawTarget: string, targetPath: string | null): Out[number] => ({
    rawTarget,
    targetPath,
    linkType: "markdown",
  });
  const outgoing: Record<string, Out> = {
    "docs/guides/setup.md": [link("../api/auth.md", "docs/api/auth.md")],
    "docs/api/auth.md": [
      link("../media/flow.svg", null),
      link("../archive/old-setup.md", "docs/archive/old-setup.md"),
    ],
    "docs/guides/install.md": [link("setup.md", "docs/guides/setup.md")],
  };
  const backlinks: Record<string, string[]> = {
    "docs/guides/setup.md": ["docs/guides/install.md"],
  };
  const db: FileLinkGraphSource = {
    getOutgoingLinks: (p) => outgoing[p] ?? [],
    getBacklinks: (p) =>
      (backlinks[p] ?? []).map((sourcePath) => ({ sourcePath })),
  };

  it("builds hop-1 (notes and files), hop-2 and linked-by-doc", () => {
    const g = buildFileLinkGraphContext(db, DOC);
    expect([...g.hop1.entries()]).toEqual([
      ["docs/api/auth.md", { count: 1, kind: "outgoing" }],
      ["docs/guides/install.md", { count: 1, kind: "backlink" }],
      ["docs/media/flow.svg", { count: 1, kind: "file" }],
    ]);
    expect([...g.hop2]).toEqual(["docs/archive/old-setup.md"]);
    expect([...g.linkedByDoc]).toEqual(["docs/api/auth.md"]);
  });

  it("is empty without a database (R11)", () => {
    const g = buildFileLinkGraphContext(null, DOC);
    expect(g.hop1.size + g.hop2.size + g.linkedByDoc.size).toBe(0);
  });
});

describe("performance (R12)", () => {
  it("ranks 50,000 files in under 50 ms on average", () => {
    const files: string[] = [];
    for (let i = 0; i < 50_000; i++) {
      files.push(`pkg${i % 50}/mod${i % 400}/file${i}.${i % 7 ? "md" : "png"}`);
    }
    const base = input({ files, docPath: "pkg1/mod1/file1.md" });
    const queries = ["", "file12", "mod", "fl9", "pkg3 mod7"];
    rankFileLinkCandidates({ ...base, query: "warm" });
    const start = performance.now();
    const runs = 3;
    for (let r = 0; r < runs; r++) {
      for (const query of queries) rankFileLinkCandidates({ ...base, query });
    }
    const avg = (performance.now() - start) / (runs * queries.length);
    expect(avg).toBeLessThan(50);
  });
});
