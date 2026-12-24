#!/usr/bin/env node
/**
 * Builds upstream OpenFlowKit (MIT) into dist/ofk-canvas/ as an airgapped, host-driven canvas (spec 174 P1).
 *
 *   OPENFLOWKIT_SRC=<checkout> node scripts/build-ofk-canvas.js
 *
 * Without the source checkout it prints one line and exits 0, so the extension build never fails on it.
 * The pinned upstream commit lives in scripts/ofk-canvas/ofk-canvas.lock.json.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const DEFAULT_SRC = path.join(
  os.homedir(),
  "Documents/GitHub/GitHub.com/openflowkit",
);
const LOCK = path.join(__dirname, "ofk-canvas", "ofk-canvas.lock.json");
const OUT_DIR = path.join(__dirname, "..", "dist", "ofk-canvas");

function skip(reason) {
  console.log(`${reason}; skipping`);
  process.exit(0);
}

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
  const src = path.resolve(process.env.OPENFLOWKIT_SRC || DEFAULT_SRC);
  if (
    !fs.existsSync(path.join(src, "package.json")) ||
    !fs.existsSync(path.join(src, "src", "index.tsx"))
  ) {
    skip("OpenFlowKit canvas source not found (set OPENFLOWKIT_SRC)");
  }
  if (!fs.existsSync(path.join(src, "node_modules", "vite"))) {
    skip(
      `OpenFlowKit canvas source has no node_modules (run npm ci in ${src})`,
    );
  }
  const lock = JSON.parse(fs.readFileSync(LOCK, "utf8"));
  const head = headOf(src);
  if (head && head !== lock.commit) {
    console.warn(
      `ofk-canvas: checkout HEAD ${head.slice(0, 8)} differs from the pinned ${lock.commit.slice(0, 8)} (v${lock.version}); stubs may not match`,
    );
  }
  const { build } = require("./ofk-canvas/viteConfig.js");
  await build({ src, outDir: OUT_DIR, version: `${lock.version}-airgap` });
  console.log(
    `ofk-canvas: built ${path.relative(process.cwd(), OUT_DIR)} from OpenFlowKit ${lock.version}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
