/** @jest-environment node */
/**
 * Spec 199: the changed-file encoding check that catches the PowerShell
 * Get-Content/Set-Content damage (mojibake U+FFFD, a newly added UTF-8 BOM).
 * Contract: `node harness/checks/lint-encoding.js [--staged]` exits 1 and names
 * the file, or exits 0. `--staged` checks the index blob the commit would
 * land; changed-files scope keeps the legacy BOMs untouched.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

const REPO = path.resolve(__dirname, "../..");
const SCRIPT = path.join(REPO, "harness/checks/lint-encoding.js");
const BOM = "\uFEFF";
const REPLACEMENT = "\uFFFD";

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "lint-encoding-"));
  git(["init", "-q", "-b", "develop"]);
  git(["config", "user.email", "test@example.com"]);
  git(["config", "user.name", "Test"]);
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function git(args: string[]): void {
  const r = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (r.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
  }
}

function write(rel: string, content: string | Buffer): void {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function stage(...rels: string[]): void {
  git(["add", "--", ...rels]);
}

function commit(message: string): void {
  git(["commit", "-q", "-m", message]);
}

function runIn(
  cwd: string,
  ...args: string[]
): { status: number | null; output: string } {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd,
    encoding: "utf8",
  });
  return { status: r.status, output: r.stdout + r.stderr };
}

function run(...args: string[]): { status: number | null; output: string } {
  return runIn(root, ...args);
}

describe("lint-encoding --staged", () => {
  it("fails a staged new file that begins with a UTF-8 BOM", () => {
    write("docs/a.md", BOM + "hello\n");
    stage("docs/a.md");
    const r = run("--staged");
    expect(r.status).toBe(1);
    expect(r.output).toContain("docs/a.md");
    expect(r.output).toContain("BOM");
  });

  it("fails a staged file that gains a BOM over its committed base", () => {
    write("docs/a.md", "hello\n");
    stage("docs/a.md");
    commit("base");
    write("docs/a.md", BOM + "hello\n");
    stage("docs/a.md");
    const r = run("--staged");
    expect(r.status).toBe(1);
    expect(r.output).toContain("docs/a.md");
  });

  it("passes a touched file that keeps its committed BOM", () => {
    write("legacy.ts", BOM + "export const a = 1;\n");
    stage("legacy.ts");
    commit("base");
    write("legacy.ts", BOM + "export const a = 2;\n");
    stage("legacy.ts");
    expect(run("--staged").status).toBe(0);
  });

  it("fails a staged file containing U+FFFD", () => {
    write("src/x.ts", `export const s = "bad${REPLACEMENT}";\n`);
    stage("src/x.ts");
    const r = run("--staged");
    expect(r.status).toBe(1);
    expect(r.output).toContain("U+FFFD");
    expect(r.output).toContain("src/x.ts");
  });

  it("passes clean staged text and says so", () => {
    write("src/x.ts", "export const s = 1;\n");
    stage("src/x.ts");
    const r = run("--staged");
    expect(r.status).toBe(0);
    expect(r.output).toContain("No encoding corruption");
  });

  it("allows U+FFFD in the listed test fixtures", () => {
    write(
      "src/__tests__/extensions/frontmatter/frontmatter.test.ts",
      `const s = "${REPLACEMENT}";\n`,
    );
    stage("src/__tests__/extensions/frontmatter/frontmatter.test.ts");
    expect(run("--staged").status).toBe(0);
  });

  it("skips binary files by extension and by NUL bytes", () => {
    // A PDF has no NUL in its first 8 KB, so the extension list must skip it.
    write("assets/x.pdf", Buffer.from([0xef, 0xbb, 0xbf, 0x41, 0x42]));
    write("assets/y.bin", Buffer.from([0xef, 0xbb, 0xbf, 0x00, 0x41]));
    stage("assets/x.pdf", "assets/y.bin");
    expect(run("--staged").status).toBe(0);
  });

  it("checks the staged index blob, not the working tree", () => {
    write("src/x.ts", "export const s = 1;\n");
    stage("src/x.ts");
    commit("base");

    // Clean in the index, corrupted in the working tree: nothing to commit.
    write("src/x.ts", `export const s = "bad${REPLACEMENT}";\n`);
    expect(run("--staged").status).toBe(0);

    // Corrupted in the index, cleaned afterwards in the working tree: the
    // commit would still land the corruption.
    stage("src/x.ts");
    write("src/x.ts", "export const s = 2;\n");
    const r = run("--staged");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/x.ts");
  });

  it("passes a renamed file that keeps its base BOM", () => {
    write("legacy.ts", BOM + "export const a = 1;\n");
    stage("legacy.ts");
    commit("base");
    git(["mv", "legacy.ts", "renamed.ts"]);
    expect(run("--staged").status).toBe(0);
  });

  it("does not fail on a staged file deleted from the working tree", () => {
    write("src/gone.ts", "export const s = 1;\n");
    stage("src/gone.ts");
    fs.rmSync(path.join(root, "src/gone.ts"));
    expect(run("--staged").status).toBe(0);
  });

  it("fails outside a git repository", () => {
    const plain = fs.mkdtempSync(
      path.join(os.tmpdir(), "lint-encoding-plain-"),
    );
    try {
      const r = runIn(plain, "--staged");
      expect(r.status).toBe(1);
      expect(r.output).toContain("git repository");
    } finally {
      fs.rmSync(plain, { recursive: true, force: true });
    }
  });
});

describe("lint-encoding (default merge-base mode)", () => {
  it("passes on develop itself", () => {
    write("src/x.ts", "export const s = 1;\n");
    stage("src/x.ts");
    commit("base");
    expect(run().status).toBe(0);
  });

  it("fails a branch change that adds a BOM and passes a clean change", () => {
    write("src/x.ts", "export const s = 1;\n");
    stage("src/x.ts");
    commit("base");
    git(["checkout", "-q", "-b", "feat"]);
    write("src/x.ts", BOM + "export const s = 2;\n");
    const bad = run();
    expect(bad.status).toBe(1);
    expect(bad.output).toContain("src/x.ts");

    write("src/x.ts", "export const s = 2;\n");
    expect(run().status).toBe(0);
  });

  it("passes a renamed file that keeps its base BOM on a branch", () => {
    write("legacy.ts", BOM + "export const a = 1;\n");
    stage("legacy.ts");
    commit("base");
    git(["checkout", "-q", "-b", "feat"]);
    git(["mv", "legacy.ts", "renamed.ts"]);
    expect(run().status).toBe(0);
  });

  it("runs from a subdirectory of the repository", () => {
    write("src/x.ts", "export const s = 1;\n");
    stage("src/x.ts");
    commit("base");
    git(["checkout", "-q", "-b", "feat"]);
    write("src/x.ts", BOM + "export const s = 2;\n");
    const r = runIn(path.join(root, "src"));
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/x.ts");
  });

  it("fails with a clear message when develop is missing", () => {
    git(["branch", "-m", "develop", "main"]);
    write("src/x.ts", "export const s = 1;\n");
    stage("src/x.ts");
    commit("base");
    const r = run();
    expect(r.status).toBe(1);
    expect(r.output).toContain("develop");
  });
});

describe("wiring", () => {
  it("runs the check staged from the pre-commit hook", () => {
    const hook = fs.readFileSync(
      path.join(REPO, "harness/githooks/pre-commit"),
      "utf8",
    );
    expect(hook).toMatch(/lint-encoding\.js\s+--staged/);
  });

  it("registers lint:encoding as an npm script and a lint:all member", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(REPO, "package.json"), "utf8"),
    ) as { scripts: Record<string, string> };
    expect(pkg.scripts["lint:encoding"]).toContain(
      "harness/checks/lint-encoding.js",
    );
    expect(pkg.scripts["lint:all"]).toContain("npm run lint:encoding");
  });
});
