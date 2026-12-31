/** @jest-environment node */
/**
 * Root LF policy: .gitattributes/.editorconfig keep the repo LF, Jest ignores
 * system Git config, and git helpers used by harness scripts pin
 * core.autocrlf=false so a Windows system config cannot turn temp repos CRLF.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";
import { cleanGitEnv } from "../../src/__tests__/helpers/gitEnv";

const REPO = path.resolve(__dirname, "../..");
const requireFn = createRequire(__filename);
const { git } = requireFn(
  path.join(REPO, "harness/lib/worktreeCleanup.js"),
) as {
  git(cwd: string, args: string[]): string;
};
const { lfGitEnv } = requireFn(path.join(REPO, "scripts/lib/lfGitEnv.js")) as {
  lfGitEnv(base?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
};

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "flow-lf-"));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function rawGit(args: string[], cwd = root): void {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (
      key === "GIT_CONFIG_COUNT" ||
      key === "GIT_CONFIG_PARAMETERS" ||
      key.startsWith("GIT_CONFIG_KEY_") ||
      key.startsWith("GIT_CONFIG_VALUE_")
    ) {
      delete env[key];
    }
  }
  const r = spawnSync("git", args, { cwd, encoding: "utf8", env });
  if (r.status !== 0)
    throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
}

function initRepo(autocrlf: boolean): void {
  rawGit(["init", "-q", "-b", "develop"]);
  rawGit(["config", "user.name", "Test"]);
  rawGit(["config", "user.email", "test@example.com"]);
  rawGit(["config", "core.autocrlf", String(autocrlf)]);
}

describe("repo LF policy", () => {
  it("declares root LF rules in .editorconfig and .gitattributes", () => {
    const editorconfig = fs.readFileSync(
      path.join(REPO, ".editorconfig"),
      "utf8",
    );
    const gitattributes = fs.readFileSync(
      path.join(REPO, ".gitattributes"),
      "utf8",
    );
    expect(editorconfig).toMatch(/^root\s*=\s*true$/m);
    expect(editorconfig).toMatch(/^end_of_line\s*=\s*lf$/m);
    expect(gitattributes).toMatch(/^\*\s+text=auto\s+eol=lf$/m);
    expect(gitattributes).toMatch(/^\*\.sh\s+text\s+eol=lf$/m);
    expect(gitattributes).toMatch(/^\*\.ps1\s+text\s+eol=lf$/m);
  });

  it("ignores system git config in Jest and pins LF in test env helpers", () => {
    const jestConfig = fs.readFileSync(
      path.join(REPO, "jest.config.js"),
      "utf8",
    );
    expect(jestConfig).toContain("GIT_CONFIG_NOSYSTEM");
    const base = {
      ...process.env,
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "safe.directory",
      GIT_CONFIG_VALUE_0: "/example",
    };
    const env = lfGitEnv(base);
    expect(env.GIT_CONFIG_COUNT).toBe("2");
    expect(env.GIT_CONFIG_KEY_0).toBe("safe.directory");
    expect(env.GIT_CONFIG_KEY_1).toBe("core.autocrlf");
    expect(env.GIT_CONFIG_VALUE_1).toBe("false");
    const testEnv = cleanGitEnv(base);
    expect(testEnv.GIT_CONFIG_NOSYSTEM).toBe("1");
    expect(testEnv.GIT_CONFIG_COUNT).toBe("2");
    expect(testEnv.GIT_CONFIG_KEY_1).toBe("core.autocrlf");
    expect(testEnv.GIT_CONFIG_VALUE_1).toBe("false");
  });

  it("harness git pins LF even when local core.autocrlf=true", () => {
    initRepo(true);
    fs.writeFileSync(path.join(root, "a.md"), "# A\n\nline\n");
    git(root, ["add", "a.md"]);
    git(root, ["commit", "-q", "-m", "init"]);
    // Prove the repo would produce CRLF under core.autocrlf=true.
    fs.rmSync(path.join(root, "a.md"));
    rawGit(["checkout", "--", "a.md"]);
    expect(fs.readFileSync(path.join(root, "a.md"), "utf8")).toContain("\r\n");
    // The harness helper overrides it back to LF.
    git(root, ["checkout", "--", "a.md"]);
    expect(fs.readFileSync(path.join(root, "a.md"), "utf8")).not.toContain(
      "\r",
    );
  });
});
