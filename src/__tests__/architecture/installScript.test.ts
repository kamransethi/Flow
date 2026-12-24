/** @jest-environment node */
/**
 * Spec 154: install.sh installs the extension into VS Code (CLI on PATH or
 * inside the macOS app bundle). These tests run the real script against stub
 * binaries.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

const SCRIPT = path.resolve(__dirname, "../../../docs/site/public/install.sh");

let root: string;
let binDir: string;
let appsDir: string;
let log: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "flow-install-"));
  binDir = path.join(root, "bin");
  appsDir = path.join(root, "Applications");
  log = path.join(root, "calls.log");
  fs.mkdirSync(binDir);
  fs.mkdirSync(appsDir);
  stub(
    path.join(binDir, "curl"),
    'while [ $# -gt 0 ]; do [ "$1" = -o ] && { echo vsix > "$2"; }; shift; done',
  );
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

function stub(file: string, body: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `#!/bin/bash\n${body}\n`, { mode: 0o755 });
}

function recorder(name: string, exitCode = 0) {
  return `echo "${name} $*" >> "${log}"; exit ${exitCode}`;
}

function run() {
  const r = spawnSync("/bin/bash", [SCRIPT], {
    encoding: "utf8",
    env: {
      HOME: root,
      TMPDIR: root,
      PATH: `${binDir}:/usr/bin:/bin`,
      FLOW_INSTALL_APP_DIRS: appsDir,
    },
  });
  const calls = fs.existsSync(log)
    ? fs.readFileSync(log, "utf8").trim().split("\n")
    : [];
  return { status: r.status, out: r.stdout + r.stderr, calls };
}

const describePosix = process.platform === "win32" ? describe.skip : describe;

describePosix("install.sh", () => {
  it("installs into code on PATH", () => {
    stub(path.join(binDir, "code"), recorder("code"));
    const { status, calls } = run();
    expect(status).toBe(0);
    expect(calls).toEqual([
      expect.stringMatching(/^code --install-extension \S+\.vsix --force$/),
    ]);
  });

  it("finds code inside the VS Code app bundle when not on PATH", () => {
    stub(
      path.join(
        appsDir,
        "Visual Studio Code.app/Contents/Resources/app/bin/code",
      ),
      recorder("code"),
    );
    const { status, calls } = run();
    expect(status).toBe(0);
    expect(calls).toEqual([expect.stringMatching(/^code --install-extension/)]);
  });

  it("fails with instructions when VS Code is missing", () => {
    const { status, out } = run();
    expect(status).toBe(1);
    expect(out).toMatch(/Could not find VS Code/);
  });
});
