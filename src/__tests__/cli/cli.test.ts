/** @jest-environment node */
/**
 * Headless CLI over the shared vault engine (spec 247 canonical commands):
 * read/write workflows, dry-run previews, exit codes, pure diagram/icon
 * commands, dist exclusion and cache freshness.
 */

import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
} from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { runCli } from "../../cli/program";
import { buildSideBundles } from "../helpers/sideBundles";
import { resolveFeatureTourRoot } from "../helpers/featureTourRepo";

const NOTES: Record<string, string> = {
  "MOC.md":
    "---\ntitle: Knowledge Base MOC\ntags: [index]\n---\n# Knowledge Base MOC\n\nStart with the [[roadmap]] and [[q3-plan]].\n\nSee also [[team-handbook]] and the old [[meeting-notes-v1]].\n\n```md\nThis is an example only: [[meeting-notes]] and [[q3-plan]].\n```\n",
  "projects/roadmap.md":
    "---\ntitle: Product Roadmap\ntags: [planning, product]\n---\n# Product Roadmap\n\nThe quarter plan is [[q3-plan]] and the goals are [[okrs]].\n\nA legacy reference still says [[okrs-old]]. Also a markdown link to [Q3 plan](./q3-plan.md).\n\n## Related\n\n- [[MOC]]\n",
  "projects/q3-plan.md":
    "---\ntitle: Q3 Plan\ntags: [planning, product]\n---\n# Q3 Plan\n\nWe will ship the vault linker work. Depends on [[roadmap]] and [[team-handbook]].\n\nMissing spec: [spec](./missing-spec.md).\n",
  "okrs.md":
    "---\ntitle: Company OKRs\ntags: [planning, goals]\n---\n# Company OKRs\n\nObjectives for the quarter, tracked alongside the [[Product Roadmap]].\n",
  "meeting-notes.md":
    "---\ntitle: Weekly Meeting Notes\ntags: [planning]\n---\n# Weekly Meeting Notes\n\nDiscussed the roadmap and the quarter plan.\n",
  "onboarding.md":
    "---\ntitle: Engineering Onboarding\ntags: [team]\n---\n# Engineering Onboarding\n\nNew engineers should read the team handbook. %% Dana: Add a start date. %%\n",
  "team/handbook.md":
    "---\ntitle: Team Handbook\ntags: [team, reference]\n---\n# Team Handbook\n\nHow the team works. See [[MOC]]. %% Priya: Link onboarding. %%\n",
  "scratch.md": "# Scratch Pad\n\nA lone note with unrelated jottings.\n",
  "templates/guide.md": "# {{title}}\n\nIntro.\n",
};

const cleanup: string[] = [];
afterEach(() => {
  for (const dir of cleanup.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeFixture(settings?: Record<string, unknown>): {
  ws: string;
  storageRoot: string;
} {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-test-")),
  );
  cleanup.push(root);
  const ws = path.join(root, "vault");
  const storageRoot = path.join(root, "cli-storage");
  for (const [rel, body] of Object.entries(NOTES)) {
    const abs = path.join(ws, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, body);
  }
  const allSettings = {
    "flow.indexer.fullTextSearch": true,
    ...(settings ?? {}),
  };
  fs.mkdirSync(path.join(ws, ".vscode"), { recursive: true });
  fs.writeFileSync(
    path.join(ws, ".vscode", "settings.json"),
    JSON.stringify(allSettings, null, 2),
  );
  return { ws, storageRoot };
}

async function run(
  args: string[],
  ws: string,
  storageRoot: string,
  json = true,
): Promise<{ code: number; out: string; err: string; body: unknown }> {
  let out = "";
  let err = "";
  const code = await runCli(
    [...args, "--workspace", ws, ...(json ? ["--json"] : [])],
    {
      stdout: (t) => {
        out += t;
      },
      stderr: (t) => {
        err += t;
      },
      cwd: ws,
      env: {},
      storageRoot,
    },
  );
  let body: unknown;
  try {
    body = JSON.parse(out);
  } catch {
    body = undefined;
  }
  return { code, out, err, body };
}

const read = (ws: string, rel: string) =>
  fs.readFileSync(path.join(ws, rel), "utf8");

const snapshot = (ws: string): Record<string, string> => {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else out[path.relative(ws, abs)] = fs.readFileSync(abs, "utf8");
    }
  };
  walk(ws);
  return out;
};

