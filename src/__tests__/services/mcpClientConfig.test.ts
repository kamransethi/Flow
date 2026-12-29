/** @jest-environment node */
import { afterEach, describe, expect, it } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { parse as parseJsonc } from "jsonc-parser";
import {
  buildMcpEntry,
  mcpClientConfigPath,
  upsertMcpClientConfig,
} from "../../services/mcpClientConfig";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function home(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-mcp-config-"));
  roots.push(dir);
  return dir;
}

const input = {
  runtime: "/opt/VSCode/code",
  cliPath: "/home/u/.flow/cli/flow.cjs",
};

describe("MCP client config registration", () => {
  it("builds the right entry shape for mcpServers and OpenCode", () => {
    expect(buildMcpEntry("mcpServers", input)).toEqual({
      command: "/opt/VSCode/code",
      args: ["/home/u/.flow/cli/flow.cjs", "mcp"],
      env: { ELECTRON_RUN_AS_NODE: "1" },
    });
    expect(buildMcpEntry("opencode", input)).toEqual({
      type: "local",
      command: ["/opt/VSCode/code", "/home/u/.flow/cli/flow.cjs", "mcp"],
      enabled: true,
      environment: { ELECTRON_RUN_AS_NODE: "1" },
    });
  });

  it("creates configs and preserves unrelated JSONC content", () => {
    const dir = home();
    const created = upsertMcpClientConfig("cursor", input, {
      home: dir,
      platform: "linux",
      env: {},
    });
    expect(created.action).toBe("created");
    expect(fs.existsSync(created.path)).toBe(true);

    const claudePath = mcpClientConfigPath("claude", { home: dir });
    fs.writeFileSync(
      claudePath,
      '// keep this comment\n{\n  "other": 1,\n}\n',
      "utf8",
    );
    const updated = upsertMcpClientConfig("claude", input, {
      home: dir,
      platform: "linux",
      env: {},
    });
    expect(updated.changed).toBe(true);
    const text = fs.readFileSync(claudePath, "utf8");
    expect(text).toContain("// keep this comment");
    expect(text).toContain('"other": 1');
    expect(parseJsonc(text)).toMatchObject({
      other: 1,
      mcpServers: { flow: { args: ["/home/u/.flow/cli/flow.cjs", "mcp"] } },
    });
    const again = upsertMcpClientConfig("claude", input, {
      home: dir,
      platform: "linux",
      env: {},
    });
    expect(again.changed).toBe(false);
    expect(again.action).toBe("unchanged");
  });

  it("uses verified Factory AI and Devin Desktop config paths", () => {
    const dir = home();
    expect(
      mcpClientConfigPath("factory", { home: dir, platform: "linux", env: {} }),
    ).toBe(path.join(dir, ".factory", "mcp.json"));
    expect(
      mcpClientConfigPath("devin", {
        home: dir,
        platform: "linux",
        env: { XDG_CONFIG_HOME: path.join(dir, "xdg") },
      }),
    ).toBe(path.join(dir, "xdg", "devin", "mcp_config.json"));
    expect(
      mcpClientConfigPath("devin", { home: dir, platform: "darwin", env: {} }),
    ).toBe(path.join(dir, ".config", "devin", "mcp_config.json"));
    expect(
      mcpClientConfigPath("devin", {
        home: dir,
        platform: "win32",
        env: { APPDATA: path.join(dir, "AppData", "Roaming") },
      }),
    ).toBe(path.join(dir, "AppData", "Roaming", "devin", "mcp_config.json"));
    const factory = upsertMcpClientConfig("factory", input, {
      home: dir,
      platform: "linux",
      env: {},
    });
    expect(factory.changed).toBe(true);
    expect(JSON.parse(fs.readFileSync(factory.path, "utf8"))).toMatchObject({
      mcpServers: { flow: { args: ["/home/u/.flow/cli/flow.cjs", "mcp"] } },
    });
    const devin = upsertMcpClientConfig("devin", input, {
      home: dir,
      platform: "linux",
      env: {},
    });
    expect(devin.changed).toBe(true);
    expect(JSON.parse(fs.readFileSync(devin.path, "utf8"))).toMatchObject({
      mcpServers: { flow: { env: { ELECTRON_RUN_AS_NODE: "1" } } },
    });
  });

  it("writes OpenCode config under the platform config dir", () => {
    const dir = home();
    const result = upsertMcpClientConfig("opencode", input, {
      home: dir,
      platform: "linux",
      env: { XDG_CONFIG_HOME: path.join(dir, "xdg") },
    });
    expect(result.path).toBe(
      path.join(dir, "xdg", "opencode", "opencode.json"),
    );
    const parsed = JSON.parse(fs.readFileSync(result.path, "utf8"));
    expect(parsed.mcp.flow.type).toBe("local");
  });

  it("preserves restrictive permissions when rewriting a config", () => {
    if (process.platform === "win32") return;
    const dir = home();
    const file = mcpClientConfigPath("claude", { home: dir });
    fs.writeFileSync(file, '{"other":1}\n', "utf8");
    fs.chmodSync(file, 0o600);
    upsertMcpClientConfig("claude", input, {
      home: dir,
      platform: "linux",
      env: {},
    });
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  });

  it("refuses invalid JSON without writing", () => {
    const dir = home();
    const file = mcpClientConfigPath("generic", { home: dir });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "{ broken", "utf8");
    expect(() =>
      upsertMcpClientConfig("generic", input, {
        home: dir,
        platform: "linux",
        env: {},
      }),
    ).toThrow(/Invalid JSON/);
    expect(fs.readFileSync(file, "utf8")).toBe("{ broken");
  });
});
