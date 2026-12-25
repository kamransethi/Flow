import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { GhError, type GhClient } from "../../services/githubCli";
import {
  BUILT_IN_SKILL_SOURCES,
  SkillCatalog,
} from "../../services/skillCatalog";
import type { SkillSourceDef } from "../../services/skillMetadata";

/** In-memory repo: `files` maps `<path>` → content for one branch. */
interface FakeRepo {
  branch: string;
  files: Record<string, string | Buffer>;
  tags?: string[];
  error?: GhError;
}

const BEST_SKILLS_CSV = `rank,skill,vendor,platform,description,category,repo_url,wis
1,demo-skill,acme,skills.sh,,design-media,https://github.com/acme/skills,75
2,hidden-skill,Example Co,skillhub-cn,A skill without a repo,ai-agent,,60
3,renamed-skill,other,skills.sh,,dev-programming,https://github.com/other/skills,70`;

function fakeGh(
  repos: Record<string, FakeRepo>,
  calls: string[] = [],
  bestSkillsCsv = BEST_SKILLS_CSV,
): GhClient {
  const repoFor = (key: string): FakeRepo => {
    const repo = repos[key];
    if (!repo) throw new GhError("no-access", "HTTP 404");
    if (repo.error) throw repo.error;
    return repo;
  };
  const sha = (content: string | Buffer) =>
    `sha-${Buffer.from(content).toString("base64").slice(0, 12)}-${Buffer.byteLength(content)}`;
  return {
    host: "github.com",
    async rest<T>(endpoint: string): Promise<T> {
      calls.push(`rest ${endpoint}`);
      if (
        endpoint ===
        "repos/LinklyAI/best-skills/contents/data/latest/rankings/best-100.csv"
      ) {
        return {
          encoding: "base64",
          content: Buffer.from(bestSkillsCsv).toString("base64"),
        } as T;
      }
      const contents =
        /^repos\/([^/]+)\/([^/]+)\/contents\/(.+?)(?:\?ref=.*)?$/.exec(
          endpoint,
        );
      if (contents) {
        const repo = repoFor(`${contents[1]}/${contents[2]}`);
        const filePath = contents[3]
          .split("/")
          .map(decodeURIComponent)
          .join("/");
        const content = repo.files[filePath];
        if (content === undefined) throw new GhError("no-access", "HTTP 404");
        return {
          encoding: "base64",
          content: Buffer.from(content).toString("base64"),
        } as T;
      }
      const m = /^repos\/([^/]+)\/([^/]+)(.*)$/.exec(endpoint);
      if (!m) throw new GhError("failed", "bad endpoint");
      const repo = repoFor(`${m[1]}/${m[2]}`);
      const rest = m[3];
      if (rest === "") return { default_branch: repo.branch } as T;
      if (rest.startsWith("/git/trees/")) {
        return {
          sha: "tree-root",
          truncated: false,
          tree: Object.entries(repo.files).map(([p, c]) => ({
            path: p,
            type: "blob",
            sha: sha(c),
            size: Buffer.byteLength(c),
          })),
        } as T;
      }
      if (rest.startsWith("/git/matching-refs/tags/")) {
        const prefix = decodeURIComponent(
          rest.slice("/git/matching-refs/tags/".length),
        );
        return (repo.tags ?? [])
          .filter((t) => t.startsWith(prefix))
          .map((t) => ({ ref: `refs/tags/${t}` })) as T;
      }
      if (rest.startsWith("/git/blobs/")) {
        const want = rest.slice("/git/blobs/".length);
        const entry = Object.values(repo.files).find((c) => sha(c) === want);
        if (!entry) throw new GhError("no-access", "HTTP 404");
        return {
          encoding: "base64",
          content: Buffer.from(entry).toString("base64"),
        } as T;
      }
      throw new GhError("failed", `unknown ${endpoint}`);
    },
    async graphql<T>(query: string): Promise<T> {
      calls.push("graphql");
      const owner = /owner: "([^"]+)"/.exec(query)?.[1];
      const name = /name: "([^"]+)"/.exec(query)?.[1];
      const repo = repoFor(`${owner}/${name}`);
      const out: Record<string, unknown> = {};
      for (const m of query.matchAll(
        /(\w+): object\(expression: "([^"]*)"\)/g,
      )) {
        const [, alias, expr] = m;
        const colon = expr.indexOf(":");
        if (colon === -1) {
          out[alias] = { oid: "commit-1" };
          continue;
        }
        const content = repo.files[expr.slice(colon + 1)];
        if (content === undefined) out[alias] = null;
        else if (Buffer.isBuffer(content))
          out[alias] = { text: null, isBinary: true, oid: sha(content) };
        else out[alias] = { text: content, isBinary: false, oid: sha(content) };
      }
      return { repository: out } as T;
    },
  };
}

