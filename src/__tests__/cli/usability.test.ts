/** @jest-environment node */
/** CLI usability regressions under the canonical command surface. */

import { afterEach, describe, expect, it } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { runCli } from "../../cli/program";

const cleanup: string[] = [];
afterEach(() => {
  for (const dir of cleanup.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeVault(): { root: string; ws: string; storageRoot: string } {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-usability-")),
  );
  cleanup.push(root);
  const ws = path.join(root, "vault");
  fs.mkdirSync(path.join(ws, ".vscode"), { recursive: true });
  fs.writeFileSync(
    path.join(ws, ".vscode", "settings.json"),
    JSON.stringify({ "flow.indexer.fullTextSearch": true }),
  );
  fs.mkdirSync(path.join(ws, "templates"), { recursive: true });
  fs.writeFileSync(path.join(ws, "templates", "Meeting.md"), "# {{title}}\n");
  fs.writeFileSync(
    path.join(ws, "note.md"),
    "---\ntitle: One\nstatus: done\n---\n# One\n\nBody with [[note]].\n",
  );
  fs.writeFileSync(
    path.join(ws, "bom.md"),
    "\uFEFF---\ntitle: BOM Note\ntags: [orig]\n---\n\n# BOM\n",
  );
  fs.writeFileSync(path.join(ws, "lone.md"), "# Lone\n");
  return { root, ws, storageRoot: path.join(root, "cache") };
}

async function run(
  args: string[],
  cwd: string,
  ws: string,
  storageRoot: string,
): Promise<{ code: number; out: string; err: string; body: unknown }> {
  let out = "";
  let err = "";
  const code = await runCli([...args, "--workspace", ws, "--json"], {
    stdout: (t) => {
      out += t;
    },
    stderr: (t) => {
      err += t;
    },
    cwd,
    env: {},
    storageRoot,
  });
  let body: unknown;
  try {
    body = JSON.parse(out);
  } catch {
    body = undefined;
  }
  return { code, out, err, body };
}

describe("CLI usability fixes", () => {
  it("edits BOM frontmatter in place without losing metadata", async () => {
    const { ws, storageRoot } = makeVault();
    expect(
      (
        await run(
          ["add-tag", "--file", "bom.md", "--tag", "newtag"],
          ws,
          ws,
          storageRoot,
        )
      ).code,
    ).toBe(0);
    let text = fs.readFileSync(path.join(ws, "bom.md"), "utf8");
    expect(text.startsWith("\uFEFF---\n")).toBe(true);
    expect(text.split("\uFEFF")).toHaveLength(2);
    expect(text).toContain("title: BOM Note");
    expect(text).toContain("orig");
    expect(text).toContain("newtag");
    expect((text.slice(1).match(/^---$/gm) ?? []).length).toBe(2);

    expect(
      (
        await run(
          [
            "set-property",
            "--file",
            "bom.md",
            "--key",
            "status",
            "--value",
            "active",
          ],
          ws,
          ws,
          storageRoot,
        )
      ).code,
    ).toBe(0);
    text = fs.readFileSync(path.join(ws, "bom.md"), "utf8");
    expect(text.startsWith("\uFEFF---\n")).toBe(true);
    expect(text.split("\uFEFF")).toHaveLength(2);
    expect(text).toContain("status: active");
    expect(text).toContain("title: BOM Note");
    expect((text.slice(1).match(/^---$/gm) ?? []).length).toBe(2);
  });

  it("matches property keys case-insensitively and returns paging metadata", async () => {
    const { ws, storageRoot } = makeVault();
    const listed = await run(
      ["list-docs", "--property", "STATUS", "--value", "DONE"],
      ws,
      ws,
      storageRoot,
    );
    expect(listed.body).toMatchObject({
      total: 1,
      results: [{ path: "note.md", value: "done" }],
    });
    const unlinked = await run(
      [
        "find-issues",
        "--kind",
        "unlinked_docs",
        "--limit",
        "1",
        "--offset",
        "0",
      ],
      ws,
      ws,
      storageRoot,
    );
    expect(unlinked.body).toMatchObject({ limit: 1, offset: 0 });
    const inherited = await run(
      ["list-docs", "--property", "constructor", "--value", "x"],
      ws,
      ws,
      storageRoot,
    );
    expect(inherited.code).toBe(0);
    expect(inherited.body).toMatchObject({ total: 0, results: [] });
  });

  it("prints doctor help with its default table and exit-code contract", async () => {
    const { ws, storageRoot } = makeVault();
    let out = "";
    const code = await runCli(["help", "doctor"], {
      stdout: (t) => {
        out += t;
      },
      stderr: () => {},
      cwd: ws,
      env: {},
      storageRoot,
    });
    expect(code).toBe(0);
    expect(out).toContain("Usage: flow doctor");
    expect(out).toContain("flow doctor --json");
    expect(out).toContain("human table");
    expect(out).toContain("core check");
  });

  it("reports missing write targets clearly and resolves template basenames", async () => {
    const { ws, storageRoot } = makeVault();
    for (const args of [
      ["update-note", "--file", "Nope", "--content", "x"],
      ["add-related-link", "--file", "Nope", "--target", "note"],
      ["add-tag", "--file", "Nope", "--tag", "tag1"],
    ]) {
      const res = await run(args, ws, ws, storageRoot);
      expect(res.code).toBe(1);
      expect(res.err).toContain("not found");
      expect(res.err).not.toContain("must be a Markdown note");
    }

    const created = await run(
      [
        "create-note",
        "--path",
        "ideas/T1",
        "--template",
        "Meeting",
        "--title",
        "Hello",
      ],
      ws,
      ws,
      storageRoot,
    );
    expect(created.code).toBe(0);
    expect(fs.readFileSync(path.join(ws, "ideas", "T1.md"), "utf8")).toBe(
      "# Hello\n",
    );
    const missingTemplate = await run(
      ["create-note", "--path", "ideas/T2", "--template", "Ghost"],
      ws,
      ws,
      storageRoot,
    );
    expect(missingTemplate.code).toBe(1);
    expect(missingTemplate.err).toContain("not found");
    const both = await run(
      [
        "create-note",
        "--path",
        "ideas/T3",
        "--template",
        "Meeting",
        "--content",
        "Body.",
      ],
      ws,
      ws,
      storageRoot,
    );
    expect(both.code).toBe(0);
    expect(fs.readFileSync(path.join(ws, "ideas", "T3.md"), "utf8")).toBe(
      "# T3\nBody.",
    );
  });

  it("resolves --from-file relative to the workspace from another cwd", async () => {
    const { root, ws, storageRoot } = makeVault();
    fs.writeFileSync(path.join(ws, "snippet.txt"), "# Replaced\n");
    const res = await run(
      ["update-note", "--file", "note.md", "--from-file", "snippet.txt"],
      root,
      ws,
      storageRoot,
    );
    expect(res.code).toBe(0);
    expect(fs.readFileSync(path.join(ws, "note.md"), "utf8")).toBe(
      "# Replaced\n",
    );
  });

  it("reports fresh indexes honestly and warns on malformed settings", async () => {
    const { ws, storageRoot } = makeVault();
    const first = await run(["index-vault"], ws, ws, storageRoot);
    expect(first.body).toMatchObject({ reindexed: true });
    const second = await run(["index-vault"], ws, ws, storageRoot);
    expect(second.body).toMatchObject({ reindexed: false });
    const human = await runCli(["index-vault", "--workspace", ws], {
      stdout: () => undefined,
      stderr: () => undefined,
      cwd: ws,
      env: {},
      storageRoot,
    });
    expect(human).toBe(0);

    let out = "";
    let err = "";
    fs.writeFileSync(
      path.join(ws, ".vscode", "settings.json"),
      '{ "flow.indexer.indexedFileTypes": [ broken',
    );
    const code = await runCli(["vault-overview", "--workspace", ws, "--json"], {
      stdout: (t) => {
        out += t;
      },
      stderr: (t) => {
        err += t;
      },
      cwd: ws,
      env: {},
      storageRoot,
    });
    expect(code).toBe(0);
    expect(JSON.parse(out)).toMatchObject({ documents: expect.any(Number) });
    expect(err).toContain("malformed workspace settings");
  });

  it("refuses implicit container cwds, extra arguments and explains dash values", async () => {
    const { ws, storageRoot } = makeVault();
    const container = path.dirname(ws);
    fs.writeFileSync(path.join(container, "body.md"), "# Body\n");
    let err = "";
    const implicit = await runCli(["vault-overview", "--json"], {
      stdout: () => undefined,
      stderr: (t) => {
        err += t;
      },
      cwd: container,
      env: {},
      storageRoot,
    });
    expect(implicit).toBe(1);
    expect(err).toContain("Not a Flow vault");

    const extra = await run(
      ["find-issues", "--kind", "broken_links", "extra"],
      ws,
      ws,
      storageRoot,
    );
    expect(extra.code).toBe(2);
    expect(extra.err).toContain("Too many arguments");
    const extraDoc = await run(
      ["get-doc", "note", "extra"],
      ws,
      ws,
      storageRoot,
    );
    expect(extraDoc.code).toBe(2);
    expect(extraDoc.err).toContain("Too many arguments");
    const dash = await run(
      ["search-docs", "--query", "--dash"],
      ws,
      ws,
      storageRoot,
    );
    expect(dash.code).toBe(2);
    expect(dash.err).toContain("--query=<value>");
  });
});
