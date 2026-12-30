"use strict";
/**
 * Pre-warms a clean checkout: refuses dirty/busy/feature-branch trees,
 * fast-forwards develop to origin/develop, and runs `npm ci` only when the
 * package-lock hash changed (or node_modules is missing). The last installed
 * lockfile hash lives in the checkout's git dir, outside the worktree.
 */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { git } = require("./worktreeCleanup");
const {
  resolveQueueDir,
  defaultIsAlive,
  createLifecycleQueue,
} = require("./lifecycleQueue");

const STATE_FILE = "flow-prewarm.json";

function isBusy(worktree, { isAlive = defaultIsAlive } = {}) {
  let queueDir;
  try {
    queueDir = resolveQueueDir(worktree);
  } catch {
    return "cannot resolve lifecycle queue";
  }
  const ownerDir = path.join(queueDir, "owner.lock");
  if (fs.existsSync(ownerDir)) {
    const ownerFile = path.join(ownerDir, "owner.json");
    try {
      const record = JSON.parse(fs.readFileSync(ownerFile, "utf8"));
      if (isAlive(record.pid)) return `lifecycle queue owner pid ${record.pid}`;
      return "lifecycle queue owner lock present";
    } catch {
      return "lifecycle queue owner metadata is unreadable";
    }
  }
  const ticketsDir = path.join(queueDir, "tickets");
  if (fs.existsSync(ticketsDir)) {
    for (const name of fs.readdirSync(ticketsDir).sort()) {
      if (!name.endsWith(".json") || name.startsWith(".")) continue;
      try {
        const record = JSON.parse(
          fs.readFileSync(path.join(ticketsDir, name), "utf8"),
        );
        if (isAlive(record.pid))
          return `lifecycle queue ticket pid ${record.pid}`;
      } catch {
        return "lifecycle queue ticket metadata is unreadable";
      }
    }
  }
  return null;
}

function lockfileHash(worktree) {
  const file = path.join(worktree, "package-lock.json");
  if (!fs.existsSync(file)) return null;
  const content = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  return crypto.createHash("sha256").update(content).digest("hex");
}

function statePath(worktree) {
  return path.join(
    git(worktree, ["rev-parse", "--absolute-git-dir"]),
    STATE_FILE,
  );
}

function readState(worktree) {
  try {
    return JSON.parse(fs.readFileSync(statePath(worktree), "utf8"));
  } catch {
    return {};
  }
}

function writeState(worktree, state) {
  fs.writeFileSync(statePath(worktree), `${JSON.stringify(state, null, 2)}\n`);
}

function defaultRunNpm(args, { cwd }) {
  const result = spawnSync("npm", args, {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  return result.status === null ? 1 : result.status;
}

async function prewarm(
  worktree,
  {
    base = "origin/develop",
    isAlive = defaultIsAlive,
    runNpm = defaultRunNpm,
  } = {},
) {
  const dirty = git(worktree, ["status", "--porcelain"])
    .split(/\r?\n/)
    .filter(Boolean);
  if (dirty.length > 0) {
    return {
      ok: false,
      refused: true,
      reason: "working tree is dirty",
      dirty,
    };
  }
  const busy = isBusy(worktree, { isAlive });
  if (busy) {
    return { ok: false, refused: true, reason: `not idle: ${busy}` };
  }
  const gitDir = git(worktree, ["rev-parse", "--absolute-git-dir"]);
  if (fs.existsSync(path.join(gitDir, "index.lock"))) {
    return { ok: false, refused: true, reason: "git index.lock is present" };
  }
  const remote = base.startsWith("origin/") ? "origin" : null;
  const remoteBranch = remote ? base.slice("origin/".length) : null;
  const expectedBranch = remoteBranch || "develop";
  const branch = git(worktree, ["branch", "--show-current"]);
  if (branch && branch !== expectedBranch) {
    return {
      ok: false,
      refused: true,
      reason: `on branch "${branch}", expected "${expectedBranch}" or detached HEAD`,
    };
  }

  let queue;
  let handle;
  try {
    queue = createLifecycleQueue({ queueDir: resolveQueueDir(worktree) });
    handle = await queue.acquire({
      branch: branch || "detached",
      base: expectedBranch,
      worktree,
      command: "prewarm",
    });
  } catch (err) {
    return {
      ok: false,
      refused: true,
      reason: `could not acquire lifecycle queue: ${err.message}`,
    };
  }

  const work = () => {
    const dirtyNow = git(worktree, ["status", "--porcelain"])
      .split(/\r?\n/)
      .filter(Boolean);
    if (dirtyNow.length > 0) {
      return {
        ok: false,
        refused: true,
        reason: "working tree is dirty",
        dirty: dirtyNow,
      };
    }
    if (git(worktree, ["branch", "--show-current"]) !== branch) {
      return {
        ok: false,
        refused: true,
        reason: "branch changed while waiting for the lifecycle queue",
      };
    }
    const before = git(worktree, ["rev-parse", "HEAD"]);
    let target;
    if (remote) {
      try {
        git(worktree, ["fetch", "--quiet", remote, remoteBranch]);
        target = git(worktree, ["rev-parse", "FETCH_HEAD^{commit}"]);
      } catch (err) {
        return {
          ok: false,
          refused: false,
          reason: `git fetch ${remote} ${remoteBranch} failed: ${err.message}`,
        };
      }
    } else {
      try {
        target = git(worktree, ["rev-parse", `${base}^{commit}`]);
      } catch (err) {
        return {
          ok: false,
          refused: false,
          reason: `cannot resolve ${base}: ${err.message}`,
        };
      }
    }
    let action = "up-to-date";
    if (before !== target) {
      let behind = true;
      try {
        git(worktree, ["merge-base", "--is-ancestor", "HEAD", target]);
      } catch {
        behind = false;
      }
      if (!behind) {
        return {
          ok: false,
          refused: true,
          reason: `HEAD is ahead of or diverged from ${base}`,
        };
      }
      try {
        git(worktree, ["merge", "--ff-only", target]);
      } catch (err) {
        return {
          ok: false,
          refused: false,
          reason: `git merge --ff-only failed: ${err.message}`,
        };
      }
      action = "fast-forwarded";
    }
    const head = git(worktree, ["rev-parse", "HEAD"]);
    const hash = lockfileHash(worktree);
    const previous = readState(worktree).lockfileHash || null;
    const nodeModules = fs.existsSync(path.join(worktree, "node_modules"));
    const needsInstall = !hash || !nodeModules || previous !== hash;
    let installed = false;
    if (needsInstall) {
      const status = runNpm(["ci", "--no-audit", "--no-fund"], {
        cwd: worktree,
      });
      if (status !== 0) {
        return {
          ok: false,
          refused: false,
          action,
          from: before,
          head,
          reason: `npm ci failed with status ${status}`,
          installed: false,
        };
      }
      if (hash)
        writeState(worktree, {
          lockfileHash: hash,
          installedAt: new Date().toISOString(),
        });
      installed = true;
    }
    return {
      ok: true,
      refused: false,
      action,
      from: before,
      head,
      lockfileHash: hash,
      installed,
      lockfileChanged: previous !== hash,
    };
  };

  let result;
  try {
    result = work();
  } catch (err) {
    result = {
      ok: false,
      refused: false,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
  try {
    await handle.release();
  } catch (err) {
    if (result.ok) {
      return {
        ok: false,
        refused: false,
        reason: `could not release lifecycle queue: ${err.message}`,
      };
    }
  }
  return result;
}

module.exports = {
  prewarm,
  isBusy,
  lockfileHash,
  statePath,
  readState,
};
