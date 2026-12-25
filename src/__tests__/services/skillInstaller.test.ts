import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  GLOBAL_SKILL_FOLDERS,
  globalTargets,
  installSkill,
  listInstalledSkills,
  removeSkill,
  resolveTargetDirs,
  workspaceTargets,
  type InstallerEnv,
} from "../../services/skillInstaller";
import {
  PROVENANCE_FILE,
  type SkillProvenance,
} from "../../shared/skillsLibrary";

let root: string;
let env: InstallerEnv;

const provenance = (version = "1.0.0"): SkillProvenance => ({
  schema: 1,
  skillId: "hub/tracker",
  source: "hub",
  repo: "o/lib",
  path: "skills/tracker",
  ref: `tracker@v${version}`,
  version,
  commit: "abc",
  installedAt: "2026-11-07T00:00:00.000Z",
});

const files = [
  { path: "SKILL.md", content: Buffer.from("# tracker") },
  { path: "scripts/run.sh", content: Buffer.from("echo") },
];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "skill-installer-"));
  const ws = path.join(root, "repo");
  fs.mkdirSync(ws);
  fs.mkdirSync(path.join(root, "home", ".config", "opencode"), {
    recursive: true,
  });
  env = {
    homeDir: path.join(root, "home"),
    workspaceFolders: [{ uri: "file:///repo", name: "repo", fsPath: ws }],
    skillFoldersSetting: ".opencode/skills",
  };
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const wsSkill = (...p: string[]) =>
  path.join(root, "repo", ".opencode", "skills", ...p);

describe("targets", () => {
  it("offers the first configured workspace folder and the OpenCode global folder", () => {
    expect(workspaceTargets(env)).toEqual([
      {
        uri: "file:///repo",
        name: "repo",
        skillFolder: ".opencode/skills",
        harnessPresent: false,
      },
    ]);
    const globals = globalTargets(env);
    expect(globals.map((g) => g.id)).toEqual(
      GLOBAL_SKILL_FOLDERS.map((g) => g.id),
    );
    expect(globals).toEqual([
      {
        id: "opencode",
        label: "~/.config/opencode/skills",
        exists: true,
      },
    ]);
  });

  it("falls back to .opencode/skills when the setting is empty or unsafe", () => {
    expect(
      workspaceTargets({ ...env, skillFoldersSetting: "" })[0].skillFolder,
    ).toBe(".opencode/skills");
    expect(
      workspaceTargets({ ...env, skillFoldersSetting: "../evil" })[0]
        .skillFolder,
    ).toBe(".opencode/skills");
  });

  it("detects the harness folder", () => {
    fs.mkdirSync(path.join(root, "repo", "core", "harness"), {
      recursive: true,
    });
    expect(workspaceTargets(env)[0].harnessPresent).toBe(true);
  });

  it("resolves targets and refuses unknown ones", () => {
    expect(
      resolveTargetDirs(
        { kind: "workspace", workspaceUri: "file:///repo" },
        env,
      ),
    ).toEqual([path.join(root, "repo", ".opencode", "skills")]);
    expect(
      resolveTargetDirs(
        { kind: "global", folderIds: ["opencode", "bogus"] },
        env,
      ),
    ).toEqual([path.join(root, "home", ".config", "opencode", "skills")]);
    expect(() =>
      resolveTargetDirs(
        { kind: "workspace", workspaceUri: "file:///other" },
        env,
      ),
    ).toThrow();
  });
});

