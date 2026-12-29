/** @jest-environment node */
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { runCli } from "../../cli/program";
import * as doctorReport from "../../core/graph/doctorReport";

const cleanup: string[] = [];
afterEach(() => {
  jest.restoreAllMocks();
  for (const dir of cleanup.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeReport(exitCode: 0 | 1): doctorReport.DoctorReport {
  const ok = exitCode === 0;
  return {
    schemaVersion: 1,
    cli: { version: "2026.12.2801", build: "abc1234" },
    platform: "windows",
    ok,
    exitCode,
    summary: { ok: ok ? 3 : 2, warn: 0, missing: 1, coreFailures: ok ? 0 : 1 },
    docsUrl: doctorReport.DOCTOR_DOCS_URL,
    installer: { ...doctorReport.DOCTOR_INSTALLER },
    checks: [
      {
        id: "flow-cli",
        label: "Flow CLI",
        core: true,
        status: ok ? "ok" : "missing",
        detail: ok ? "flow resolves" : "flow not installed",
        enables: "The flow command on PATH",
        fix: "In VS Code run: Flow: Install flow CLI",
        fixes: {
          macos: "install",
          windows: "install",
          linux: "install",
        },
      },
      {
        id: "d2",
        label: "D2",
        core: false,
        status: "missing",
        detail: "d2 not found",
        enables: "Renders D2 diagrams",
        fix: "winget install --id Terrastruct.D2 -e --scope user",
        fixes: {
          macos: "brew install d2",
          windows: "winget install --id Terrastruct.D2 -e --scope user",
          linux: "brew install d2",
        },
      },
    ],
  };
}

async function run(
  args: string[],
  cwd: string,
): Promise<{
  code: number;
  out: string;
  err: string;
}> {
  let out = "";
  let err = "";
  const code = await runCli(args, {
    stdout: (t) => {
      out += t;
    },
    stderr: (t) => {
      err += t;
    },
    cwd,
    env: {},
    storageRoot: path.join(cwd, "unused-cache"),
  });
  return { code, out, err };
}

describe("flow doctor CLI", () => {
  it("prints a human table by default and a versioned JSON report with --json", async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "flow-doctor-cli-"));
    cleanup.push(cwd);
    const configuredChrome = path.join(cwd, "my-chrome.exe");
    fs.mkdirSync(path.join(cwd, ".vscode"), { recursive: true });
    fs.writeFileSync(
      path.join(cwd, ".vscode", "settings.json"),
      JSON.stringify({ "flow.chromePath": configuredChrome }),
    );
    const build = jest
      .spyOn(doctorReport, "buildDoctorReport")
      .mockResolvedValue(makeReport(0));

    const human = await run(["doctor"], cwd);
    expect(human.code).toBe(0);
    expect(human.out).toContain("Flow doctor (schema 1)");
    expect(human.out).toContain("CHECK");
    expect(human.out).toContain("D2");
    expect(human.out).toContain("winget install --id Terrastruct.D2");

    const json = await run(["doctor", "--json", "--workspace", cwd], cwd);
    expect(json.code).toBe(0);
    const body = JSON.parse(json.out) as doctorReport.DoctorReport;
    expect(body.schemaVersion).toBe(1);
    expect(body.checks.map((c) => c.id)).toEqual(["flow-cli", "d2"]);
    expect(build).toHaveBeenCalledWith(
      expect.objectContaining({
        explicitWorkspace: cwd,
        chromeConfiguredPath: configuredChrome,
      }),
    );
  });

  it("exits 1 only when a core check fails and 2 on usage errors", async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "flow-doctor-cli-"));
    cleanup.push(cwd);
    jest
      .spyOn(doctorReport, "buildDoctorReport")
      .mockResolvedValue(makeReport(1));
    const failed = await run(["doctor", "--json"], cwd);
    expect(failed.code).toBe(1);
    expect(JSON.parse(failed.out).exitCode).toBe(1);

    const usage = await run(["doctor", "--fix"], cwd);
    expect(usage.code).toBe(2);
    expect(usage.err).toContain('Unknown flag "--fix"');
  });

  it("runs without a vault through the real report path", async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "flow-doctor-cli-"));
    cleanup.push(cwd);
    const res = await run(["doctor", "--json"], cwd);
    expect(res.out).not.toContain("Not a Flow vault");
    const body = JSON.parse(res.out) as doctorReport.DoctorReport;
    expect(body.schemaVersion).toBe(1);
    expect(body.exitCode).toBe(res.code);
    expect(body.checks.map((c) => c.id)).toContain("workspace");
    expect(body.checks).toHaveLength(11);
  });
});
