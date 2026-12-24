/** @jest-environment node */
/**
 * ADR 0033: release dry-run orchestration in a temporary repo — no network,
 * no credentials, no docs build, no writes; product sets must include the
 * package identity; extra IDs are listed with their own VSIX paths.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

const REPO = path.resolve(__dirname, "../..");
const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.test",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.test",
};

let root: string;

function git(args: string[]): string {
  const run = spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
    env: GIT_ENV,
  });
  if (run.status !== 0) throw new Error(`git ${args.join(" ")}: ${run.stderr}`);
  return run.stdout.trim();
}

function setup(pkg: Record<string, unknown>, changelog: string): void {
  root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "release-dry-run-")),
  );
  git(["init", "-q", "-b", "develop"]);
  fs.mkdirSync(path.join(root, "scripts", "lib"), { recursive: true });
  fs.copyFileSync(
    path.join(REPO, "scripts", "release.mjs"),
    path.join(root, "scripts", "release.mjs"),
  );
  fs.cpSync(
    path.join(REPO, "scripts", "lib"),
    path.join(root, "scripts", "lib"),
    { recursive: true },
  );
  fs.writeFileSync(
    path.join(root, "package.json"),
    `${JSON.stringify(pkg, null, 2)}\n`,
  );
  fs.writeFileSync(path.join(root, "CHANGELOG.md"), changelog);
  git(["add", "."]);
  git(["commit", "-q", "-m", "initial"]);
}

afterEach(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true });
  root = "";
});

const PKG = {
  name: "gpt-ai-markdown-editor",
  publisher: "kamransethi",
  version: "2026.1.1",
};
const NOTES = `# Changelog

## [Unreleased]

### Added

- A new thing.

---

## [2026.1.1] — 2026-01-01

### Added

- Old.
`;

function release(args: string[]) {
  return spawnSync(
    process.execPath,
    [path.join(root, "scripts", "release.mjs"), ...args],
    { cwd: root, encoding: "utf8", env: GIT_ENV },
  );
}

describe("release.mjs dry-run", () => {
  it("prints version, commits, notes and product paths without credentials or writes", () => {
    setup(PKG, NOTES);
    const before = git(["status", "--porcelain"]);
    const r = release(["--dry-run"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Version: 2026.1.1");
    expect(r.stdout).toContain("kamransethi.gpt-ai-markdown-editor (primary)");
    expect(r.stdout).toContain("releases/v");
    expect(r.stdout).toContain("Commits since the first commit");
    expect(r.stdout).toContain("A new thing.");
    expect(git(["status", "--porcelain"])).toBe(before);
    expect(fs.existsSync(path.join(root, "releases"))).toBe(false);
  });

  it("lists extra product IDs with their own VSIX path", () => {
    setup(PKG, NOTES);
    const r = release([
      "--dry-run",
      "--product-id",
      "kamransethi.gpt-ai-markdown-editor",
      "--product-id",
      "legacy-publisher.gpt-ai-markdown-editor",
    ]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("kamransethi.gpt-ai-markdown-editor (primary)");
    expect(r.stdout).toContain(
      "legacy-publisher.gpt-ai-markdown-editor → releases/v",
    );
    expect(r.stdout).toContain("legacy-publisher.gpt-ai-markdown-editor-");
  });

  it("rejects a product set that omits the package identity", () => {
    setup(PKG, NOTES);
    const r = release([
      "--dry-run",
      "--product-id",
      "legacy-publisher.gpt-ai-markdown-editor",
    ]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(
      "must include the package identity kamransethi.gpt-ai-markdown-editor",
    );
  });

  it("previews an empty [Unreleased] instead of failing before notes are drafted", () => {
    setup(
      PKG,
      "# Changelog\n\n## [Unreleased]\n\n_Nothing yet._\n\n---\n\n## [2026.1.1]\n\n- Old.\n",
    );
    const r = release(["--dry-run"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('CHANGELOG.md "## [Unreleased]" is empty');
  });
});
