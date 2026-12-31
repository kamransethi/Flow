/** @jest-environment node */
/**
 * Root LF policy: .gitattributes/.editorconfig keep the repo LF, and git
 * helpers used by harness scripts pin core.autocrlf=false so a Windows
 * system config (core.autocrlf=true) cannot turn temp repos CRLF.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const { git } = createRequire(__filename)(
  path.join(REPO, "harness/lib/worktreeCleanup.js"),
) as {
  git(cwd: string, args: string[]): string;
};

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "flow-lf-"));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function rawGit(args: string[], cwd = root): void {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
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
  it("declares root .editorconfig LF and .gitattributes LF rules", () => {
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
