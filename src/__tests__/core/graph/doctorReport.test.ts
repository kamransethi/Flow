/** @jest-environment node */
import { afterEach, describe, expect, it } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  buildDoctorReport,
  DOCTOR_DOCS_URL,
  DOCTOR_SCHEMA_VERSION,
  formatDoctorReport,
  type DoctorReport,
  type DoctorReportOptions,
} from "../../../core/graph/doctorReport";
import type { DoctorProbe } from "../../../core/graph/doctorTools";
import type { ToolProbeResult } from "../../../core/graph/toolProbe";

const tmpDirs: string[] = [];
afterEach(() => {
  for (const dir of tmpDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tmpDir(prefix: string): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  tmpDirs.push(dir);
  return dir;
}

const found = (version: string, resolvedPath: string): ToolProbeResult => ({
  found: true,
  version,
  resolvedPath,
  output: `tool ${version}`,
});

const missing = (output = "not found on PATH"): ToolProbeResult => ({
  found: false,
  output,
});

function allPresentProbe(): DoctorProbe {
  return (command) => {
    if (command === "node") return found("22.11.0", "/bin/node");
    if (command === "git") return found("2.43.0", "/bin/git");
    if (command === "d2") return found("0.6.7", "/bin/d2");
    if (command === "dot") return found("12.0.0", "/bin/dot");
    if (command === "mmdc") return found("11.0.0", "/bin/mmdc");
    if (command === "draw.io") return found("24.0.0", "/bin/draw.io");
    if (command === "excalidraw") return found("1.0.0", "/bin/excalidraw");
    if (command === "soffice") return found("24.8.0", "/bin/soffice");
    if (command === "flow") return found("2026.12.2801", "/bin/flow");
    if (command.includes("chrome") || command.includes("Chrome")) {
      return found("126.0.0", command);
    }
    return missing();
  };
}

function baseOptions(
  overrides: Partial<DoctorReportOptions> = {},
): DoctorReportOptions {
  const vault = tmpDir("flow-doctor-vault-");
  fs.mkdirSync(path.join(vault, ".vscode"), { recursive: true });
  const chrome = path.join(vault, "chrome.exe");
  fs.writeFileSync(chrome, "stub");
  return {
    platform: "win32",
    cliVersion: "2026.12.2801",
    cliBuild: "abc1234",
    cwd: vault,
    env: { PATH: "", CHROME_PATH: chrome },
    probe: allPresentProbe(),
    resolvePath: (command) => (command === "flow" ? "/bin/flow" : undefined),
    inspectCli: async () => ({
      installed: true,
      onPath: true,
      cliPath: "/flow/cli/flow.cjs",
      shimPath: "/bin/flow",
    }),
    ...overrides,
  };
}

function check(report: DoctorReport, id: string) {
  const foundCheck = report.checks.find((c) => c.id === id);
  if (!foundCheck) throw new Error(`missing check ${id}`);
  return foundCheck;
}

describe("flow doctor report", () => {
  it("reports ok for every check with a stable versioned JSON schema", async () => {
    const report = await buildDoctorReport(baseOptions());
    expect(report.schemaVersion).toBe(DOCTOR_SCHEMA_VERSION);
    expect(report.schemaVersion).toBe(1);
    expect(report.platform).toBe("windows");
    expect(report.cli).toEqual({ version: "2026.12.2801", build: "abc1234" });
    expect(report.ok).toBe(true);
    expect(report.exitCode).toBe(0);
    expect(report.summary).toMatchObject({
      ok: 11,
      coreFailures: 0,
    });
    expect(report.docsUrl).toBe(DOCTOR_DOCS_URL);
    expect(report.installer.windows).toContain("install-tools.ps1");
    expect(report.installer.macos).toContain("install-tools.sh");
    expect(report.checks.map((c) => c.id)).toEqual([
      "flow-cli",
      "node",
      "git",
      "mmdc",
      "d2",
      "dot",
      "drawio",
      "excalidraw",
      "libreoffice",
      "chrome",
      "workspace",
    ]);
    const node = check(report, "node");
    expect(node).toMatchObject({
      status: "ok",
      version: "22.11.0",
      path: "/bin/node",
      core: true,
    });
    expect(node.enables).toContain("Node");
    expect(node.fix).toContain("winget install --id OpenJS.NodeJS.LTS -e");
    expect(node.fixes).toMatchObject({
      macos: "brew install node",
      windows: "winget install --id OpenJS.NodeJS.LTS -e",
      linux: "brew install node",
    });
    expect(check(report, "d2").fixes).toEqual({
      macos: "brew install d2",
      windows: "winget install --id Terrastruct.D2 -e --scope user",
      linux: "brew install d2",
    });
    expect(check(report, "drawio").fixes.linux).toBe(
      "sudo snap install drawio",
    );
    expect(check(report, "libreoffice").fixes.linux).toBe(
      "sudo apt install libreoffice",
    );
    expect(check(report, "git").core).toBe(true);
    expect(check(report, "d2").core).toBe(false);
    // JSON round-trip works and has no functions/undefined values.
    expect(JSON.parse(JSON.stringify(report))).toEqual(report);
  });

  it("warns without failing when optional tools are missing", async () => {
    const probe: DoctorProbe = (command, args) =>
      command === "node" || command === "git" || command === "flow"
        ? allPresentProbe()(command, args)
        : missing(`${command} not found`);
    const report = await buildDoctorReport(
      baseOptions({
        probe,
        env: { PATH: "", CHROME_PATH: "" },
        findChrome: () => ({ path: null, detected: false }),
      }),
    );
    expect(report.ok).toBe(true);
    expect(report.exitCode).toBe(0);
    expect(report.summary.coreFailures).toBe(0);
    expect(check(report, "d2").status).toBe("missing");
    expect(check(report, "excalidraw").status).toBe("missing");
    expect(check(report, "libreoffice").status).toBe("missing");
    expect(check(report, "chrome").status).toBe("missing");
    expect(report.summary.missing).toBeGreaterThanOrEqual(7);
  });

  it("exits 1 when a core check fails, including an old Node", async () => {
    const nodeOld: DoctorProbe = (command, args) =>
      command === "node"
        ? found("20.11.0", "/bin/node")
        : allPresentProbe()(command, args);
    const old = await buildDoctorReport(baseOptions({ probe: nodeOld }));
    expect(old.ok).toBe(false);
    expect(old.exitCode).toBe(1);
    expect(old.summary.coreFailures).toBe(1);
    expect(check(old, "node")).toMatchObject({
      status: "warn",
      version: "20.11.0",
      core: true,
    });
    expect(check(old, "node").detail).toContain("22");

    const gitMissing: DoctorProbe = (command, args) =>
      command === "git"
        ? missing("git not found")
        : allPresentProbe()(command, args);
    const noGit = await buildDoctorReport(baseOptions({ probe: gitMissing }));
    expect(noGit.ok).toBe(false);
    expect(noGit.exitCode).toBe(1);
    expect(check(noGit, "git")).toMatchObject({
      status: "missing",
      core: true,
    });
    expect(check(noGit, "git").fix).toContain("winget install --id Git.Git -e");
  });

  it("checks Flow CLI version, PATH resolution and stale PATH copies", async () => {
    const missingFlow = await buildDoctorReport(
      baseOptions({
        inspectCli: async () => ({
          installed: false,
          onPath: false,
          cliPath: "/flow/cli/flow.cjs",
          shimPath: "/bin/flow",
        }),
        resolvePath: () => undefined,
        probe: (command, args) =>
          command === "flow"
            ? missing("flow is not installed or on PATH")
            : allPresentProbe()(command, args),
      }),
    );
    expect(missingFlow.ok).toBe(false);
    expect(missingFlow.exitCode).toBe(1);
    expect(check(missingFlow, "flow-cli")).toMatchObject({
      status: "missing",
      core: true,
    });

    const stale = await buildDoctorReport(
      baseOptions({
        probe: (command, args) =>
          command === "flow"
            ? found("2026.12.2701", "/bin/flow")
            : allPresentProbe()(command, args),
      }),
    );
    expect(stale.ok).toBe(false);
    expect(check(stale, "flow-cli").status).toBe("warn");
    expect(check(stale, "flow-cli").detail).toContain("2026.12.2701");
    expect(check(stale, "flow-cli").detail).toContain("2026.12.2801");

    const installedNotOnPath = await buildDoctorReport(
      baseOptions({
        inspectCli: async () => ({
          installed: true,
          onPath: false,
          cliPath: "/flow/cli/flow.cjs",
          shimPath: "/bin/flow",
        }),
        resolvePath: () => undefined,
        probe: (command, args) =>
          command === "flow"
            ? missing("flow not on PATH")
            : allPresentProbe()(command, args),
      }),
    );
    expect(check(installedNotOnPath, "flow-cli")).toMatchObject({
      status: "warn",
      path: "/bin/flow",
    });
    expect(check(installedNotOnPath, "flow-cli").fix).toContain(
      "Flow: Install flow CLI",
    );
  });

  it("uses the configured flow.chromePath before PATH detection", async () => {
    const dir = tmpDir("flow-doctor-chrome-");
    const configured = path.join(dir, "my-chrome.exe");
    fs.writeFileSync(configured, "stub");
    const report = await buildDoctorReport(
      baseOptions({
        chromeConfiguredPath: configured,
        env: { PATH: "", CHROME_PATH: "" },
        probe: (command, args) =>
          command === configured
            ? found("126.0.0", configured)
            : allPresentProbe()(command, args),
      }),
    );
    expect(check(report, "chrome")).toMatchObject({
      status: "ok",
      path: configured,
      version: "126.0.0",
    });
  });

  it("treats a non-vault workspace as a warning, not a core failure", async () => {
    const notVault = tmpDir("flow-doctor-empty-");
    const report = await buildDoctorReport(
      baseOptions({
        cwd: notVault,
        explicitWorkspace: notVault,
      }),
    );
    expect(check(report, "workspace").status).toBe("warn");
    expect(check(report, "workspace").core).toBe(false);
    expect(report.ok).toBe(true);
  });

  it("formats a human table with status, version/path, enables and fix commands", async () => {
    const probe: DoctorProbe = (command, args) =>
      command === "d2"
        ? missing("d2 not found")
        : allPresentProbe()(command, args);
    const report = await buildDoctorReport(
      baseOptions({
        platform: "darwin",
        probe,
      }),
    );
    const text = formatDoctorReport(report);
    expect(text).toContain("Flow doctor (schema 1)");
    expect(text).toContain("CHECK");
    expect(text).toContain("STATUS");
    expect(text).toContain("VERSION / PATH");
    expect(text).toContain("ENABLES");
    expect(text).toContain("FIX");
    expect(text).toContain("D2");
    expect(text).toContain("missing");
    expect(text).toContain("brew install d2");
    expect(text).toContain("Summary:");
    expect(text).toContain(DOCTOR_DOCS_URL);
    expect(text).toContain("install-tools.sh");
    expect(text).toContain("Findings:");
    expect(text).toContain("d2 not found");
  });
});
