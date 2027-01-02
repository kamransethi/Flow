#!/usr/bin/env node
/**
 * Starts a feature in its own worktree (ADR 0019): branches from develop
 * (never main, never whatever is checked out), puts the worktree under
 * .opencode/worktrees/<name>, and links the main checkout's node_modules when
 * package-lock.json matches, else installs them with npm ci (log in the job
 * tmp or OS tmp). Git hooks need no install: core.hooksPath points at harness/githooks.
 *
 *   node harness/bin/start-feature.js <name> [--branch feat/x] [--base develop]
 *     [--spec specs/<NNN>-<name>] [--no-install] [--reuse-deps] [--no-reuse-deps]
 *
 * Records the owning spec in the worktree's own git dir (`flow-feature.json`),
 * inferred from a matching specs/<NNN>-<name>/ folder or given with --spec.
 * Then enter it: cd <printed path>. Finish with harness/bin/finish-feature.js.
 */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { git } = require("../lib/worktreeCleanup");
const {
  findMatchingSpec,
  normalizeSpecDir,
  writeSpecAssociation,
} = require("../lib/featureSpec");

function option(args, name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

/** The worktree path and branch for a feature name (pure; tested). */
function planStart(mainCheckout, name, { branch, base = "develop" } = {}) {
  if (!/^[A-Za-z0-9._-]+$/.test(name)) {
    throw new Error(
      `"${name}" is not a valid worktree name: letters, digits, ".", "_" and "-" only.`,
    );
  }
  return {
    path: path.join(mainCheckout, ".opencode", "worktrees", name),
    branch: branch || name,
    base,
  };
}

function main() {
  const args = process.argv.slice(2);
  const name = args.find(
    (a, i) =>
      !a.startsWith("--") &&
      !["--branch", "--base", "--spec"].includes(args[i - 1]),
  );
  if (!name) {
    console.error(
      "Usage: node harness/bin/start-feature.js <name> [--branch feat/x] [--base develop] [--spec specs/<NNN>-<name>] [--no-install]",
    );
    process.exit(2);
  }
  const mainCheckout = git(process.cwd(), [
    "rev-parse",
    "--path-format=absolute",
    "--git-common-dir",
  ]).replace(/[\\/]\.git$/, "");
  const plan = planStart(mainCheckout, name, {
    branch: option(args, "--branch"),
    base: option(args, "--base", "develop"),
  });
  if (fs.existsSync(plan.path)) {
    console.error(
      `${plan.path} already exists. Pick another name or finish that feature first.`,
    );
    process.exit(1);
  }
  let spec;
  try {
    // Validate against the base ref the worktree is created from, not the
    // main checkout's working tree.
    spec =
      normalizeSpecDir(mainCheckout, option(args, "--spec"), { ref: plan.base }) ||
      findMatchingSpec(mainCheckout, [name, plan.branch], { ref: plan.base });
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  git(mainCheckout, [
    "worktree",
    "add",
    "-q",
    "-b",
    plan.branch,
    plan.path,
    plan.base,
  ]);
  console.log(`Worktree ${plan.path} on ${plan.branch} (from ${plan.base}).`);
  // gitignore'd scratch directory for logs (spec 209): redirection into tmp/
  // must work in a fresh worktree, never falling back to the repo root.
  fs.mkdirSync(path.join(plan.path, "tmp"), { recursive: true });
  if (spec) {
    writeSpecAssociation(plan.path, spec);
    console.log(`Spec: ${spec}`);
  } else {
    console.log(
      `No spec matched "${name}". Create it with npm run spec:new -- ${name} and pass --spec specs/<NNN>-<name> to feature:finish, or re-create the worktree with --spec.`,
    );
  }

  const source = path.join(mainCheckout, "node_modules");
  const dest = path.join(plan.path, "node_modules");
  const lock = (root) => {
    try {
      // A worktree checkout can have CRLF line endings (core.autocrlf) where
      // the main checkout has LF, so compare content, not raw bytes.
      return fs
        .readFileSync(path.join(root, "package-lock.json"), "utf8")
        .replace(/\r\n/g, "\n");
    } catch {
      return null;
    }
  };
  const mainLock = lock(mainCheckout);
  // Reuse the main checkout's dependencies through a directory link: npm ci in
  // every worktree is slow and fails offline. Default to that when both trees
  // share the same lockfile; --reuse-deps forces it and --no-reuse-deps opts out.
  const reuseDeps =
    args.includes("--reuse-deps") ||
    (!args.includes("--no-reuse-deps") &&
      mainLock !== null &&
      mainLock === lock(plan.path));
  if (!args.includes("--no-install") && reuseDeps && fs.existsSync(source)) {
    if (!fs.existsSync(dest)) {
      fs.symlinkSync(
        path.resolve(source),
        dest,
        process.platform === "win32" ? "junction" : "dir",
      );
      console.log(`Dependencies linked from ${source}.`);
    }
  } else if (!args.includes("--no-install")) {
    const logFile = path.join(
      process.env.FLOW_JOB_DIR
        ? path.join(process.env.FLOW_JOB_DIR, "tmp")
        : os.tmpdir(),
      `flow-start-${name}-install.log`,
    );
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    const out = fs.openSync(logFile, "w");
    const r = spawnSync("npm", ["ci", "--no-audit", "--no-fund"], {
      cwd: plan.path,
      stdio: ["ignore", out, out],
      shell: process.platform === "win32",
    });
    fs.closeSync(out);
    if (r.status !== 0) {
      console.error(`npm ci failed in ${plan.path}. Log: ${logFile}`);
      process.exit(1);
    }
    console.log(`Dependencies installed. Log: ${logFile}`);
  }
  console.log(
    `\nEnter it: cd ${plan.path}\nMake that directory the agent session Location (start the session there or move it; a shell cd alone does not move it) so worktree-relative reviewer permissions and cost tracking use the worktree.`,
  );
}

module.exports = { planStart };

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(String(err.stderr || err.message).trim());
    process.exit(1);
  }
}
