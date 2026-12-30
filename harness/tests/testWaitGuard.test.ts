/** @jest-environment node */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

const REPO = path.resolve(__dirname, "../..");
const SCRIPT = path.join(REPO, "harness/checks/lint-test-waits.js");

function run(root: string) {
  return spawnSync(process.execPath, [SCRIPT], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, LINT_TEST_WAITS_ROOT: root },
  });
}

function fixture(files: Record<string, string>): string {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "test-wait-guard-")),
  );
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return root;
}

const WAIT = "waitFor" + "Timeout";
const TIMER = "set" + "Timeout";

describe("lint:test-waits", () => {
  it("fails on a new fixed wait", () => {
    const root = fixture({
      "src/__tests__/a.test.ts": `test("x", async () => { await page.${WAIT}(250); });\n`,
    });
    try {
      const res = run(root);
      expect(res.status).toBe(1);
      expect(res.stderr).toContain("src/__tests__/a.test.ts:1");
      expect(res.stderr).toContain("waitForTimeout:250");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("passes a wait allowlisted with owner and reason, and ignores 0 ms flushes", () => {
    const root = fixture({
      "src/__tests__/a.test.ts": `test("x", async () => { await page.${WAIT}(250); await new Promise((r) => ${TIMER}(r, 0)); });\n`,
      "harness/config/test-wait-allowlist.json": JSON.stringify({
        entries: [
          {
            file: "src/__tests__/a.test.ts",
            owner: "Flow maintainers",
            reason: "absence assertion over a deliberate interval",
            allowed: { "waitForTimeout:250": 1 },
          },
        ],
      }),
    });
    try {
      const res = run(root);
      expect(res.status).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("fails an allowlist entry without owner and reason, and a stale count", () => {
    const root = fixture({
      "src/__tests__/a.test.ts": `test("x", () => {});\n`,
      "harness/config/test-wait-allowlist.json": JSON.stringify({
        entries: [
          {
            file: "src/__tests__/a.test.ts",
            owner: "",
            reason: "",
            allowed: { "waitForTimeout:250": 1 },
          },
        ],
      }),
    });
    try {
      const res = run(root);
      expect(res.status).toBe(1);
      expect(res.stderr).toContain("owner and reason");
      expect(res.stderr).toContain("stale allowlist");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("fails on a non-zero setTimeout sleep and Atomics.wait", () => {
    const atomicWait = "Atomics" + ".wait";
    const root = fixture({
      "src/__tests__/a.test.ts":
        `test("x", async () => { await new Promise((r) => ${TIMER}(r, 100)); ` +
        `const buf = new Int32Array(new SharedArrayBuffer(4)); ${atomicWait}(buf, 0, 0, 50); });\n`,
    });
    try {
      const res = run(root);
      expect(res.status).toBe(1);
      expect(res.stderr).toContain("setTimeout:100");
      expect(res.stderr).toContain("Atomics.wait:50");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("fails when a file has more waits than its allowlist count", () => {
    const root = fixture({
      "src/__tests__/a.test.ts": `test("x", async () => { await page.${WAIT}(250); await page.${WAIT}(250); });\n`,
      "harness/config/test-wait-allowlist.json": JSON.stringify({
        entries: [
          {
            file: "src/__tests__/a.test.ts",
            owner: "Flow maintainers",
            reason: "one is allowed",
            allowed: { "waitForTimeout:250": 1 },
          },
        ],
      }),
    });
    try {
      const res = run(root);
      expect(res.status).toBe(1);
      expect(res.stderr).toContain("found more");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("passes on the repository", () => {
    const res = run(REPO);
    expect(res.status).toBe(0);
  });
});