const HUB: SkillSourceDef = {
  id: "hub",
  label: "Repo Hub",
  host: "github.com",
  owner: "o",
  repo: "lib",
  skillsPath: "skills",
};
const OTHER: SkillSourceDef = {
  ...HUB,
  id: "other",
  label: "Other",
  repo: "sast",
  skillsPath: "sast",
};

const md = (name: string, category?: string) =>
  `---\nname: ${name}\ndescription: ${name} does things\nmetadata:\n  lifecycle: production\n${category ? `  category: ${category}\n` : ""}  tags: [certified]\n---\n# ${name}\n`;

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "skill-catalog-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function catalog(
  repos: Record<string, FakeRepo>,
  sources: SkillSourceDef[] = [HUB],
  calls: string[] = [],
  bestSkillsCsv = BEST_SKILLS_CSV,
) {
  return new SkillCatalog({
    cacheFile: path.join(dir, "cache", "skills-catalog.json"),
    sources: () => sources,
    ghFor: () => fakeGh(repos, calls, bestSkillsCsv),
    now: () => 1_000,
  });
}

const hubRepo = (): FakeRepo => ({
  branch: "main",
  files: {
    "README.md": "x",
    "skills/README.md": "not a skill",
    "skills/tracker/SKILL.md": md("tracker", "Developer Tools"),
    "skills/tracker/scripts/run.sh": "echo",
    "skills/plain/SKILL.md": md("plain"),
    "skills/plain/metadata.json": '{"triggers":["/plain"]}',
    "skills/nested/deeper/SKILL.md": md("deeper"),
    "skills/empty/notes.md": "no SKILL.md",
  },
  tags: ["tracker@v1.0.0", "tracker@v1.2.0", "trackerX@v9.0.0"],
});

describe("SkillCatalog.refresh", () => {
  it("lists skill folders with a SKILL.md directly under the skills path", async () => {
    const c = catalog({ "o/lib": hubRepo() });
    const result = await c.refresh();
    expect(result.status).toBe("ready");
    const skills = c.skills();
    expect(skills.map((s) => s.name).sort()).toEqual(["plain", "tracker"]);
    const tracker = skills.find((s) => s.name === "tracker");
    expect(tracker).toMatchObject({
      category: "Development",
      fileCount: 2,
      trust: "certified",
      folderUrl: "https://github.com/o/lib/tree/main/skills/tracker",
    });
    const plain = skills.find((s) => s.name === "plain");
    expect(plain).toMatchObject({
      category: "Uncategorized",
      triggers: ["/plain"],
    });
    expect(c.sources()).toEqual([
      {
        id: "hub",
        label: "Repo Hub",
        status: "ok",
        count: 2,
        repoUrl: "https://github.com/o/lib",
        host: "github.com",
        origin: "built-in",
        removable: false,
      },
    ]);
    expect(c.fetchedAt()).toBe(1_000);
  });

  it("re-fetches only skills whose files changed, and persists the cache", async () => {
    const repo = hubRepo();
    const calls: string[] = [];
    await catalog({ "o/lib": repo }, [HUB], calls).refresh();
    expect(calls.filter((c) => c === "graphql")).toHaveLength(1);

    const calls2: string[] = [];
    const again = catalog({ "o/lib": repo }, [HUB], calls2);
    expect(again.skills()).toHaveLength(2); // loaded from disk
    await again.refresh();
    expect(calls2.filter((c) => c === "graphql")).toHaveLength(0);

    repo.files["skills/plain/SKILL.md"] = md("plain", "Documentation");
    const calls3: string[] = [];
    const third = catalog({ "o/lib": repo }, [HUB], calls3);
    await third.refresh();
    expect(calls3.filter((c) => c === "graphql")).toHaveLength(1);
    expect(third.skills().find((s) => s.name === "plain")?.category).toBe(
      "Content Creation",
    );
  });

  it("marks a source without access and keeps the others", async () => {
    const c = catalog({ "o/lib": hubRepo() }, [HUB, OTHER]);
    const result = await c.refresh();
    expect(result.status).toBe("ready");
    expect(c.sources().find((s) => s.id === "other")).toMatchObject({
      status: "no-access",
      count: 0,
    });
    expect(c.skills()).toHaveLength(2);
  });

  it("reports host, origin and removability for each source", async () => {
    const mine: SkillSourceDef = {
      ...HUB,
      id: "mine",
      repo: "gone",
      origin: "workspace",
    };
    const c = catalog({}, [HUB, mine]);
    const byId = Object.fromEntries(c.sources().map((s) => [s.id, s]));
    expect(byId.hub).toMatchObject({ origin: "built-in", removable: false });
    expect(byId.mine).toMatchObject({
      origin: "workspace",
      removable: true,
      host: "github.com",
    });
  });

  it("marks a typed-in source that 404s as not found, but a built-in as no access", async () => {
    const mine: SkillSourceDef = { ...OTHER, id: "mine", origin: "user" };
    const c = catalog({ "o/lib": hubRepo() }, [HUB, OTHER, mine]);
    await c.refresh();
    const byId = Object.fromEntries(c.sources().map((s) => [s.id, s]));
    expect(byId.mine.status).toBe("not-found");
    expect(byId.other.status).toBe("no-access");
  });

  it("marks a source with no skill folders as empty", async () => {
    const c = catalog({
      "o/lib": { branch: "main", files: { "README.md": "x" } },
    });
    await c.refresh();
    expect(c.sources()[0]).toMatchObject({ status: "empty", count: 0 });
  });

  it("keeps the error text of a failing source for the tooltip", async () => {
    const repo = hubRepo();
    repo.error = new GhError("failed", "HTTP 500 boom");
    const c = catalog({ "o/lib": repo });
    await c.refresh();
    expect(c.sources()[0]).toMatchObject({
      status: "error",
      detail: "HTTP 500 boom",
    });
  });

  it("marks sources signed-out when gh is not signed in", async () => {
    const repo = hubRepo();
    repo.error = new GhError("signed-out", "gh auth login");
    const c = catalog({ "o/lib": repo });
    await c.refresh();
    expect(c.sources()[0].status).toBe("signed-out");
  });
});

