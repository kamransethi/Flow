/** @jest-environment node */
import { afterEach, describe, expect, it } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  installCli,
  planPathUpdate,
  shimScripts,
  splitPath,
  updateProfileText,
} from "../../services/cliInstall";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function makeExtension(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-install-"));
  roots.push(root);
  fs.mkdirSync(path.join(root, "dist", "cli"), { recursive: true });
  fs.writeFileSync(path.join(root, "dist", "cli", "flow.cjs"), "// cli\n");
  fs.writeFileSync(path.join(root, "dist", "cli", "sql-wasm.wasm"), "wasm");
  return root;
}

describe("CLI install service", () => {
  it("builds POSIX and Windows launcher scripts", () => {
    const scripts = shimScripts("/home/u/.flow/cli/flow.cjs", "/opt/code");
    expect(scripts.flow).toContain("#!/bin/sh");
    expect(scripts.flow).toContain('exec node "$CLI" "$@"');
    expect(scripts.flow).toContain("ELECTRON_RUN_AS_NODE=1");
    expect(scripts.flow).toContain("process.versions.node");
    expect(scripts.flowCmd).toContain("process.versions.node");
    expect(scripts.flowCmd).toContain('node "/home/u/.flow/cli/flow.cjs" %*');
    expect(scripts.flowCmd).toContain("ELECTRON_RUN_AS_NODE=1");
  });

  it("copies side bundles and the icon index and refreshes on asset changes", async () => {
    const extensionPath = makeExtension();
    fs.mkdirSync(path.join(extensionPath, "dist", "side-bundles", "ofk-data"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(extensionPath, "dist", "side-bundles", "mermaid-parse.js"),
      "// mermaid\n",
    );
    fs.writeFileSync(
      path.join(
        extensionPath,
        "dist",
        "side-bundles",
        "ofk-data",
        "icons.json",
      ),
      "[]",
    );
    fs.mkdirSync(path.join(extensionPath, "dist", "icons"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(extensionPath, "dist", "icons", "index.json"),
      '{"version":1,"icons":[]}',
    );
    const flowHome = fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-home-"));
    roots.push(flowHome);
    const opts = {
      extensionPath,
      version: "1.2.3",
      platform: "linux" as const,
      home: flowHome,
      env: { PATH: "/usr/bin" },
      flowHome,
      editorPath: "/opt/code",
      applyUserPath: async () => ({ changed: false, method: "test" }),
    };
    const first = await installCli(opts);
    expect(first.changed).toBe(true);
    expect(
      fs.readFileSync(
        path.join(first.cliDir, "side-bundles", "mermaid-parse.js"),
        "utf8",
      ),
    ).toBe("// mermaid\n");
    expect(
      fs.readFileSync(
        path.join(first.cliDir, "side-bundles", "ofk-data", "icons.json"),
        "utf8",
      ),
    ).toBe("[]");
    expect(
      fs.readFileSync(path.join(first.cliDir, "icons", "index.json"), "utf8"),
    ).toBe('{"version":1,"icons":[]}');
    expect((await installCli(opts)).changed).toBe(false);
    fs.writeFileSync(
      path.join(extensionPath, "dist", "side-bundles", "mermaid-parse.js"),
      "// mermaid v2\n",
    );
    expect((await installCli(opts)).changed).toBe(true);
  });

  it("plans PATH updates idempotently for both delimiters", () => {
    expect(splitPath("/a:/b", "linux")).toEqual(["/a", "/b"]);
    expect(splitPath("C:\\a;C:\\b", "win32")).toEqual(["C:\\a", "C:\\b"]);
    const posix = planPathUpdate("/usr/bin", "/home/u/.flow/bin", "linux");
    expect(posix).toEqual({
      value: "/usr/bin:/home/u/.flow/bin",
      changed: true,
    });
    expect(
      planPathUpdate(posix.value, "/home/u/.flow/bin/", "linux").changed,
    ).toBe(false);
    const win = planPathUpdate(
      "C:\\Windows",
      "C:\\Users\\u\\.flow\\bin",
      "win32",
    );
    expect(win.changed).toBe(true);
    expect(
      planPathUpdate(win.value, "c:\\users\\u\\.flow\\bin", "win32").changed,
    ).toBe(false);
    const raw = planPathUpdate(
      '%USERPROFILE%\\bin;"C:\\Quoted Dir";',
      "C:\\Users\\u\\.flow\\bin",
      "win32",
    );
    expect(raw.value).toBe(
      '%USERPROFILE%\\bin;"C:\\Quoted Dir";C:\\Users\\u\\.flow\\bin',
    );
  });

  it("adds the marked POSIX profile line once", () => {
    const first = updateProfileText("export EDITOR=vim\n", "/home/u/.flow/bin");
    expect(first.changed).toBe(true);
    expect(first.text).toContain("# Flow CLI");
    expect(first.text).toContain('export PATH="$PATH:/home/u/.flow/bin"');
    expect(updateProfileText(first.text, "/home/u/.flow/bin").changed).toBe(
      false,
    );
    const created = updateProfileText("", "/home/u/.flow/bin");
    expect(created.text.startsWith("# Flow CLI")).toBe(true);
  });

  it("installs the stable copy, shims and PATH change, then is idempotent", async () => {
    const extensionPath = makeExtension();
    const flowHome = fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-home-"));
    roots.push(flowHome);
    let pathUpdates = 0;
    const opts = {
      extensionPath,
      version: "1.2.3",
      platform: "linux" as const,
      home: flowHome,
      env: { PATH: "/usr/bin" },
      flowHome,
      editorPath: "/opt/code",
      applyUserPath: async () => {
        pathUpdates++;
        return { changed: pathUpdates === 1, method: "test" };
      },
    };
    const first = await installCli(opts);
    expect(first.changed).toBe(true);
    expect(first.path.changed).toBe(true);
    expect(fs.existsSync(first.cliPath)).toBe(true);
    expect(fs.existsSync(path.join(first.cliDir, "sql-wasm.wasm"))).toBe(true);
    expect(fs.readFileSync(first.shimPath, "utf8")).toContain(
      "ELECTRON_RUN_AS_NODE=1",
    );

    const second = await installCli(opts);
    expect(second.changed).toBe(false);
    expect(second.path.changed).toBe(false);
    expect(pathUpdates).toBe(2);

    const bumped = await installCli({ ...opts, version: "1.2.4" });
    expect(bumped.changed).toBe(true);
    expect(fs.readFileSync(path.join(bumped.cliDir, "version"), "utf8")).toBe(
      "1.2.4\n",
    );
  });

  it("refreshes the installed copy at the same version when the bundle changes", async () => {
    const extensionPath = makeExtension();
    const flowHome = fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-home-"));
    roots.push(flowHome);
    const opts = {
      extensionPath,
      version: "1.2.3",
      platform: "linux" as const,
      home: flowHome,
      env: { PATH: "/usr/bin" },
      flowHome,
      editorPath: "/opt/code",
      applyUserPath: async () => ({ changed: false, method: "test" }),
    };
    const first = await installCli(opts);
    expect(first.changed).toBe(true);
    expect(fs.readFileSync(first.cliPath, "utf8")).toBe("// cli\n");

    fs.writeFileSync(
      path.join(extensionPath, "dist", "cli", "flow.cjs"),
      "// cli new build\n",
    );
    const refreshed = await installCli(opts);
    expect(refreshed.changed).toBe(true);
    expect(fs.readFileSync(refreshed.cliPath, "utf8")).toBe(
      "// cli new build\n",
    );
    expect(
      fs.readFileSync(path.join(refreshed.cliDir, "version"), "utf8"),
    ).toBe("1.2.3\n");

    const unchanged = await installCli(opts);
    expect(unchanged.changed).toBe(false);

    fs.writeFileSync(
      path.join(extensionPath, "dist", "cli", "sql-wasm.wasm"),
      "wasm new build",
    );
    const wasmRefresh = await installCli(opts);
    expect(wasmRefresh.changed).toBe(true);
    expect(
      fs.readFileSync(path.join(wasmRefresh.cliDir, "sql-wasm.wasm"), "utf8"),
    ).toBe("wasm new build");

    // A stale installed copy at the same version is repaired from the bundle.
    fs.writeFileSync(
      path.join(wasmRefresh.cliDir, "flow.cjs"),
      "// stale copy\n",
    );
    const repairedCopy = await installCli(opts);
    expect(repairedCopy.changed).toBe(true);
    expect(fs.readFileSync(repairedCopy.cliPath, "utf8")).toBe(
      "// cli new build\n",
    );
  });

  it("repairs missing installed files and supports macOS PATH/shims", async () => {
    const extensionPath = makeExtension();
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-mac-"));
    roots.push(home);
    fs.writeFileSync(path.join(home, ".zshrc"), "export EDITOR=vim\n");
    const flowHome = path.join(home, "flow-home");
    const result = await installCli({
      extensionPath,
      version: "1.0.0",
      platform: "darwin",
      home,
      env: { PATH: "/usr/bin" },
      flowHome,
      editorPath: "/Applications/Code.app/Contents/MacOS/Electron",
    });
    expect(result.shimPath.endsWith(path.join("bin", "flow"))).toBe(true);
    expect(fs.existsSync(path.join(result.binDir, "flow.cmd"))).toBe(false);
    expect(fs.readFileSync(path.join(home, ".zshrc"), "utf8")).toContain(
      "# Flow CLI",
    );
    expect(fs.readFileSync(result.shimPath, "utf8")).toContain(
      "ELECTRON_RUN_AS_NODE",
    );

    fs.rmSync(path.join(result.cliDir, "sql-wasm.wasm"));
    fs.rmSync(result.shimPath);
    const repaired = await installCli({
      extensionPath,
      version: "1.0.0",
      platform: "darwin",
      home,
      env: { PATH: "/usr/bin" },
      flowHome,
      editorPath: "/Applications/Code.app/Contents/MacOS/Electron",
    });
    expect(repaired.changed).toBe(true);
    expect(fs.existsSync(path.join(repaired.cliDir, "sql-wasm.wasm"))).toBe(
      true,
    );
    expect(fs.existsSync(repaired.shimPath)).toBe(true);
    const again = await installCli({
      extensionPath,
      version: "1.0.0",
      platform: "darwin",
      home,
      env: { PATH: "/usr/bin" },
      flowHome,
      editorPath: "/Applications/Code.app/Contents/MacOS/Electron",
    });
    expect(again.changed).toBe(false);
  });

  it("writes a marked profile line to real profile files and fish config", async () => {
    const extensionPath = makeExtension();
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-profile-"));
    roots.push(home);
    const flowHome = path.join(home, "flow-home");
    fs.writeFileSync(path.join(home, ".bash_profile"), "export EDITOR=vim\n");
    await installCli({
      extensionPath,
      version: "1.0.0",
      platform: "linux",
      home,
      env: { PATH: "/usr/bin" },
      flowHome,
      applyUserPath: undefined,
    });
    const profile = fs.readFileSync(path.join(home, ".bash_profile"), "utf8");
    expect(profile).toContain("export EDITOR=vim");
    expect(profile).toContain("# Flow CLI");
    expect(profile).toContain('export PATH="$PATH:');
    expect(profile).toContain("flow-home");

    const fishHome = fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-fish-"));
    roots.push(fishHome);
    const fishConfig = path.join(fishHome, ".config", "fish", "config.fish");
    fs.mkdirSync(path.dirname(fishConfig), { recursive: true });
    fs.writeFileSync(fishConfig, "# fish\n");
    await installCli({
      extensionPath,
      version: "1.0.0",
      platform: "linux",
      home: fishHome,
      env: { PATH: "/usr/bin" },
      flowHome: path.join(fishHome, "flow-home"),
    });
    const fishText = fs.readFileSync(fishConfig, "utf8");
    expect(fishText).toContain("set -gx PATH");
    expect(fishText).not.toContain("export PATH");
  });

  it("reports installed and missing status", async () => {
    const extensionPath = makeExtension();
    const flowHome = fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-home-"));
    roots.push(flowHome);
    const result = await installCli({
      extensionPath,
      version: "1.0.0",
      platform: "win32",
      home: flowHome,
      env: { PATH: "" },
      flowHome,
      applyUserPath: async () => ({ changed: false, method: "test" }),
    });
    const { inspectCli } = await import("../../services/cliInstall");
    const onPath = await inspectCli({
      platform: "win32",
      home: flowHome,
      flowHome,
      env: { PATH: result.binDir },
    });
    expect(onPath).toMatchObject({ installed: true, onPath: true });
    const missing = await inspectCli({
      platform: "win32",
      home: flowHome,
      flowHome: path.join(flowHome, "absent"),
      env: { PATH: result.binDir },
    });
    expect(missing.installed).toBe(false);
  });

  it("writes flow.cmd on Windows and rejects a missing bundle", async () => {
    const extensionPath = makeExtension();
    const flowHome = fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-home-"));
    roots.push(flowHome);
    const result = await installCli({
      extensionPath,
      version: "1.0.0",
      platform: "win32",
      home: flowHome,
      env: {},
      flowHome,
      applyUserPath: async () => ({ changed: false, method: "test" }),
    });
    expect(result.shimPath.endsWith("flow.cmd")).toBe(true);
    expect(fs.existsSync(path.join(result.binDir, "flow.cmd"))).toBe(true);
    expect(fs.existsSync(path.join(result.binDir, "flow"))).toBe(true);

    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "flow-cli-empty-"));
    roots.push(empty);
    await expect(
      installCli({
        extensionPath: empty,
        version: "1.0.0",
        flowHome: path.join(empty, "home"),
        applyUserPath: async () => ({ changed: false, method: "test" }),
      }),
    ).rejects.toThrow(/not found/);
  });
});
