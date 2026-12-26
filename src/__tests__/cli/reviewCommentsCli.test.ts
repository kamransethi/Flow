/** @jest-environment node */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { runCli } from "../../cli/program";

let root: string;
let ws: string;
let storageRoot: string;

beforeEach(() => {
  root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-comments-")),
  );
  ws = path.join(root, "vault");
  storageRoot = path.join(root, "storage");
  fs.mkdirSync(path.join(ws, ".vscode"), { recursive: true });
  fs.writeFileSync(path.join(ws, ".vscode/settings.json"), "{}");
  fs.writeFileSync(
    path.join(ws, "plan.md"),
    "# Plan\n\nShip in March. %% Dana: Confirm the date. %%\n\n%% Priya: Add a source. %%\n",
  );
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

async function run(
  args: string[],
): Promise<{ code: number; out: string; body: unknown }> {
  let out = "";
  let err = "";
  const code = await runCli([...args, "--workspace", ws, "--json"], {
    stdout: (t) => (out += t),
    stderr: (t) => (err += t),
    cwd: ws,
    env: {},
    storageRoot,
  });
  let body: unknown;
  try {
    body = JSON.parse(out);
  } catch {
    body = undefined;
  }
  return { code, out: out + err, body };
}

describe("flow comments CLI", () => {
  it("prints the shared review comment shape", async () => {
    const result = await run(["comments", "plan"]);
    expect(result.code).toBe(0);
    expect(result.body).toMatchObject({
      file: "plan.md",
      total: 2,
    });
    expect(
      (result.body as { comments: Array<Record<string, unknown>> }).comments[0],
    ).toMatchObject({
      id: "R1",
      kind: "inline",
      line: 3,
      author: "Dana",
      text: "Confirm the date.",
      raw: "%% Dana: Confirm the date. %%",
    });
  });

  it("honors --limit and --offset", async () => {
    const result = await run([
      "comments",
      "plan",
      "--limit",
      "1",
      "--offset",
      "1",
    ]);
    expect(result.code).toBe(0);
    expect(result.body).toMatchObject({ total: 2 });
    const comments = (result.body as { comments: Array<{ id: string }> })
      .comments;
    expect(comments.map((c) => c.id)).toEqual(["R2"]);
  });

  it("prints file and found:false with exit 1 for a missing note", async () => {
    const result = await run(["comments", "missing"]);
    expect(result.code).toBe(1);
    expect(result.body).toMatchObject({ found: false, file: "missing" });
    expect(result.body).not.toHaveProperty("doc");
  });

  it("reports ambiguous notes with the same file key", async () => {
    fs.mkdirSync(path.join(ws, "sub"), { recursive: true });
    fs.writeFileSync(path.join(ws, "sub", "plan.md"), "# Other plan\n");
    const result = await run(["comments", "sub/plan"]);
    expect(result.code).toBe(0);
    expect(result.body).toMatchObject({ file: "sub/plan.md" });
    const ambiguous = await run(["comments", "plan"]);
    expect(ambiguous.code).toBe(1);
    expect(ambiguous.body).toMatchObject({
      found: false,
      ambiguous: true,
      file: "plan",
    });
    expect(ambiguous.body).not.toHaveProperty("doc");
  });

  it("lists comments in the CLI help", async () => {
    let out = "";
    const code = await runCli(["help"], {
      stdout: (t) => (out += t),
      stderr: () => {},
      cwd: ws,
      env: {},
      storageRoot,
    });
    expect(code).toBe(0);
    expect(out).toContain("comments <note>");
    expect(out).toContain("review comments");
  });
});
