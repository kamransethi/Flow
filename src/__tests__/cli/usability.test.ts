/** @jest-environment node */
/**
 * Follow-up CLI usability regressions from the sandbox review (spec 217):
 * BOM frontmatter writes, case-insensitive property filters, clear missing-note
 * errors, workspace-relative inputs, health diagnostics and argument guards.
 */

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
      (await run(["add-tag", "bom", "newtag"], ws, ws, storageRoot)).code,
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
          ["set-property", "bom", "status", "active"],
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
      ["list", "--property", "STATUS", "--value", "DONE"],
      ws,
      ws,
      storageRoot,
    );
    expect(listed.body).toMatchObject({
      total: 1,
      results: [{ path: "note.md", value: "done" }],
    });
    const unlinked = await run(
      ["unlinked", "--limit", "1", "--offset", "0"],
      ws,
      ws,
      storageRoot,
    );
    expect(unlinked.body).toMatchObject({ limit: 1, offset: 0 });
    const inherited = await run(
      ["list", "--property", "constructor", "--value", "x"],
      ws,
      ws,
      storageRoot,
    );
    expect(inherited.code).toBe(0);
    expect(inherited.body).toMatchObject({ total: 0, results: [] });
  });

  it("reports missing write targets clearly and resolves template basenames", async () => {
    const { ws, storageRoot } = makeVault();
    for (const args of [
      ["update-note", "Nope", "--content", "x"],
      ["link", "Nope", "note"],
      ["add-tag", "Nope", "tag1"],
    ]) {
      const res = await run(args, ws, ws, storageRoot);
      expect(res.code).toBe(1);
      expect(res.err).toContain("not found");
      expect(res.err).not.toContain("must be a Markdown note");
    }

    const created = await run(
      ["new-note", "ideas/T1", "--template", "Meeting", "--title", "Hello"],
      ws,
      ws,
      storageRoot,
    );
    expect(created.code).toBe(0);
    expect(fs.readFileSync(path.join(ws, "ideas", "T1.md"), "utf8")).toBe(
      "# Hello\n",
    );
    const missingTemplate = await run(
      ["new-note", "ideas/T2", "--template", "Ghost"],
      ws,
      ws,
      storageRoot,
    );
    expect(missingTemplate.code).toBe(1);
    expect(missingTemplate.err).toContain("not found");
    const conflict = await run(
      ["new-note", "ideas/T3", "--template", "Meeting", "--content", "x"],
      ws,
      ws,
      storageRoot,
    );
    expect(conflict.code).toBe(1);
    expect(conflict.err).toContain("not both");
  });

  it("resolves --from-file relative to the workspace from another cwd", async () => {
    const { root, ws, storageRoot } = makeVault();
    fs.writeFileSync(path.join(ws, "snippet.txt"), "# Replaced\n");
    const res = await run(
      ["update-note", "note", "--from-file", "snippet.txt"],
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
    const first = await run(["index"], ws, ws, storageRoot);
    expect(first.body).toMatchObject({ reindexed: true });
    const second = await run(["index"], ws, ws, storageRoot);
    expect(second.body).toMatchObject({ reindexed: false });
    const human = await runCli(["index", "--workspace", ws], {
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
    const code = await runCli(["overview", "--workspace", ws, "--json"], {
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
    const implicit = await runCli(["overview", "--json"], {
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
      ["issues", "broken_links", "extra"],
      ws,
      ws,
      storageRoot,
    );
    expect(extra.code).toBe(1);
    expect(extra.err).toContain("Too many arguments");
    const extraDoc = await run(["doc", "note", "extra"], ws, ws, storageRoot);
    expect(extraDoc.code).toBe(1);
    expect(extraDoc.err).toContain("Too many arguments");
    const dash = await run(
      ["search", "--query", "--dash"],
      ws,
      ws,
      storageRoot,
    );
    expect(dash.code).toBe(1);
    expect(dash.err).toContain("--query=<value>");
  });
});
