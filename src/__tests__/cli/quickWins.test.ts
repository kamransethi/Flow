/** @jest-environment node */
/**
 * CLI release-readiness quick wins (spec 229): version/build identity, help
 * sync, did-you-mean/usage, unified flag errors, JSON errors, fresh index
 * wording and docs parity.
 */

import { afterEach, describe, expect, it } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { runCli } from "../../cli/program";
import { HELP, COMMAND_HELP } from "../../cli/help";
import { CLI_BUILD, CLI_VERSION, formatCliVersion } from "../../cli/version";

const cleanup: string[] = [];
afterEach(() => {
  for (const dir of cleanup.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeVault(): { ws: string; storageRoot: string } {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-quick-")),
  );
  cleanup.push(root);
  const ws = path.join(root, "vault");
  fs.mkdirSync(path.join(ws, ".vscode"), { recursive: true });
  fs.writeFileSync(path.join(ws, ".vscode", "settings.json"), "{}");
  fs.writeFileSync(path.join(ws, "note.md"), "# Note\n");
  return { ws, storageRoot: path.join(root, "cache") };
}

async function run(
  args: string[],
  ws: string,
  storageRoot: string,
): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const code = await runCli(args, {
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
  return { code, out, err };
}

describe("CLI quick wins", () => {
  it("prints version and build identity for --version/-V and JSON", async () => {
    const { ws, storageRoot } = makeVault();
    expect(formatCliVersion("2026.12.2401", "abc1234")).toBe(
      "flow 2026.12.2401 (build abc1234)",
    );
    for (const flag of ["--version", "-V"]) {
      const res = await run([flag], ws, storageRoot);
      expect(res.code).toBe(0);
      expect(res.out).toContain(formatCliVersion(CLI_VERSION, CLI_BUILD));
      expect(res.err).toBe("");
    }
    const json = await run(["--version", "--json"], ws, storageRoot);
    expect(json.code).toBe(0);
    expect(JSON.parse(json.out)).toEqual({
      version: CLI_VERSION,
      build: CLI_BUILD,
    });
  });

  it("serves help --help and documents working global flags", async () => {
    const { ws, storageRoot } = makeVault();
    const overall = await run(["--help"], ws, storageRoot);
    expect(overall.code).toBe(0);
    expect(overall.out).toContain("flow <command>");
    const res = await run(["help", "--help"], ws, storageRoot);
    expect(res.code).toBe(0);
    expect(res.out).toContain("flow help [command]");
    for (const token of [
      "--workspace",
      "--json",
      "--help",
      "-h",
      "--version",
      "-V",
      "--flag=value",
    ]) {
      expect(HELP).toContain(token);
    }
    expect(HELP).not.toContain("examples");
    for (const command of Object.keys(COMMAND_HELP)) {
      const help = await run(["help", command], ws, storageRoot);
      expect(help.code).toBe(0);
      if (command === "mcp") {
        expect(help.out).toContain("--help");
      } else if (command !== "help") {
        expect(help.out).toContain("--workspace");
        expect(help.out).toContain("--json");
      }
    }
  });

  it("suggests close commands/flags and includes a usage hint", async () => {
    const { ws, storageRoot } = makeVault();
    const command = await run(["dco", "--workspace", ws], ws, storageRoot);
    expect(command.code).toBe(1);
    expect(command.err).toContain('Unknown command "dco"');
    expect(command.err).toContain('Did you mean "doc"');
    expect(command.err).toContain("flow help");
    const mcp = await run(["mc", "--workspace", ws], ws, storageRoot);
    expect(mcp.code).toBe(1);
    expect(mcp.err).toContain('Unknown command "mc"');
    expect(mcp.err).toContain('Did you mean "mcp"');

    const flag = await run(["doc", "note", "--workspce", ws], ws, storageRoot);
    expect(flag.code).toBe(1);
    expect(flag.err).toContain('Unknown flag "--workspce"');
    expect(flag.err).toContain('Did you mean "--workspace"');
    expect(flag.err).toContain("flow help");

    const invalid = await run(
      ["overview", "--force", "--workspace", ws],
      ws,
      storageRoot,
    );
    expect(invalid.code).toBe(1);
    expect(invalid.err).toContain('Unknown flag "--force"');
    expect(invalid.err).toContain('"overview"');
    expect(invalid.err).not.toContain("is not valid");
  });

  it("returns exit 1 and stable JSON errors on stderr", async () => {
    const { ws, storageRoot } = makeVault();
    const unknownFlag = await run(
      ["overview", "--bogus", "--json", "--workspace", ws],
      ws,
      storageRoot,
    );
    expect(unknownFlag.code).toBe(1);
    expect(unknownFlag.out).toBe("");
    expect(JSON.parse(unknownFlag.err)).toEqual({
      error: expect.stringContaining('Unknown flag "--bogus"'),
    });

    const unknownCommand = await run(
      ["do", "--json", "--workspace", ws],
      ws,
      storageRoot,
    );
    expect(unknownCommand.code).toBe(1);
    expect(JSON.parse(unknownCommand.err)).toEqual({
      error: expect.stringContaining('Unknown command "do"'),
    });
  });

  it("reports a fresh index as up to date in human output", async () => {
    const { ws, storageRoot } = makeVault();
    const first = await run(["index", "--workspace", ws], ws, storageRoot);
    expect(first.code).toBe(0);
    expect(first.out).toContain("Indexed 1 documents");
    const second = await run(["index", "--workspace", ws], ws, storageRoot);
    expect(second.code).toBe(0);
    expect(second.out).toContain("Index up to date");
    expect(second.out).not.toContain("Indexed 1");
  });

  it("keeps README and docs site in sync with the new flags", () => {
    const root = path.resolve(__dirname, "..", "..", "..");
    const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
    const docs = fs.readFileSync(
      path.join(root, "docs", "site", "04.ai", "02.agent-tools-and-cli.md"),
      "utf8",
    );
    for (const text of [readme, docs]) {
      expect(text).toContain("flow --version");
      expect(text).toContain("flow help");
    }
  });
});
