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
      "Exit codes:",
      "Workflow recipes:",
    ]) {
      expect(HELP).toContain(token);
    }
    expect(HELP).not.toContain("Examples:");
    for (const command of Object.keys(COMMAND_HELP)) {
      const help = await run(["help", command], ws, storageRoot);
      expect(help.code).toBe(0);
      expect(help.out).toContain("--workspace");
      expect(help.out).toContain("--json");
      expect(help.out).toContain("Exit codes:");
      if (command !== "help") {
        expect(help.out).toContain("Usage: flow ");
        expect(help.out).toContain("Examples:");
      }
    }
  });

  it("suggests close commands/flags and includes a usage hint", async () => {
    const { ws, storageRoot } = makeVault();
    const command = await run(
      ["vault-overvew", "--workspace", ws],
      ws,
      storageRoot,
    );
    expect(command.code).toBe(2);
    expect(command.err).toContain('Unknown command "vault-overvew"');
    expect(command.err).toContain('Did you mean "vault-overview"');
    expect(command.err).toContain("flow help");
    const mcp = await run(["mc", "--workspace", ws], ws, storageRoot);
    expect(mcp.code).toBe(2);
    expect(mcp.err).toContain('Unknown command "mc"');
    expect(mcp.err).toContain('Did you mean "mcp"');

    const flag = await run(
      ["get-doc", "note", "--workspce", ws],
      ws,
      storageRoot,
    );
    expect(flag.code).toBe(2);
    expect(flag.err).toContain('Unknown flag "--workspce"');
    expect(flag.err).toContain('Did you mean "--workspace"');
    expect(flag.err).toContain("flow help");

    const invalid = await run(
      ["vault-overview", "--force", "--workspace", ws],
      ws,
      storageRoot,
    );
    expect(invalid.code).toBe(2);
    expect(invalid.err).toContain('Unknown flag "--force"');
    expect(invalid.err).toContain('"vault-overview"');
    expect(invalid.err).not.toContain("is not valid");
  });

  it("returns exit 2 and stable JSON errors on stderr for usage errors", async () => {
    const { ws, storageRoot } = makeVault();
    const unknownFlag = await run(
      ["vault-overview", "--bogus", "--json", "--workspace", ws],
      ws,
      storageRoot,
    );
    expect(unknownFlag.code).toBe(2);
    expect(unknownFlag.out).toBe("");
    expect(JSON.parse(unknownFlag.err)).toEqual({
      error: expect.stringContaining('Unknown flag "--bogus"'),
    });

    const unknownCommand = await run(
      ["do", "--json", "--workspace", ws],
      ws,
      storageRoot,
    );
    expect(unknownCommand.code).toBe(2);
    expect(JSON.parse(unknownCommand.err)).toEqual({
      error: expect.stringContaining('Unknown command "do"'),
    });
  });

  it("reports a fresh index as up to date in human output", async () => {
    const { ws, storageRoot } = makeVault();
    const first = await run(
      ["index-vault", "--workspace", ws],
      ws,
      storageRoot,
    );
    expect(first.code).toBe(0);
    expect(first.out).toContain("Indexed 1 documents");
    const second = await run(
      ["index-vault", "--workspace", ws],
      ws,
      storageRoot,
    );
    expect(second.code).toBe(0);
    expect(second.out).toContain("Index up to date");
    expect(second.out).not.toContain("Indexed 1");
  });

  it("keeps README and docs site in sync with the new flags", () => {
    const root = path.resolve(__dirname, "..", "..", "..");
    const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
    const docs = fs.readFileSync(
      path.join(root, "docs", "site", "04.ai", "03.cli.md"),
      "utf8",
    );
    for (const text of [readme, docs]) {
      expect(text).toContain("flow --version");
      expect(text).toContain("flow help");
    }
  });

  it("puts the website and install CTAs first in README", () => {
    const root = path.resolve(__dirname, "..", "..", "..");
    const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
    const ledeEnd = readme.indexOf("Your documents stay plain Markdown");
    const cta = readme.indexOf(
      "**🌐 [Website & live docs](https://kamransethi.github.io/Flow/?ref=readme)**",
    );
    const badges = readme.indexOf("[![License: AGPL-3.0]");
    const hero = readme.indexOf("![Flow editor showing");
    const installMkt = readme.indexOf(
      "**[Install: VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=kamransethi.gpt-ai-markdown-editor)**",
    );
    const installVsx = readme.indexOf(
      "**[Install: Open VSX](https://open-vsx.org/extension/kamransethi/gpt-ai-markdown-editor)**",
    );
    const github = readme.indexOf(
      "**[GitHub](https://github.com/kamransethi/Flow)**",
    );
    expect(ledeEnd).toBeGreaterThan(-1);
    expect(cta).toBeGreaterThan(ledeEnd);
    expect(cta).toBeLessThan(badges);
    expect(badges).toBeLessThan(hero);
    expect(cta).toBeLessThan(installMkt);
    expect(installMkt).toBeLessThan(installVsx);
    expect(installVsx).toBeLessThan(github);
    expect(readme).toContain(
      "feature tour, guides, CLI reference and downloads",
    );
    // Website CTAs repeat after the hero, in CLI, FAQ and Documentation sections.
    expect(readme).toContain(
      "**See Flow in action:** take the [feature tour](https://kamransethi.github.io/Flow/docs/start/feature-tour?ref=readme)",
    );
    expect(readme).toContain(
      "Read the [Flow CLI guide](https://kamransethi.github.io/Flow/docs/ai/cli?ref=readme)",
    );
    expect(readme).toContain(
      "The [Flow website](https://kamransethi.github.io/Flow/?ref=readme)",
    );
    expect(readme).toContain(
      "- **[Website and live docs](https://kamransethi.github.io/Flow/?ref=readme)**",
    );
    expect(readme).toContain("## Install Flow");
    expect(readme).toContain("Flow 2026.12.2401 bundled the CLI");
  });

  it("ships a dedicated CLI guide wired into the docs site", () => {
    const root = path.resolve(__dirname, "..", "..", "..");
    const cli = fs.readFileSync(
      path.join(root, "docs", "site", "04.ai", "03.cli.md"),
      "utf8",
    );
    const title = /^title: "(.+)"$/m.exec(cli)?.[1] ?? "";
    const description = /^description: "(.+)"$/m.exec(cli)?.[1] ?? "";
    expect(title.length).toBeGreaterThan(0);
    expect(title.length).toBeLessThanOrEqual(160);
    expect(description.length).toBeGreaterThan(0);
    expect(description.length).toBeLessThanOrEqual(160);
    for (const text of [
      "flow --version",
      "flow -V",
      "flow help",
      "Flow: Install flow CLI",
      "Flow: Connect agents (MCP)",
      "flow mcp",
      "24 tools",
      "reindexed",
      "Unknown flag",
      "Did you mean",
      "Flow 2026.12.2401 and earlier",
      "flow doctor",
      "sha256",
      "dist/",
      "found: false",
      "Node.js 20",
      "FLOW_WORKSPACE_PATH",
      "workspace",
      "Factory AI",
      "Devin Desktop",
      "agent-tools-and-cli",
    ]) {
      expect(cli).toContain(text);
    }
    const config = fs.readFileSync(
      path.join(root, "docs", "site", ".vitepress", "config.mts"),
      "utf8",
    );
    expect(config).toContain("'04.ai/03.cli.md': 'docs/ai/cli.md'");
    expect(config).toContain("{ text: 'CLI & MCP', link: '/docs/ai/cli' }");
    expect(config.match(/data-goatcounter/g)?.length).toBe(1);
    const agentPage = fs.readFileSync(
      path.join(root, "docs", "site", "04.ai", "02.agent-tools-and-cli.md"),
      "utf8",
    );
    expect(agentPage).toContain("/docs/ai/cli");
    const aiPage = fs.readFileSync(
      path.join(root, "docs", "site", "04.ai", "01.ai.md"),
      "utf8",
    );
    expect(aiPage).toContain("/docs/ai/cli");
    const docsHome = fs.readFileSync(
      path.join(root, "docs", "site", ".vitepress", "theme", "DocsHome.vue"),
      "utf8",
    );
    expect(docsHome).toContain("page('/docs/ai/cli')");
    expect(config).toContain("{ text: 'CLI', link: '/docs/ai/cli' }");
    const pkg = JSON.parse(
      fs.readFileSync(path.join(root, "package.json"), "utf8"),
    ) as { homepage?: string; qna?: unknown };
    expect(pkg.homepage).toBe("https://kamransethi.github.io/Flow/");
    expect(pkg.qna).toBe("https://github.com/kamransethi/Flow/discussions");
  });
});