const savedDist = process.env.FLOW_DIST_DIR;
beforeAll(() => {
  buildSideBundles();
});
afterAll(() => {
  if (savedDist === undefined) delete process.env.FLOW_DIST_DIR;
  else process.env.FLOW_DIST_DIR = savedDist;
});

describe("flow CLI", () => {
  it("indexes and reports overview, broken links, code fences and dist exclusion", async () => {
    const { ws, storageRoot } = makeFixture();
    fs.mkdirSync(path.join(ws, "dist"), { recursive: true });
    fs.writeFileSync(path.join(ws, "dist", "generated.md"), "# Generated\n");
    fs.mkdirSync(path.join(ws, "build"), { recursive: true });
    fs.writeFileSync(path.join(ws, "build", "output.md"), "# Output\n");
    const index = await run(["index-vault"], ws, storageRoot);
    expect(index.code).toBe(0);
    expect(index.body).toMatchObject({
      documents: 9,
      brokenLinks: 5,
    });

    const overview = await run(
      ["vault-overview", "--include", "tags,properties"],
      ws,
      storageRoot,
    );
    expect(overview.body).toMatchObject({
      documents: 9,
      tagList: expect.arrayContaining([
        expect.objectContaining({ tag: "team" }),
      ]),
      propertyList: expect.arrayContaining([
        expect.objectContaining({ key: "title" }),
      ]),
    });
    const context = await run(
      ["vault-overview", "--include", "context"],
      ws,
      storageRoot,
    );
    expect(context.body).toMatchObject({
      context: {
        instructions: null,
        folders: expect.arrayContaining([{ path: "projects", documents: 2 }]),
      },
    });

    const broken = await run(
      ["find-issues", "--kind", "broken_links"],
      ws,
      storageRoot,
    );
    expect((broken.body as { total: number }).total).toBe(5);
    expect(
      (
        broken.body as {
          results: Array<{ source_path: string; line_number: number }>;
        }
      ).results.some((r) => r.source_path === "MOC.md" && r.line_number === 14),
    ).toBe(false);
    const listed = await run(["list-docs", "--limit", "100"], ws, storageRoot);
    expect(
      (listed.body as { results: Array<{ path: string }> }).results.map(
        (r) => r.path,
      ),
    ).not.toContain("dist/generated.md");
  });

  it("covers find-issues kinds, suggestions and add-related-link", async () => {
    const { ws, storageRoot } = makeFixture();
    const isolated = await run(
      ["find-issues", "--kind", "isolated_docs", "--hints"],
      ws,
      storageRoot,
    );
    expect(isolated.body).toMatchObject({
      kind: "isolated_docs",
      total: 2,
      results: expect.arrayContaining([
        expect.objectContaining({
          path: "scratch.md",
          similarityHints: expect.any(Array),
        }),
      ]),
    });
    const unlinked = await run(
      ["find-issues", "--kind", "unlinked_docs"],
      ws,
      storageRoot,
    );
    expect(unlinked.body).toMatchObject({ kind: "unlinked_docs", total: 4 });
    const suggest = await run(["suggest-links", "onboarding"], ws, storageRoot);
    expect(
      (
        suggest.body as {
          candidates: Array<{ path: string; reasons: string[] }>;
        }
      ).candidates[0],
    ).toMatchObject({ path: "team/handbook.md" });
    const scratch = await run(["suggest-links", "scratch"], ws, storageRoot);
    expect((scratch.body as { candidates: unknown[] }).candidates).toEqual([]);

    const dry = await run(
      [
        "add-related-link",
        "--file",
        "scratch.md",
        "--target",
        "Team Handbook",
        "--dry-run",
      ],
      ws,
      storageRoot,
    );
    expect(dry.code).toBe(0);
    expect(dry.body).toMatchObject({ dryRun: true, changed: true });
    expect(read(ws, "scratch.md")).not.toContain("## Related");
    const linked = await run(
      ["add-related-link", "--file", "scratch.md", "--target", "Team Handbook"],
      ws,
      storageRoot,
    );
    expect(linked.body).toMatchObject({ changed: true });
    expect(read(ws, "scratch.md")).toContain("- [[handbook]]");
    const dup = await run(
      ["add-related-link", "--file", "scratch.md", "--target", "Team Handbook"],
      ws,
      storageRoot,
    );
    expect(dup.body).toMatchObject({ changed: false });
    const heading = await run(
      [
        "add-related-link",
        "--file",
        "onboarding.md",
        "--target",
        "handbook",
        "--heading",
        "Team Handbook",
        "--alias",
        "team guide",
      ],
      ws,
      storageRoot,
    );
    expect(heading.code).toBe(0);
    expect(read(ws, "onboarding.md")).toContain(
      "- [[handbook#Team Handbook|team guide]]",
    );
  });

  it("supports doc resolution, search, list filters, neighbourhood, blast radius and comments", async () => {
    const { ws, storageRoot } = makeFixture();
    const doc = await run(["get-doc", "roadmap"], ws, storageRoot);
    expect(doc.body).toMatchObject({
      found: true,
      document: { path: "projects/roadmap.md" },
      content: expect.stringContaining("The quarter plan is [[q3-plan]]"),
      mtimeMs: expect.any(Number),
    });
    const search = await run(
      ["search-docs", "quarter", "--limit", "3"],
      ws,
      storageRoot,
    );
    expect(
      (search.body as { results: Array<{ path: string }> }).results.some(
        (r) => r.path === "projects/roadmap.md",
      ),
    ).toBe(true);
    const listed = await run(["list-docs", "--tag", "team"], ws, storageRoot);
    expect(listed.body).toMatchObject({
      total: 2,
      results: expect.arrayContaining([
        expect.objectContaining({ path: "team/handbook.md" }),
        expect.objectContaining({ path: "onboarding.md" }),
      ]),
    });
    const nb = await run(["neighbourhood", "meeting-notes"], ws, storageRoot);
    expect(
      (nb.body as { results: Array<{ path: string }> }).results.some(
        (r) => r.path === "projects/roadmap.md",
      ),
    ).toBe(true);
    const blast = await run(["blast-radius", "okrs"], ws, storageRoot);
    expect(blast.code).toBe(0);
    expect((blast.body as { total: number }).total).toBeGreaterThan(0);

    const one = await run(["review-comments", "onboarding"], ws, storageRoot);
    expect(one.body).toMatchObject({ file: "onboarding.md", total: 1 });
    const all = await run(["review-comments"], ws, storageRoot);
    expect(all.body).toMatchObject({ totalFiles: 2, totalComments: 2 });
    expect(
      (all.body as { files: Array<{ file: string; total: number }> }).files.map(
        (f) => [f.file, f.total],
      ),
    ).toEqual([
      ["onboarding.md", 1],
      ["team/handbook.md", 1],
    ]);
    const paged = await run(
      ["review-comments", "onboarding", "--limit", "1"],
      ws,
      storageRoot,
    );
    expect(paged.body).toMatchObject({ total: 1 });
    const missing = await run(["review-comments", "nope"], ws, storageRoot);
    expect(missing.code).toBe(1);
    expect(missing.body).toMatchObject({ found: false, file: "nope" });
  });

  it("dry-runs every write without touching disk", async () => {
    const { ws, storageRoot } = makeFixture();
    await run(["index-vault"], ws, storageRoot);
    const before = snapshot(ws);
    const storageBefore = snapshot(storageRoot);
    const writes: Array<[string[], Record<string, unknown>]> = [
      [
        [
          "fix-broken-link",
          "--file",
          "MOC.md",
          "--target",
          "meeting-notes-v1",
          "--replacement",
          "meeting-notes",
          "--dry-run",
        ],
        { dryRun: true },
      ],
      [
        [
          "add-related-link",
          "--file",
          "scratch.md",
          "--target",
          "MOC",
          "--dry-run",
        ],
        { dryRun: true, changed: true },
      ],
      [
        ["add-tag", "--file", "onboarding.md", "--tag", "starter", "--dry-run"],
        { dryRun: true },
      ],
      [
        [
          "set-property",
          "--file",
          "onboarding.md",
          "--key",
          "status",
          "--value",
          "active",
          "--dry-run",
        ],
        { dryRun: true },
      ],
      [
        [
          "create-note",
          "--path",
          "ideas/plan.md",
          "--title",
          "Plan",
          "--type",
          "Project",
          "--dry-run",
        ],
        { dryRun: true },
      ],
      [
        [
          "update-note",
          "--file",
          "onboarding.md",
          "--content",
          "# Dry\n",
          "--dry-run",
        ],
        { dryRun: true },
      ],
      [
        [
          "append-note",
          "--file",
          "onboarding.md",
          "--content",
          "- [ ] Book venue\n",
          "--dry-run",
        ],
        { dryRun: true },
      ],
    ];
    for (const [args, expected] of writes) {
      const res = await run(args, ws, storageRoot);
      expect(res.code).toBe(0);
      expect(res.body).toMatchObject(expected);
      expect(res.body).toHaveProperty("preview");
      expect(snapshot(ws)).toEqual(before);
      expect(snapshot(storageRoot)).toEqual(storageBefore);
    }
  });

  it("applies writes with mtime guards and refreshes the index", async () => {
    const { ws, storageRoot } = makeFixture();
    const doc = await run(["get-doc", "onboarding"], ws, storageRoot);
    const mtimeMs = (doc.body as { mtimeMs: number }).mtimeMs;

    expect(
      (
        await run(
          ["add-tag", "--file", "onboarding", "--tag", "starter"],
          ws,
          storageRoot,
        )
      ).code,
    ).toBe(0);
    expect(read(ws, "onboarding.md")).toContain("starter");
    expect(
      (
        await run(
          [
            "set-property",
            "--file",
            "onboarding.md",
            "--key",
            "status",
            "--value",
            "active",
          ],
          ws,
          storageRoot,
        )
      ).code,
    ).toBe(0);
    expect(read(ws, "onboarding.md")).toContain("status: active");

    const stale = await run(
      [
        "update-note",
        "--file",
        "onboarding.md",
        "--content",
        "# Stale\n",
        "--expected-mtime",
        "1",
      ],
      ws,
      storageRoot,
    );
    expect(stale.code).toBe(1);
    expect(stale.err).toContain("changed on disk");
    const freshMtime = (
      (await run(["get-doc", "onboarding.md"], ws, storageRoot)).body as {
        mtimeMs: number;
      }
    ).mtimeMs;
    expect(freshMtime).not.toBe(mtimeMs);
    const updated = await run(
      [
        "update-note",
        "--file",
        "onboarding.md",
        "--content",
        "# Updated Onboarding\n",
        "--expected-mtime",
        String(freshMtime),
      ],
      ws,
      storageRoot,
    );
    expect(updated.code).toBe(0);
    expect(read(ws, "onboarding.md")).toBe("# Updated Onboarding\n");
    const sourceFile = path.join(ws, "snippet.txt");
    fs.writeFileSync(sourceFile, "\nFrom file.\n");
    const appended = await run(
      ["append-note", "--file", "onboarding.md", "--from-file", "snippet.txt"],
      ws,
      storageRoot,
    );
    expect(appended.code).toBe(0);
    expect(read(ws, "onboarding.md")).toBe(
      "# Updated Onboarding\n\nFrom file.\n",
    );

    let out = "";
    let err = "";
    const stdinCode = await runCli(
      [
        "append-note",
        "--file",
        "onboarding.md",
        "--stdin",
        "--workspace",
        ws,
        "--json",
      ],
      {
        stdout: (t) => (out += t),
        stderr: (t) => (err += t),
        cwd: ws,
        env: {},
        storageRoot,
        readStdin: async () => "From stdin.\n",
      },
    );
    expect(stdinCode).toBe(0);
    expect(err).toBe("");
    expect(out).toContain('"file": "onboarding.md"');
    expect(read(ws, "onboarding.md")).toBe(
      "# Updated Onboarding\n\nFrom file.\nFrom stdin.\n",
    );
    const outside = await run(
      ["update-note", "--file", "../outside.md", "--content", "x"],
      ws,
      storageRoot,
    );
    expect(outside.code).toBe(1);
    expect(outside.err).toContain("outside the workspace");
  });

  it("fixes broken links, refuses escapes/overwrites and supports create-note inputs", async () => {
    const { ws, storageRoot } = makeFixture();
    const bad = await run(
      [
        "fix-broken-link",
        "--file",
        "../outside.md",
        "--target",
        "x",
        "--replacement",
        "y",
      ],
      ws,
      storageRoot,
    );
    expect(bad.code).toBe(1);
    expect(bad.err).toContain("outside the workspace");
    for (const args of [
      [
        "fix-broken-link",
        "--file",
        "MOC.md",
        "--target",
        "meeting-notes-v1",
        "--replacement",
        "meeting-notes",
      ],
      [
        "fix-broken-link",
        "--file",
        "MOC.md",
        "--target",
        "team-handbook",
        "--replacement",
        "team/handbook",
      ],
      [
        "fix-broken-link",
        "--file",
        "projects/q3-plan.md",
        "--target",
        "team-handbook",
        "--replacement",
        "team/handbook",
      ],
      [
        "fix-broken-link",
        "--file",
        "projects/roadmap.md",
        "--target",
        "okrs-old",
        "--replacement",
        "okrs",
      ],
      [
        "fix-broken-link",
        "--file",
        "projects/q3-plan.md",
        "--target",
        "./missing-spec.md",
        "--replacement",
        "./q3-plan.md",
      ],
    ]) {
      expect((await run(args, ws, storageRoot)).code).toBe(0);
    }
    const issues = await run(
      ["find-issues", "--kind", "broken_links"],
      ws,
      storageRoot,
    );
    expect(issues.body).toMatchObject({ total: 0 });
    expect(read(ws, "MOC.md")).toContain(
      "This is an example only: [[meeting-notes]] and [[q3-plan]].",
    );

    const created = await run(
      [
        "create-note",
        "--path",
        "ideas/plan.md",
        "--template",
        "guide",
        "--title",
        "Plan",
        "--content",
        "Body.",
      ],
      ws,
      storageRoot,
    );
    expect(created.code).toBe(0);
    expect(read(ws, "ideas/plan.md")).toBe("# Plan\n\nIntro.\nBody.");
    const dupNote = await run(
      ["create-note", "--path", "ideas/plan.md"],
      ws,
      storageRoot,
    );
    expect(dupNote.code).toBe(1);
    expect(dupNote.err).toContain("already exists");
    const typed = await run(
      [
        "create-note",
        "--path",
        "ideas/typed.md",
        "--title",
        "Typed Note",
        "--type",
        "Project",
      ],
      ws,
      storageRoot,
    );
    expect(typed.code).toBe(0);
    expect(read(ws, "ideas/typed.md")).toContain('type: "Project"');
    expect(read(ws, "ideas/typed.md")).toContain("# Typed Note");
    fs.writeFileSync(path.join(ws, "snippet.txt"), "From snippet.\n");
    const fromFile = await run(
      ["create-note", "--path", "ideas/from.md", "--from-file", "snippet.txt"],
      ws,
      storageRoot,
    );
    expect(fromFile.code).toBe(0);

    const escape = await run(
      ["create-note", "--path", "../outside.md", "--content", "x"],
      ws,
      storageRoot,
    );
    expect(escape.code).toBe(1);
    expect(escape.err).toContain("outside the workspace");
  });

  it("validates usage errors with exit 2 and did-you-mean suggestions", async () => {
    const { ws, storageRoot } = makeFixture();
    const unknown = await run(["overview"], ws, storageRoot);
    expect(unknown.code).toBe(2);
    expect(JSON.parse(unknown.err).error).toContain(
      'Unknown command "overview"',
    );
    expect(JSON.parse(unknown.err).error).toContain("flow help");
    const unknownFlag = await run(
      ["get-doc", "note", "--workspce", ws],
      ws,
      storageRoot,
    );
    expect(unknownFlag.code).toBe(2);
    expect(JSON.parse(unknownFlag.err).error).toContain(
      'Unknown flag "--workspce"',
    );
    expect(JSON.parse(unknownFlag.err).error).toContain(
      'Did you mean "--workspace"',
    );
    const invalidFlag = await run(
      ["vault-overview", "--force"],
      ws,
      storageRoot,
    );
    expect(invalidFlag.code).toBe(2);
    expect(JSON.parse(invalidFlag.err).error).toContain(
      'Unknown flag "--force"',
    );
    expect(JSON.parse(invalidFlag.err).error).toContain('"vault-overview"');
    for (const args of [
      ["list-docs", "--limit", "abc"],
      ["list-docs", "--limit", "0"],
      ["list-docs", "--offset", "-1"],
      ["list-docs", "--value", "x"],
      ["neighbourhood", "onboarding", "--depth", "4"],
      ["blast-radius", "onboarding", "--depth", "0"],
      ["index-vault", "--dry-run"],
      ["find-issues", "--kind", "typos"],
      ["find-issues", "--kind", "broken_links", "extra"],
      ["get-doc", "onboarding", "extra"],
      ["get-doc"],
      ["validate-diagram", "--kind", "nope", "--source", "x"],
    ]) {
      const res = await run(args, ws, storageRoot);
      expect({ args, code: res.code }).toEqual({ args, code: 2 });
    }
    const missingValue = await run(["get-doc", "--workspace"], ws, storageRoot);
    expect(missingValue.code).toBe(2);
    expect(missingValue.err).toContain("--workspace needs a value");
    const jsonErr = await run(["root-get"], ws, storageRoot);
    expect(jsonErr.code).toBe(2);
    expect(JSON.parse(jsonErr.err)).toEqual({
      error: expect.stringContaining('Unknown command "root-get"'),
    });
    const dash = await run(
      ["search-docs", "--query", "--dash"],
      ws,
      storageRoot,
    );
    expect(dash.code).toBe(2);
    expect(dash.err).toContain("--query=<value>");
    const dashOk = await run(
      ["search-docs", "--query=--dash"],
      ws,
      storageRoot,
    );
    expect(dashOk.code).toBe(0);
    const badRef = await run(
      [
        "fix-broken-link",
        "--file",
        "MOC.md",
        "--target",
        "team-handbook",
        "--replacement",
        "ghost",
      ],
      ws,
      storageRoot,
    );
    expect(badRef.code).toBe(1);
    expect(badRef.err).toContain("does not match an existing");
  });

  it("serves generated per-command help, recipes and exit codes", async () => {
    const { ws, storageRoot } = makeFixture();
    const overall = await run(["help"], ws, storageRoot, false);
    expect(overall.code).toBe(0);
    expect(overall.out).toContain("Vault statistics");
    expect(overall.out).toContain("Fix broken links:");
    expect(overall.out).toContain("Exit codes:");
    const per = await run(["get-doc", "--help"], ws, storageRoot, false);
    expect(per.code).toBe(0);
    expect(per.out).toContain("Usage: flow get-doc");
    expect(per.out).toContain("Examples:");
    expect(per.out).toContain("flow get-doc");
    const helpHelp = await run(["help", "--help"], ws, storageRoot, false);
    expect(helpHelp.out).toContain("flow help [command]");
    const unknownTopic = await run(["help", "overview"], ws, storageRoot);
    expect(unknownTopic.code).toBe(2);
    const helpJson = await run(["help", "get-doc"], ws, storageRoot);
    expect(helpJson.body).toMatchObject({
      help: expect.stringContaining("flow get-doc"),
    });
  });

  it("ports validate-markdown, validate-diagram, get-diagram, search-icons and diagram-syntax", async () => {
    const { ws, storageRoot } = makeFixture();
    fs.writeFileSync(
      path.join(ws, "draft.md"),
      "# Draft\n\nShip on ==Friday==\n",
    );
    const mdFile = await run(
      ["validate-markdown", "--file", "draft.md"],
      ws,
      storageRoot,
    );
    expect(mdFile.code).toBe(1);
    expect(mdFile.body).toMatchObject({
      issues: [expect.objectContaining({ code: "FM001", line: 3 })],
    });
    const mdContent = await run(
      ["validate-markdown", "--content", "# Fine\n\nPlain text.\n"],
      ws,
      storageRoot,
    );
    expect(mdContent.code).toBe(0);
    expect(mdContent.body).toMatchObject({ summary: "No issues found." });
    let mdStdinOut = "";
    const mdStdin = await runCli(["validate-markdown", "--stdin", "--json"], {
      stdout: (t) => {
        mdStdinOut += t;
      },
      stderr: () => {},
      cwd: ws,
      env: {},
      storageRoot,
      readStdin: async () => "Ship on ==Friday==\n",
    });
    expect(mdStdin).toBe(1);
    expect(mdStdinOut).toContain("FM001");

    const validDiagram = await run(
      [
        "validate-diagram",
        "--kind",
        "mermaid",
        "--source",
        "flowchart LR\n  A --> B",
      ],
      ws,
      storageRoot,
    );
    expect(validDiagram.code).toBe(0);
    expect(validDiagram.body).toMatchObject({ valid: true });
    fs.writeFileSync(path.join(ws, "chart.mmd"), "not a diagram\n");
    const invalidDiagram = await run(
      ["validate-diagram", "--kind", "mermaid", "--file", "chart.mmd"],
      ws,
      storageRoot,
    );
    expect(invalidDiagram.code).toBe(1);
    expect(invalidDiagram.body).toMatchObject({ valid: false });

    fs.writeFileSync(path.join(ws, "arch.d2"), "a -> b");
    const summary = await run(
      ["get-diagram", "--path", "arch.d2"],
      ws,
      storageRoot,
    );
    expect(summary.body).toMatchObject({ kind: "d2", source: "a -> b" });

    const syntax = await run(
      ["diagram-syntax", "--kind", "d2"],
      ws,
      storageRoot,
    );
    expect((syntax.body as { text: string }).text).toContain("D2 source");

    const dist = fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-dist-"));
    cleanup.push(dist);
    fs.mkdirSync(path.join(dist, "icons"), { recursive: true });
    fs.writeFileSync(
      path.join(dist, "icons", "index.json"),
      JSON.stringify({
        version: 1,
        icons: [["codicon", "rocket", "launch", "general", 0]],
      }),
    );
    fs.mkdirSync(path.join(dist, "side-bundles", "ofk-data"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(dist, "side-bundles", "ofk-data", "icons.json"),
      "[]",
    );
    process.env.FLOW_DIST_DIR = dist;
    const icons = await run(
      ["search-icons", "rocket", "--target", "markdown"],
      ws,
      storageRoot,
    );
    expect(icons.code).toBe(0);
    expect(icons.body).toMatchObject({
      results: [expect.objectContaining({ name: "rocket" })],
    });
  });

  it("indexes the sample vault's .markdown and .htm notes by default", async () => {
    const sampleWs = resolveFeatureTourRoot();
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-sample-"));
    cleanup.push(root);
    const listed = await run(
      ["list-docs", "--limit", "100"],
      sampleWs,
      path.join(root, "cache"),
    );
    expect(listed.code).toBe(0);
    const paths = (
      listed.body as { results: Array<{ path: string }> }
    ).results.map((r) => r.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        "01_writing/03_links_and_backlinks.markdown",
        "05_outlines/media/02_field_notes.htm",
      ]),
    );
  });

  it("honours workspace settings, human summaries and a non-vault cwd for pure commands", async () => {
    const { ws, storageRoot } = makeFixture({
      "flow.linkGuardian.ignore": "MOC.md\nonboarding.md",
    });
    const broken = await run(
      ["find-issues", "--kind", "broken_links"],
      ws,
      storageRoot,
    );
    expect(
      (
        broken.body as {
          results: Array<{ source_path: string }>;
        }
      ).results.some((r) => r.source_path === "MOC.md"),
    ).toBe(false);
    const help = await run(["help"], ws, storageRoot, false);
    expect(help.out).toContain("flow <command>");
    const tag = await run(
      ["add-tag", "--file", "onboarding.md", "--tag", "human"],
      ws,
      storageRoot,
      false,
    );
    expect(tag.out).toContain("Added tag");
    const second = await run(["index-vault"], ws, storageRoot);
    expect(second.body).toMatchObject({ reindexed: false });
    const human = await run(["index-vault"], ws, storageRoot, false);
    expect(human.out).toContain("Index up to date");
    const fresh = makeFixture();
    const first = await run(["index-vault"], fresh.ws, fresh.storageRoot);
    expect(first.body).toMatchObject({ reindexed: true });

    const empty = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-empty-")),
    );
    cleanup.push(empty);
    fs.writeFileSync(path.join(empty, "draft.md"), "Fine\n");
    const pure = await runCli(
      ["validate-markdown", "--file", "draft.md", "--json"],
      {
        stdout: () => {},
        stderr: () => {},
        cwd: empty,
        env: {},
        storageRoot,
      },
    );
    expect(pure).toBe(0);
    const notVault = fs.mkdtempSync(
      path.join(os.tmpdir(), "flow-cli-container-"),
    );
    cleanup.push(notVault);
    fs.mkdirSync(path.join(notVault, "inner"), { recursive: true });
    fs.writeFileSync(path.join(notVault, "inner", "note.md"), "# Note\n");
    const impure = await runCli(["vault-overview", "--json"], {
      stdout: () => {},
      stderr: () => {},
      cwd: notVault,
      env: {},
      storageRoot,
    });
    expect(impure).toBe(1);
  });

  it("does not rewrite a fresh cache on repeated reads", async () => {
    const { ws, storageRoot } = makeFixture();
    const first = await run(["vault-overview"], ws, storageRoot);
    const second = await run(["vault-overview"], ws, storageRoot);
    expect((second.body as { generatedAt: string }).generatedAt).toBe(
      (first.body as { generatedAt: string }).generatedAt,
    );
  });
});
