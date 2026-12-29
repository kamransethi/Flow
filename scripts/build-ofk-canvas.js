#!/usr/bin/env node
/**
 * Builds upstream OpenFlowKit (MIT) into dist/ofk-canvas/ as an airgapped, host-driven canvas (spec 174 P1).
 *
 *   OPENFLOWKIT_SRC=<checkout> node scripts/build-ofk-canvas.js
 *
 * Without the source checkout it prints one line and exits 0 in dev mode, so the
 * extension build never fails on it. Release paths set FLOW_REQUIRE_OFK_CANVAS=1
 * (or pass --require) and fail with an actionable message instead of silently
 * omitting the canvas (spec 249). The pinned upstream commit lives in
 * scripts/ofk-canvas/ofk-canvas.lock.json.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const guards = require("./lib/ofkCanvasGuards");

const ROOT = path.join(__dirname, "..");
const LOCK = path.join(__dirname, "ofk-canvas", "ofk-canvas.lock.json");
const OUT_DIR = path.join(ROOT, "dist", "ofk-canvas");
const requireMode = guards.isRequireMode(process.env, process.argv.slice(2));

/** The checkout's HEAD, or null when it is not a git checkout. */
function headOf(src) {
  try {
    return execFileSync("git", ["-C", src, "rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

async function main() {
  const src = guards.resolveCanvasSource({
    root: ROOT,
    env: process.env,
    homedir: os.homedir(),
    existsSync: fs.existsSync,
  });
  const lock = JSON.parse(fs.readFileSync(LOCK, "utf8"));
  const head = headOf(src);
  const decision = guards.evaluateCanvasBuild({
    requireMode,
    hasCheckout:
      fs.existsSync(path.join(src, "package.json")) &&
      fs.existsSync(path.join(src, "src", "index.tsx")),
    hasVite: fs.existsSync(path.join(src, "node_modules", "vite")),
    head,
    lockCommit: lock.commit,
    src,
  });
  for (const warning of decision.warnings ?? []) console.warn(warning);
  if (decision.status === "skip") {
    console.log(`${decision.message}; skipping`);
    process.exit(0);
  }
  if (decision.status === "error") {
    console.error(`ofk-canvas: ${decision.message}`);
    process.exit(1);
  }
  const { build } = require("./ofk-canvas/viteConfig.js");
  await build({ src, outDir: OUT_DIR, version: `${lock.version}-airgap` });
  const stamp = guards.createCanvasStamp({ dir: OUT_DIR, lock, sourceHead: head });
  guards.writeCanvasStamp(OUT_DIR, stamp);
  console.log(
    `ofk-canvas: built ${path.relative(process.cwd(), OUT_DIR)} from OpenFlowKit ${lock.version} (${stamp.fileCount} files, ${stamp.totalBytes} bytes)`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