describe("built-in Best Skills source", () => {
  const bestSkillsDir = () =>
    path.join(dir, "best-cache", "skills-catalog.json");
  const bestCatalog = (
    repos: Record<string, FakeRepo>,
    csv = BEST_SKILLS_CSV,
  ) =>
    new SkillCatalog({
      cacheFile: bestSkillsDir(),
      sources: () => BUILT_IN_SKILL_SOURCES,
      ghFor: () => fakeGh(repos, [], csv),
      now: () => 1_000,
    });

  it("reads best-100.csv and keeps only GitHub-installable rows", async () => {
    const repo: FakeRepo = {
      branch: "main",
      files: {
        "skills/demo-skill/SKILL.md": md("demo-skill", "design-media"),
        "skills/demo-skill/extra.md": "extra",
      },
    };
    const other: FakeRepo = {
      branch: "main",
      files: {
        "skills/original-folder/SKILL.md": md(
          "renamed-skill",
          "dev-programming",
        ),
      },
    };
    const c = bestCatalog({ "acme/skills": repo, "other/skills": other });
    const result = await c.refresh();
    expect(result.status).toBe("ready");
    const skills = c.skills();
    expect(skills).toHaveLength(2);
    expect(skills.find((s) => s.name === "renamed-skill")).toMatchObject({
      id: "best-skills/other--renamed-skill",
      category: "Development",
    });
    expect(skills[0]).toMatchObject({
      id: "best-skills/acme--demo-skill",
      sourceId: "best-skills",
      name: "demo-skill",
      category: "Design & Media",
      owner: "acme",
      folderUrl: "https://github.com/acme/skills/tree/main/skills/demo-skill",
    });
    expect(c.sources()[0]).toMatchObject({
      id: "best-skills",
      label: "Best Skills",
      count: 2,
      repoUrl: "https://github.com/LinklyAI/best-skills",
      host: "github.com",
    });
    expect(c.origin("best-skills/acme--demo-skill")).toEqual({
      repo: "acme/skills",
      path: "skills/demo-skill",
      branch: "main",
    });
    const detail = await c.getDetail("best-skills/acme--demo-skill");
    expect(detail.body.trim()).toBe("# demo-skill");
    expect(detail.defaultRef).toBe("main");
    expect(detail.files.map((f) => f.path).sort()).toEqual([
      "SKILL.md",
      "extra.md",
    ]);
    const fetched = await c.fetchFiles("best-skills/acme--demo-skill", "main");
    expect(fetched.files.map((f) => f.path).sort()).toEqual([
      "SKILL.md",
      "extra.md",
    ]);
  });

  it("reports signed-out and offline without losing the cache", async () => {
    const repo = hubRepo();
    const c = catalog({ "o/lib": repo });
    await c.refresh();
    repo.error = new GhError("offline", "no such host");
    await expect(c.refresh()).resolves.toMatchObject({ status: "offline" });
    expect(c.skills()).toHaveLength(2);
    repo.error = new GhError("signed-out", "gh auth login");
    await expect(c.refresh()).resolves.toMatchObject({ status: "signed-out" });
    repo.error = new GhError("not-installed", "ENOENT");
    const r = await c.refresh();
    expect(r.status).toBe("signed-out");
    expect(r.message).toMatch(/GitHub CLI/);
  });
});