describe("installSkill", () => {
  it("writes every file plus provenance into each target", () => {
    const dirs = [
      path.join(root, "repo", ".opencode", "skills"),
      path.join(root, "home", ".config", "opencode", "skills"),
    ];
    const result = installSkill({
      name: "tracker",
      files,
      provenance: provenance(),
      parentDirs: dirs,
      replace: false,
    });
    expect(result).toEqual({
      ok: true,
      written: dirs.map((d) => path.join(d, "tracker")),
    });
    for (const d of dirs) {
      expect(
        fs.readFileSync(path.join(d, "tracker", "scripts", "run.sh"), "utf8"),
      ).toBe("echo");
      const saved = JSON.parse(
        fs.readFileSync(path.join(d, "tracker", PROVENANCE_FILE), "utf8"),
      );
      expect(saved).toMatchObject({ skillId: "hub/tracker", version: "1.0.0" });
      expect(fs.readdirSync(d)).toEqual(["tracker"]); // no temp folders left
    }
  });

  it("replaces a folder Flow added without asking", () => {
    const dirs = [path.join(root, "repo", ".opencode", "skills")];
    installSkill({
      name: "tracker",
      files,
      provenance: provenance(),
      parentDirs: dirs,
      replace: false,
    });
    fs.writeFileSync(wsSkill("tracker", "stale.txt"), "old");
    const result = installSkill({
      name: "tracker",
      files,
      provenance: provenance("1.2.0"),
      parentDirs: dirs,
      replace: false,
    });
    expect(result.ok).toBe(true);
    expect(fs.existsSync(wsSkill("tracker", "stale.txt"))).toBe(false);
    expect(
      JSON.parse(fs.readFileSync(wsSkill("tracker", PROVENANCE_FILE), "utf8"))
        .version,
    ).toBe("1.2.0");
  });

  it("reports a folder Flow didn't add as a conflict until the user confirms", () => {
    fs.mkdirSync(wsSkill("tracker"), { recursive: true });
    fs.writeFileSync(wsSkill("tracker", "mine.md"), "local edit");
    const dirs = [path.join(root, "repo", ".opencode", "skills")];
    const first = installSkill({
      name: "tracker",
      files,
      provenance: provenance(),
      parentDirs: dirs,
      replace: false,
    });
    expect(first).toEqual({ ok: false, conflicts: [wsSkill("tracker")] });
    expect(fs.readFileSync(wsSkill("tracker", "mine.md"), "utf8")).toBe(
      "local edit",
    );
    const second = installSkill({
      name: "tracker",
      files,
      provenance: provenance(),
      parentDirs: dirs,
      replace: true,
    });
    expect(second.ok).toBe(true);
    expect(fs.existsSync(wsSkill("tracker", "mine.md"))).toBe(false);
  });

  it("writes nothing when a file path would escape the skill folder", () => {
    const dirs = [path.join(root, "repo", ".opencode", "skills")];
    expect(() =>
      installSkill({
        name: "tracker",
        files: [
          ...files,
          { path: "../../evil.txt", content: Buffer.from("x") },
        ],
        provenance: provenance(),
        parentDirs: dirs,
        replace: false,
      }),
    ).toThrow(/Unsafe path/);
    expect(fs.readdirSync(dirs[0])).toEqual([]);
    expect(fs.existsSync(path.join(root, "repo", "evil.txt"))).toBe(false);
  });

  it("leaves no partial skill when one target can't be written", () => {
    const blocked = path.join(root, "home", "blocked");
    fs.writeFileSync(blocked, "a file, not a folder");
    const good = path.join(root, "repo", ".opencode", "skills");
    expect(() =>
      installSkill({
        name: "tracker",
        files,
        provenance: provenance(),
        parentDirs: [good, path.join(blocked, "skills")],
        replace: false,
      }),
    ).toThrow();
    expect(fs.existsSync(path.join(good, "tracker"))).toBe(false);
    expect(fs.readdirSync(good)).toEqual([]);
  });

  it("refuses an unsafe skill name", () => {
    expect(() =>
      installSkill({
        name: "../x",
        files,
        provenance: provenance(),
        parentDirs: [root],
        replace: false,
      }),
    ).toThrow();
  });
});

describe("listInstalledSkills and removeSkill", () => {
  beforeEach(() => {
    installSkill({
      name: "tracker",
      files,
      provenance: provenance(),
      parentDirs: [path.join(root, "repo", ".opencode", "skills")],
      replace: false,
    });
    for (const [dir, name] of [
      [path.join(root, "repo", ".opencode", "skills"), "flow-markdown"],
      [
        path.join(root, "home", ".config", "opencode", "skills"),
        "business-logic",
      ],
      [path.join(root, "home", ".config", "opencode", "skills"), "hand-made"],
    ]) {
      fs.mkdirSync(path.join(dir, name), { recursive: true });
      fs.writeFileSync(path.join(dir, name, "SKILL.md"), "# x");
    }
    fs.mkdirSync(
      path.join(root, "home", ".config", "opencode", "skills", "not-a-skill"),
    );
  });

  it("lists skills in workspace and global folders with who manages them", () => {
    const installed = listInstalledSkills(env);
    const byName = Object.fromEntries(installed.map((s) => [s.name, s]));
    expect(Object.keys(byName).sort()).toEqual([
      "business-logic",
      "flow-markdown",
      "hand-made",
      "tracker",
    ]);
    expect(byName.tracker).toMatchObject({
      location: "workspace",
      folderLabel: ".opencode/skills",
      managedBy: "flow",
      skillId: "hub/tracker",
      version: "1.0.0",
    });
    expect(byName["flow-markdown"].managedBy).toBe("flow-builtin");
    expect(byName["business-logic"]).toMatchObject({
      location: "global",
      folderLabel: "~/.config/opencode/skills",
      managedBy: "unknown",
    });
    expect(byName["hand-made"].managedBy).toBe("unknown");
  });

  it("removes only skills Flow added", () => {
    const installed = listInstalledSkills(env);
    const tracker = installed.find((s) => s.name === "tracker");
    const mine = installed.find((s) => s.name === "hand-made");
    expect(() => removeSkill(mine?.id ?? "", env)).toThrow(/not added by/);
    expect(() => removeSkill(path.join(root, "repo"), env)).toThrow();
    removeSkill(tracker?.id ?? "", env);
    expect(fs.existsSync(wsSkill("tracker"))).toBe(false);
    expect(
      fs.existsSync(
        path.join(root, "home", ".config", "opencode", "skills", "hand-made"),
      ),
    ).toBe(true);
  });
});
