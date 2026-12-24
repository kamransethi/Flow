/**
 * Builds dist/side-bundles/ (Mermaid parser, OpenFlowKit engine + data) once
 * per checkout for tests that exercise the real side bundles.
 */
import { execSync } from "child_process";
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
export const SIDE_BUNDLES_DIR = path.join(REPO_ROOT, "dist", "side-bundles");
const BUILD_LOCK = path.join(
  os.tmpdir(),
  `flow-side-bundle-build-${crypto.createHash("sha1").update(REPO_ROOT).digest("hex").slice(0, 12)}.lock`,
);
const BUILD_STAMP = path.join(SIDE_BUNDLES_DIR, ".build-stamp");
const LOCK_STALE_MS = 180_000;

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function acquireBuildLock(): void {
  const deadline = Date.now() + LOCK_STALE_MS;
  for (;;) {
    try {
      fs.mkdirSync(BUILD_LOCK);
      return;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    }
    try {
      if (Date.now() - fs.statSync(BUILD_LOCK).mtimeMs > LOCK_STALE_MS) {
        fs.rmSync(BUILD_LOCK, { recursive: true, force: true });
        continue;
      }
    } catch {
      continue;
    }
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${BUILD_LOCK}`);
    }
    sleepSync(200);
  }
}

function buildFingerprint(): string {
  const hash = crypto.createHash("sha1");
  const files: string[] = [
    path.join(REPO_ROOT, "scripts", "build-side-bundles.js"),
  ];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) files.push(full);
    }
  };
  walk(path.join(REPO_ROOT, "src"));
  files.sort();
  for (const file of files) {
    const st = fs.statSync(file);
    hash.update(path.relative(REPO_ROOT, file).split(path.sep).join("/"));
    hash.update(`${st.size}:${st.mtimeMs};`);
  }
  return hash.digest("hex");
}

function buildOutputsExist(): boolean {
  return ["mermaid-parse.js", "ofk-engine.js"].every((name) =>
    fs.existsSync(path.join(SIDE_BUNDLES_DIR, name)),
  );
}

export function buildSideBundles(): void {
  acquireBuildLock();
  try {
    const fingerprint = buildFingerprint();
    const current = fs.existsSync(BUILD_STAMP)
      ? fs.readFileSync(BUILD_STAMP, "utf8")
      : "";
    if (current === fingerprint && buildOutputsExist()) return;
    execSync("node scripts/build-side-bundles.js", {
      cwd: REPO_ROOT,
      stdio: "ignore",
    });
    fs.writeFileSync(BUILD_STAMP, fingerprint);
  } finally {
    fs.rmSync(BUILD_LOCK, { recursive: true, force: true });
  }
}