describe("SkillCatalog.getDetail", () => {
  it("returns the body, files and versions newest first", async () => {
    const c = catalog({ "o/lib": hubRepo() });
    await c.refresh();
    const detail = await c.getDetail("hub/tracker");
    expect(detail.body.trim()).toBe("# tracker");
    expect(detail.files.map((f) => f.path)).toEqual([
      "SKILL.md",
      "scripts/run.sh",
    ]);
    expect(detail.versions).toEqual([
      { version: "1.2.0", ref: "tracker@v1.2.0" },
      { version: "1.0.0", ref: "tracker@v1.0.0" },
    ]);
    expect(detail.defaultRef).toBe("main");
  });

  it("throws for an unknown skill", async () => {
    await expect(catalog({}).getDetail("hub/nope")).rejects.toThrow(
      /Unknown skill/,
    );
  });
});

describe("SkillCatalog.fetchFiles", () => {
  it("downloads every file of the skill, text and binary", async () => {
    const repo = hubRepo();
    repo.files["skills/tracker/logo.png"] = Buffer.from([0, 1, 2, 255]);
    const c = catalog({ "o/lib": repo });
    await c.refresh();
    const progress: number[] = [];
    const result = await c.fetchFiles("hub/tracker", "main", (done) =>
      progress.push(done),
    );
    expect(result.files.map((f) => f.path).sort()).toEqual([
      "SKILL.md",
      "logo.png",
      "scripts/run.sh",
    ]);
    expect(result.files.find((f) => f.path === "logo.png")?.content).toEqual(
      Buffer.from([0, 1, 2, 255]),
    );
    expect(
      result.files.find((f) => f.path === "scripts/run.sh")?.content.toString(),
    ).toBe("echo");
    expect(result.commit).toBe("commit-1");
    expect(progress[progress.length - 1]).toBe(3);
  });
});

describe("SkillCatalog.probeSource", () => {
  const CUSTOM: SkillSourceDef = {
    id: "custom:ghe.example.com/team/skills/skills",
    label: "team/skills",
    host: "ghe.example.com",
    owner: "team",
    repo: "skills",
    skillsPath: "skills",
    origin: "user",
  };
  const repoWith = (files: Record<string, string>): FakeRepo => ({
    branch: "main",
    files,
  });

  it("counts skill folders that have SKILL.md", async () => {
    const c = catalog({
      "team/skills": repoWith({
        "skills/a/SKILL.md": md("a"),
        "skills/b/SKILL.md": md("b"),
        "skills/c/notes.md": "x",
      }),
    });
    await expect(c.probeSource(CUSTOM)).resolves.toEqual({
      ok: true,
      branch: "main",
      skillCount: 2,
    });
  });

  it("reports a missing folder, no SKILL.md, no access and sign-in", async () => {
    const c = catalog({
      "team/skills": repoWith({ "docs/a/SKILL.md": "x" }),
      "team/empty": repoWith({ "skills/a/readme.md": "x" }),
      "team/out": {
        branch: "main",
        files: {},
        error: new GhError("signed-out", "x"),
      },
    });
    await expect(c.probeSource(CUSTOM)).resolves.toMatchObject({
      ok: false,
      reason: "path-missing",
      message: "team/skills has no folder named skills on branch main.",
    });
    await expect(
      c.probeSource({ ...CUSTOM, repo: "empty" }),
    ).resolves.toMatchObject({
      reason: "no-skills",
      message:
        "No skills found in team/empty/skills. Each skill needs its own folder with SKILL.md.",
    });
    await expect(
      c.probeSource({ ...CUSTOM, repo: "gone" }),
    ).resolves.toMatchObject({
      reason: "no-access",
      message:
        "Can't find team/gone on ghe.example.com, or you don't have access.",
    });
    await expect(
      c.probeSource({ ...CUSTOM, repo: "out" }),
    ).resolves.toMatchObject({
      reason: "signed-out",
      message:
        "Sign in to ghe.example.com first: run `gh auth login --hostname ghe.example.com`.",
    });
  });

  it("forces trust none for sources the user added", async () => {
    const repo = repoWith({ "skills/a/SKILL.md": md("a") });
    const c = catalog({ "team/skills": repo }, [CUSTOM]);
    await c.refresh();
    expect(c.skills()[0].trust).toBe("none");
  });
});
