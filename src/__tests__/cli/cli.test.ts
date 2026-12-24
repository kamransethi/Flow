/** @jest-environment node */
/**
 * Headless CLI over the shared vault engine (ADR 0022): read/write workflows,
 * cache freshness, settings and path safety. Runs the real command program
 * against temp vaults with an isolated CLI cache.
 */

import { describe, expect, it, afterEach } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { runCli } from "../../cli/program";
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
    "---\ntitle: Engineering Onboarding\ntags: [team]\n---\n# Engineering Onboarding\n\nNew engineers should read the team handbook.\n",
  "team/handbook.md":
    "---\ntitle: Team Handbook\ntags: [team, reference]\n---\n# Team Handbook\n\nHow the team works. See [[MOC]].\n",
  "scratch.md": "# Scratch Pad\n\nA lone note with unrelated jottings.\n",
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
  /** Set false to omit --json and inspect human output. */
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

describe("flow CLI", () => {
  it("indexes and reports overview, broken links and code-fence exclusions", async () => {
    const { ws, storageRoot } = makeFixture();
    const index = await run(["index"], ws, storageRoot);
    expect(index.code).toBe(0);
    expect(index.body).toMatchObject({
      documents: 8,
      brokenLinks: 5,
    });

    const broken = await run(["issues", "broken_links"], ws, storageRoot);
    expect((broken.body as { total: number }).total).toBe(5);
    expect(
      (
        broken.body as {
          results: Array<{ source_path: string; line_number: number }>;
        }
      ).results.some((r) => r.source_path === "MOC.md" && r.line_number === 14),
    ).toBe(false);
  });

  it("distinguishes Flow orphans from unlinked notes and suggests link targets", async () => {
    const { ws, storageRoot } = makeFixture();
    const orphans = await run(["orphans"], ws, storageRoot);
    expect(orphans.body).toMatchObject({
      total: 1,
      results: [{ path: "scratch.md" }],
    });
    const unlinked = await run(["unlinked"], ws, storageRoot);
    expect(unlinked.body).toMatchObject({ total: 3 });
    const suggest = await run(["suggest", "onboarding"], ws, storageRoot);
    expect(
      (
        suggest.body as {
          candidates: Array<{ path: string; reasons: string[] }>;
        }
      ).candidates[0],
    ).toMatchObject({ path: "team/handbook.md" });
    expect(
      (suggest.body as { candidates: unknown[] }).candidates[0],
    ).toBeTruthy();
    const scratch = await run(["suggest", "scratch"], ws, storageRoot);
    expect((scratch.body as { candidates: unknown[] }).candidates).toEqual([]);
  });

  it("supports doc resolution, search, neighbourhood and frontmatter edits", async () => {
    const { ws, storageRoot } = makeFixture();
    const doc = await run(["doc", "roadmap"], ws, storageRoot);
    expect(doc.body).toMatchObject({
      found: true,
      document: { path: "projects/roadmap.md" },
      content: expect.stringContaining("The quarter plan is [[q3-plan]]"),
      mtimeMs: expect.any(Number),
    });
    const search = await run(
      ["search", "quarter", "--limit", "3"],
      ws,
      storageRoot,
    );
    expect(
      (search.body as { results: Array<{ path: string }> }).results.some(
        (r) => r.path === "projects/roadmap.md",
      ),
    ).toBe(true);
    const nb = await run(["neighbourhood", "meeting-notes"], ws, storageRoot);
    expect(
      (nb.body as { results: Array<{ path: string }> }).results.some(
        (r) => r.path === "projects/roadmap.md",
      ),
    ).toBe(true);
    const blast = await run(["blast", "okrs"], ws, storageRoot);
    expect(blast.code).toBe(0);

    expect(
      (await run(["add-tag", "onboarding", "starter"], ws, storageRoot)).code,
    ).toBe(0);
    expect(read(ws, "onboarding.md")).toContain("starter");
    expect(
      (
        await run(
          ["set-property", "onboarding", "status", "active"],
          ws,
          storageRoot,
        )
      ).code,
    ).toBe(0);
    expect(read(ws, "onboarding.md")).toContain("status: active");
    const created = await run(
      ["new-note", "ideas/backlog.md", "--title", "Idea Backlog"],
      ws,
      storageRoot,
    );
    expect(created.code).toBe(0);
    expect(fs.existsSync(path.join(ws, "ideas", "backlog.md"))).toBe(true);
  });

  it("dry-runs writes, inserts links idempotently and shows backlinks", async () => {
    const { ws, storageRoot } = makeFixture();
    const before = read(ws, "projects/roadmap.md");
    const dry = await run(
      ["link", "projects/roadmap.md", "meeting-notes", "--dry-run"],
      ws,
      storageRoot,
    );
    expect(dry.body).toMatchObject({ dryRun: true, changed: true });
    expect(read(ws, "projects/roadmap.md")).toBe(before);

    const linked = await run(
      ["link", "projects/roadmap.md", "meeting-notes"],
      ws,
      storageRoot,
    );
    expect(linked.body).toMatchObject({ changed: true });
    expect(read(ws, "projects/roadmap.md")).toContain("- [[meeting-notes]]");
    const doc = await run(["doc", "meeting-notes"], ws, storageRoot);
    expect(
      (
        doc.body as { backlinks: Array<{ source_path: string }> }
      ).backlinks.some((b) => b.source_path === "projects/roadmap.md"),
    ).toBe(true);
    const dup = await run(
      ["link", "projects/roadmap.md", "meeting-notes"],
      ws,
      storageRoot,
    );
    expect(dup.body).toMatchObject({ changed: false });

    const heading = await run(
      [
        "link",
        "onboarding",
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

  it("fixes all broken links, refuses escapes/overwrites and stays fresh", async () => {
    const { ws, storageRoot } = makeFixture();
    const bad = await run(
      ["fix-link", "../outside.md", "x", "y"],
      ws,
      storageRoot,
    );
    expect(bad.code).toBe(1);
    expect(bad.err).toContain("outside the workspace");

    const dryFix = await run(
      ["fix-link", "MOC", "meeting-notes-v1", "meeting-notes", "--dry-run"],
      ws,
      storageRoot,
    );
    expect(dryFix.body).toMatchObject({ dryRun: true });
    expect(read(ws, "MOC.md")).toContain("[[meeting-notes-v1]]");

    for (const args of [
      ["fix-link", "MOC", "meeting-notes-v1", "meeting-notes"],
      ["fix-link", "MOC", "team-handbook", "handbook"],
      ["fix-link", "projects/q3-plan.md", "team-handbook", "handbook"],
      ["fix-link", "projects/roadmap.md", "okrs-old", "okrs"],
      ["fix-link", "projects/q3-plan.md", "./missing-spec.md", "./q3-plan.md"],
    ]) {
      expect((await run(args, ws, storageRoot)).code).toBe(0);
    }
    const issues = await run(["issues", "broken_links"], ws, storageRoot);
    expect(issues.body).toMatchObject({ total: 0 });
    expect(read(ws, "MOC.md")).toContain(
      "This is an example only: [[meeting-notes]] and [[q3-plan]].",
    );

    const overwrite = await run(
      ["new-note", "ideas/backlog.md"],
      ws,
      storageRoot,
    );
    await run(["new-note", "ideas/backlog.md"], ws, storageRoot);
    expect(overwrite.code).toBe(0);
    const dupNote = await run(
      ["new-note", "ideas/backlog.md"],
      ws,
      storageRoot,
    );
    expect(dupNote.code).toBe(1);

    fs.appendFileSync(
      path.join(ws, "scratch.md"),
      "\nNow links to [[fresh-broken-target]].\n",
    );
    const external = await run(["issues", "broken_links"], ws, storageRoot);
    expect(
      (
        external.body as { results: Array<{ target_title: string }> }
      ).results.some((r) => r.target_title === "fresh-broken-target"),
    ).toBe(true);
    fs.rmSync(path.join(ws, "scratch.md"));
    const afterDelete = await run(["overview"], ws, storageRoot);
    expect((afterDelete.body as { documents: number }).documents).toBe(8);
  });

  it("honours workspace settings and human summaries", async () => {
    const { ws, storageRoot } = makeFixture({
      "flow.linkGuardian.ignore": "MOC.md\nonboarding.md",
    });
    const broken = await run(["issues", "broken_links"], ws, storageRoot);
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
      ["add-tag", "onboarding", "human"],
      ws,
      storageRoot,
      false,
    );
    expect(tag.out).toContain("Added tag");
  });

  it("indexes the sample vault's .markdown and .htm notes by default", async () => {
    const sampleWs = resolveFeatureTourRoot();
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-sample-"));
    cleanup.push(root);
    const listed = await run(
      ["list", "--limit", "100"],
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

  it("validates flags and values, parses booleans anywhere, and serves per-command help", async () => {
    const { ws, storageRoot } = makeFixture();
    const unknown = await run(["overview", "--bogus"], ws, storageRoot);
    expect(unknown.code).toBe(1);
    expect(unknown.err).toContain("Unknown flag");
    for (const args of [
      ["list", "--limit", "abc"],
      ["list", "--limit", "0"],
      ["list", "--offset", "-1"],
      ["list", "--value", "x"],
      ["neighbourhood", "onboarding", "--depth", "4"],
      ["blast", "onboarding", "--depth", "0"],
      ["index", "--dry-run"],
      ["overview", "--force"],
    ]) {
      expect((await run(args, ws, storageRoot)).code).toBe(1);
    }
    let missingOut = "";
    let missingErr = "";
    const missingCode = await runCli(["doc", "onboarding", "--workspace"], {
      stdout: (t) => {
        missingOut += t;
      },
      stderr: (t) => {
        missingErr += t;
      },
      cwd: ws,
      env: {},
      storageRoot,
    });
    expect(missingCode).toBe(1);
    expect(missingOut).toBe("");
    expect(missingErr).toContain("--workspace needs a value");

    const help = await run(["help", "doc"], ws, storageRoot, false);
    expect(help.code).toBe(0);
    expect(help.out).toContain("flow doc <note>");
    const flagHelp = await run(["doc", "--help"], ws, storageRoot, false);
    expect(flagHelp.code).toBe(0);
    expect(flagHelp.out).toContain("flow doc <note>");

    const dryBefore = read(ws, "projects/roadmap.md");
    const dry = await run(
      ["link", "--dry-run", "projects/roadmap.md", "meeting-notes"],
      ws,
      storageRoot,
    );
    expect(dry.code).toBe(0);
    expect(dry.body).toMatchObject({ dryRun: true, changed: true });
    expect(read(ws, "projects/roadmap.md")).toBe(dryBefore);
  });

  it("reports full totals with offsets, consistent hints and suggestion/search contracts", async () => {
    const { ws, storageRoot } = makeFixture();
    const broken = await run(
      ["issues", "broken_links", "--limit", "2", "--offset", "2"],
      ws,
      storageRoot,
    );
    expect(broken.body).toMatchObject({ total: 5 });
    expect((broken.body as { results: unknown[] }).results).toHaveLength(2);

    const unknownKind = await run(["issues", "typos"], ws, storageRoot);
    expect(unknownKind.code).toBe(1);
    expect(unknownKind.err).toContain("broken_links, isolated_docs");
    expect(unknownKind.err).not.toContain("diagrams");

    const orphanNoHints = await run(["orphans"], ws, storageRoot);
    expect(
      (orphanNoHints.body as { results: Array<Record<string, unknown>> })
        .results[0],
    ).not.toHaveProperty("similarityHints");
    const orphanHints = await run(["orphans", "--hints"], ws, storageRoot);
    expect(
      (orphanHints.body as { results: Array<Record<string, unknown>> })
        .results[0],
    ).toHaveProperty("similarityHints");

    const unlinked = await run(
      ["unlinked", "--limit", "1", "--offset", "1"],
      ws,
      storageRoot,
    );
    expect(unlinked.body).toMatchObject({ total: 3 });
    expect((unlinked.body as { results: unknown[] }).results).toHaveLength(1);

    const search = await run(
      ["search", "quarter", "--limit", "1"],
      ws,
      storageRoot,
    );
    const searchBody = search.body as {
      total: number;
      results: Array<{ path: string }>;
    };
    expect(searchBody.total).toBeGreaterThan(1);
    expect(searchBody.results).toHaveLength(1);
    const nextSearch = await run(
      ["search", "quarter", "--limit", "1", "--offset", "1"],
      ws,
      storageRoot,
    );
    const nextBody = nextSearch.body as {
      total: number;
      results: Array<{ path: string }>;
    };
    expect(nextBody.total).toBe(searchBody.total);
    expect(nextBody.results).toHaveLength(1);
    expect(nextBody.results[0].path).not.toBe(searchBody.results[0].path);

    fs.writeFileSync(
      path.join(ws, "projects", "onboarding.md"),
      "# Another Onboarding\n",
    );
    const ambiguous = await run(["suggest", "onboarding"], ws, storageRoot);
    expect(ambiguous.code).toBe(1);
    expect(ambiguous.body).toMatchObject({ found: false, ambiguous: true });
    expect((ambiguous.body as { matches: string[] }).matches).toHaveLength(2);

    const offFx = makeFixture({ "flow.indexer.fullTextSearch": false });
    const off = await run(["search", "quarter"], offFx.ws, offFx.storageRoot);
    expect(off.code).toBe(0);
    const offBody = off.body as { total: number; results: unknown[] };
    expect(offBody.total).toBeGreaterThan(0);
    expect(offBody.results.length).toBeGreaterThan(0);
  });

  it("updates and appends note content through the CLI", async () => {
    const { ws, storageRoot } = makeFixture();
    const doc = await run(["doc", "onboarding"], ws, storageRoot);
    const mtimeMs = (doc.body as { mtimeMs: number }).mtimeMs;

    const dry = await run(
      ["update-note", "onboarding", "--content", "# Dry\n", "--dry-run"],
      ws,
      storageRoot,
    );
    expect(dry.code).toBe(0);
    expect(dry.body).toMatchObject({ dryRun: true, changed: true });
    expect(read(ws, "onboarding.md")).toContain("Engineering Onboarding");

    const stale = await run(
      [
        "update-note",
        "onboarding",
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
    expect(read(ws, "onboarding.md")).toContain("Engineering Onboarding");

    const updated = await run(
      [
        "update-note",
        "onboarding",
        "--content",
        "# Updated Onboarding\n",
        "--expected-mtime",
        String(mtimeMs),
      ],
      ws,
      storageRoot,
    );
    expect(updated.code).toBe(0);
    expect(read(ws, "onboarding.md")).toBe("# Updated Onboarding\n");

    const sourceFile = path.join(ws, "snippet.txt");
    fs.writeFileSync(sourceFile, "\nFrom file.\n");
    const appended = await run(
      ["append-note", "onboarding", "--from-file", "snippet.txt"],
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
      ["append-note", "onboarding", "--stdin", "--workspace", ws, "--json"],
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
      ["update-note", "../outside.md", "--content", "x"],
      ws,
      storageRoot,
    );
    expect(outside.code).toBe(1);
    expect(outside.err).toContain("outside the workspace");
  });

  it("creates notes with content/type flags and refuses traversal", async () => {
    const { ws, storageRoot } = makeFixture();
    const dry = await run(
      ["new-note", "ideas/draft.md", "--content", "Draft body\n", "--dry-run"],
      ws,
      storageRoot,
    );
    expect(dry.code).toBe(0);
    expect(fs.existsSync(path.join(ws, "ideas", "draft.md"))).toBe(false);

    const created = await run(
      [
        "new-note",
        "ideas/draft.md",
        "--content=---\ntype: Idea\n---\n# Draft\n",
      ],
      ws,
      storageRoot,
    );
    expect(created.code).toBe(0);
    expect(read(ws, "ideas/draft.md")).toContain("type: Idea");

    const typed = await run(
      [
        "new-note",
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

    const escape = await run(
      ["new-note", "../outside.md", "--content", "x"],
      ws,
      storageRoot,
    );
    expect(escape.code).toBe(1);
    expect(escape.err).toContain("outside the workspace");
  });

  it("does not rewrite a fresh cache on repeated reads", async () => {
    const { ws, storageRoot } = makeFixture();
    const first = await run(["overview"], ws, storageRoot);
    const second = await run(["overview"], ws, storageRoot);
    expect((second.body as { generatedAt: string }).generatedAt).toBe(
      (first.body as { generatedAt: string }).generatedAt,
    );
  });

  it("refuses an implicit non-vault cwd and validates write inputs", async () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-empty-"));
    cleanup.push(empty);
    let out = "";
    let err = "";
    const code = await runCli(["overview", "--json"], {
      stdout: (t) => {
        out += t;
      },
      stderr: (t) => {
        err += t;
      },
      cwd: empty,
      env: {},
      storageRoot: path.join(empty, "cache"),
    });
    expect(code).toBe(1);
    expect(out).toBe("");
    expect(err).toContain("Not a Flow vault");

    const { ws, storageRoot } = makeFixture();
    const mocBefore = read(ws, "MOC.md");
    const badFix = await run(
      ["fix-link", "MOC", "meeting-notes-v1", "ghost"],
      ws,
      storageRoot,
    );
    expect(badFix.code).toBe(1);
    expect(badFix.err).toContain("does not match an existing");
    expect(read(ws, "MOC.md")).toBe(mocBefore);

    const onboardingBefore = read(ws, "onboarding.md");
    for (const args of [
      ["link", "onboarding", "handbook", "--alias", "A|B"],
      ["link", "onboarding", "handbook", "--heading", "Sec#1"],
    ]) {
      const r = await run(args, ws, storageRoot);
      expect(r.code).toBe(1);
      expect(r.err).toContain("must not contain");
    }
    expect(read(ws, "onboarding.md")).toBe(onboardingBefore);
  });
});
