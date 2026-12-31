#!/usr/bin/env node
/**
 * Fetches the pinned OpenFlowKit canvas source checkout (public repo only).
 *
 *   node scripts/fetch-ofk-canvas-src.js [--no-install]
 *
 * Target: OPENFLOWKIT_SRC when set, else tmp/ofk-canvas-src (gitignored).
 * Clones and checks out the lock commit (detached), or leaves a correct clean
 * checkout alone. Refuses to clobber a dirty or different existing checkout.
 * Runs `npm ci` when node_modules is missing unless --no-install is passed.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync, execSync } = require("child_process");
const guards = require("./lib/ofkCanvasGuards");

const ROOT = path.join(__dirname, "..");
const LOCK = path.join(__dirname, "ofk-canvas", "ofk-canvas.lock.json");
const noInstall = process.argv.includes("--no-install");

const LF_ARGS = ["-c", "core.autocrlf=false"];

function git(cwd, args) {
  return execFileSync("git", [...LF_ARGS, "-C", cwd, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function runGit(args, cwd = ROOT) {
  execFileSync("git", [...LF_ARGS, ...args], { cwd, stdio: "inherit" });
}

function install(cwd) {
  if (noInstall) {
    console.log(`Run "npm ci" in ${cwd}`);
    return;
  }
  console.log(`Running "npm ci" in ${cwd}`);
  execSync("npm ci", { cwd, stdio: "inherit" });
}

function main() {
  const lock = JSON.parse(fs.readFileSync(LOCK, "utf8"));
  const target = process.env.OPENFLOWKIT_SRC
    ? path.resolve(process.env.OPENFLOWKIT_SRC)
    : path.join(ROOT, guards.FETCH_REL_DIR);

  const targetExists = fs.existsSync(target);
  let isEmptyDir = false;
  let isGitRepo = false;
  let head = null;
  let dirty = false;
  let hasVite = false;
  if (targetExists) {
    const stat = fs.statSync(target);
    isEmptyDir = stat.isDirectory() && fs.readdirSync(target).length === 0;
    if (stat.isDirectory()) {
      try {
        head = git(target, ["rev-parse", "HEAD"]);
        isGitRepo = true;
        dirty = git(target, ["status", "--porcelain"]).length > 0;
      } catch {
        isGitRepo = false;
      }
    }
    hasVite = fs.existsSync(path.join(target, "node_modules", "vite"));
  }

  const decision = guards.decideCanvasFetch({
    targetExists,
    isEmptyDir,
    isGitRepo,
    head,
    dirty,
    hasVite,
    lockCommit: lock.commit,
  });

  if (decision.action === "refuse") {
    console.error(`fetch:ofk-canvas: ${target}: ${decision.reason}`);
    process.exit(1);
  }
  if (decision.action === "noop") {
    console.log(
      `fetch:ofk-canvas: ${target} is already the pinned OpenFlowKit ${lock.version} (${lock.commit}); nothing to do`,
    );
    return;
  }
  if (decision.action === "install") {
    console.log(
      `fetch:ofk-canvas: ${target} is at the pinned commit; node_modules/vite is missing`,
    );
    install(target);
    return;
  }

  console.log(`fetch:ofk-canvas: cloning ${lock.repo} into ${target}`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  runGit(["clone", lock.repo, target]);
  runGit(["-C", target, "checkout", "--detach", lock.commit]);
  const actual = git(target, ["rev-parse", "HEAD"]);
  if (actual !== lock.commit) {
    throw new Error(
      `checkout ended at ${actual}, expected the pinned ${lock.commit}`,
    );
  }
  install(target);
  console.log(`fetch:ofk-canvas: ready at ${target} (${lock.commit})`);
}

try {
  main();
} catch (error) {
  console.error(`fetch:ofk-canvas: ${error.message}`);
  process.exit(1);
}
