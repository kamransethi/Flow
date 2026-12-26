"use strict";
/**
 * Repo-wide FIFO lifecycle queue for the gate and finish boundaries (ADR 0038).
 *
 * State lives in `<git-common-dir>/flow-lifecycle-queue/v1/` so every linked
 * worktree shares it and worktree cleanup/tmp cleanup cannot remove it:
 *   tickets/<timestamp>-<random>.json  waiters (and the live owner, for visibility)
 *   owner.lock/owner.json              current owner (mkdir is the atomic claim)
 *   quarantine/                        reclaimed dead owner/tickets and released locks
 *
 * A live holder is never stolen from. Liveness is PID-based, so a blocking
 * spawnSync in the owner cannot make it look dead; a reused live PID fails safe
 * by waiting rather than running two finishes at once. Corrupt metadata,
 * unknown PID state and unwritable queue paths fail closed.
 */

const crypto = require("crypto");
const fsDefault = require("fs");
const path = require("path");
const { git } = require("./worktreeCleanup");

const QUEUE_ROOT = "flow-lifecycle-queue";
const QUEUE_VERSION = "v1";
const TRANSIENT_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);

function queueRootFromCommonDir(commonDir) {
  return path.join(path.resolve(commonDir), QUEUE_ROOT, QUEUE_VERSION);
}

/** Resolve the shared queue directory from the main checkout or any linked worktree. */
function resolveQueueDir(start = process.cwd()) {
  const common = git(start, [
    "rev-parse",
    "--path-format=absolute",
    "--git-common-dir",
  ]);
  return queueRootFromCommonDir(common);
}

function defaultIsAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    if (err && err.code === "EPERM") return true;
    if (err && err.code === "ESRCH") return false;
    throw err;
  }
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransient(err) {
  return Boolean(err) && TRANSIENT_CODES.has(err.code);
}

function formatDuration(ms) {
  const seconds = Math.max(0, ms) / 1000;
  return `${seconds.toFixed(seconds < 10 ? 1 : 0)}s`;
}

function nowMs(now) {
  const value = now();
  return typeof value === "number" ? value : new Date(value).getTime();
}

function randomToken(random) {
  return `${random()}${random()}`.replace(/[^a-zA-Z0-9]/g, "").slice(0, 32);
}

function validateRecord(record, file) {
  const fail = (what) => {
    throw new Error(
      `Corrupt lifecycle queue metadata at ${file}: ${what}. Inspect the queue directory before removing it; refusing to proceed unlocked.`,
    );
  };
  if (!record || typeof record !== "object" || Array.isArray(record))
    fail("not a JSON object");
  if (record.version !== 1) fail("unsupported version");
  for (const key of ["token", "branch", "base", "command"])
    if (typeof record[key] !== "string" || record[key].length === 0)
      fail(`missing ${key}`);
  if (typeof record.worktree !== "string") fail("missing worktree");
  if (!Number.isInteger(record.pid) || record.pid <= 0) fail("invalid pid");
  for (const key of ["createdAtMs", "startedAtMs"])
    if (typeof record[key] !== "number" || !Number.isFinite(record[key]))
      fail(`invalid ${key}`);
  return record;
}

function createLifecycleQueue({
  queueDir,
  fs = fsDefault,
  now = Date.now,
  pid = process.pid,
  sleep = defaultSleep,
  isAlive = defaultIsAlive,
  random = () => crypto.randomBytes(8).toString("hex"),
  log = () => {},
  waitPollMs = 200,
  logEveryMs = 2000,
  retryDelayMs = 50,
  maxFsRetries = 8,
} = {}) {
  if (!queueDir) throw new Error("lifecycle queue needs a queueDir");
  const root = path.resolve(queueDir);
  const ticketsDir = path.join(root, "tickets");
  const ownerDir = path.join(root, "owner.lock");
  const quarantineDir = path.join(root, "quarantine");

  async function withRetry(label, fn) {
    let last;
    for (let attempt = 0; attempt <= maxFsRetries; attempt++) {
      try {
        return fn();
      } catch (err) {
        last = err;
        if (!isTransient(err) || attempt === maxFsRetries) break;
        await sleep(retryDelayMs * (attempt + 1));
      }
    }
    throw new Error(
      `Lifecycle queue ${label} failed at ${root}: ${last ? last.message : "unknown error"}. Refusing to proceed unlocked.`,
      { cause: last },
    );
  }

  async function ensureDirs() {
    try {
      for (const dir of [root, ticketsDir, quarantineDir]) {
        await withRetry("mkdir", () => fs.mkdirSync(dir, { recursive: true }));
      }
    } catch (err) {
      throw new Error(
        `Cannot initialise lifecycle queue at ${root}: ${err.message}. Refusing to proceed unlocked.`,
        { cause: err },
      );
    }
  }

  function corrupt(file, err) {
    return new Error(
      `Corrupt lifecycle queue metadata at ${file}: ${err.message}. Inspect the queue directory before removing it; refusing to proceed unlocked.`,
      { cause: err },
    );
  }

  async function readText(file, { missingIsCorrupt = false } = {}) {
    let last;
    for (let attempt = 0; attempt <= maxFsRetries; attempt++) {
      try {
        return fs.readFileSync(file, "utf8");
      } catch (err) {
        last = err;
        if (err.code === "ENOENT") {
          if (!missingIsCorrupt) return null;
          throw corrupt(file, new Error("file is missing"));
        }
        if (!isTransient(err) || attempt === maxFsRetries) break;
        await sleep(retryDelayMs * (attempt + 1));
      }
    }
    if (missingIsCorrupt) throw corrupt(file, last);
    throw new Error(
      `Cannot read lifecycle queue file ${file}: ${last.message}. Refusing to proceed unlocked.`,
      { cause: last },
    );
  }

  async function listDir(dir) {
    try {
      return await withRetry("readdir", () => fs.readdirSync(dir));
    } catch (err) {
      if (err.cause && err.cause.code === "ENOENT") return [];
      throw err;
    }
  }

  function liveness(record, source) {
    try {
      return Boolean(isAlive(record.pid));
    } catch (err) {
      throw new Error(
        `Cannot determine whether lifecycle queue PID ${record.pid} in ${source} is alive: ${err.message}. Refusing to proceed unlocked.`,
        { cause: err },
      );
    }
  }

  function parsedRecord(text, file) {
    let record;
    try {
      record = JSON.parse(text);
    } catch (err) {
      throw corrupt(file, err);
    }
    return validateRecord(record, file);
  }

  async function readOwner() {
    let stat;
    try {
      stat = await withRetry("stat", () => fs.statSync(ownerDir));
    } catch (err) {
      if (err.cause && err.cause.code === "ENOENT") return null;
      throw err;
    }
    if (!stat.isDirectory()) {
      throw corrupt(ownerDir, new Error("owner.lock is not a directory"));
    }
    const file = path.join(ownerDir, "owner.json");
    let text = null;
    for (let attempt = 0; attempt <= maxFsRetries; attempt++) {
      text = await readText(file);
      if (text !== null) break;
      if (attempt === maxFsRetries) {
        throw corrupt(file, new Error("file is missing"));
      }
      // The winner creates owner.lock before renaming owner.json into it.
      await sleep(retryDelayMs * (attempt + 1));
    }
    const record = parsedRecord(text, file);
    return { dir: ownerDir, file, record, alive: liveness(record, file) };
  }

  function ticketPath(id) {
    return path.join(ticketsDir, `${id}.json`);
  }

  async function readTickets() {
    const names = await listDir(ticketsDir);
    const files = names
      .filter((name) => name.endsWith(".json") && !name.startsWith("."))
      .sort();
    const tickets = [];
    for (const name of files) {
      const file = path.join(ticketsDir, name);
      const text = await readText(file);
      if (text === null) continue; // removed between list and read
      const record = parsedRecord(text, file);
      tickets.push({
        id: name.slice(0, -".json".length),
        file,
        path: file,
        record,
      });
    }
    return tickets;
  }

  function quarantinePath(prefix) {
    return path.join(
      quarantineDir,
      `${prefix}-${nowMs(now)}-${random()}-${pid}`,
    );
  }

  async function moveToQuarantine(source, prefix) {
    for (let attempt = 0; attempt <= maxFsRetries; attempt++) {
      const dest = quarantinePath(prefix);
      try {
        fs.renameSync(source, dest);
        return dest;
      } catch (err) {
        if (err.code === "ENOENT") return null;
        if (isTransient(err) && attempt < maxFsRetries) {
          await sleep(retryDelayMs * (attempt + 1));
          continue;
        }
        throw new Error(
          `Cannot move ${source} to lifecycle queue quarantine: ${err.message}. Refusing to proceed unlocked.`,
          { cause: err },
        );
      }
    }
    return null;
  }

  async function cleanupPath(target) {
    if (!target) return;
    try {
      await withRetry("remove", () =>
        fs.rmSync(target, { recursive: true, force: true }),
      );
    } catch {
      // Quarantined debris must never block the next finish.
    }
  }

  async function reclaimOwner(owner) {
    const dest = await moveToQuarantine(owner.dir, "owner-lock");
    if (dest) {
      log(
        `reclaimed dead queue holder ${owner.record.branch} (pid ${owner.record.pid}) to quarantine/${path.basename(dest)}.`,
      );
    }
  }

  async function reclaimDeadTickets(tickets) {
    const live = [];
    for (const ticket of tickets) {
      if (liveness(ticket.record, ticket.path)) {
        live.push(ticket);
        continue;
      }
      const dest = await moveToQuarantine(ticket.path, "ticket");
      if (dest) {
        log(
          `reclaimed dead queue ticket for ${ticket.record.branch} (pid ${ticket.record.pid}) to quarantine/${path.basename(dest)}.`,
        );
      }
    }
    return live;
  }

  async function createTicket({ branch, base, worktree, command }) {
    for (let attempt = 0; attempt <= maxFsRetries; attempt++) {
      const createdAtMs = nowMs(now);
      const token = randomToken(random);
      const id = `${String(createdAtMs).padStart(16, "0")}-${token.slice(0, 16)}`;
      const file = ticketPath(id);
      const record = {
        version: 1,
        token,
        pid,
        branch,
        base,
        worktree,
        command,
        createdAtMs,
        startedAtMs: createdAtMs,
      };
      const temp = path.join(
        ticketsDir,
        `.tmp-${pid}-${token.slice(16, 24)}-${attempt}.json`,
      );
      try {
        fs.writeFileSync(temp, `${JSON.stringify(record, null, 2)}\n`, {
          flag: "wx",
        });
        fs.renameSync(temp, file);
        return { id, file, path: file, record };
      } catch (err) {
        try {
          fs.rmSync(temp, { force: true });
        } catch {
          // best-effort temp cleanup
        }
        if (isTransient(err) && attempt < maxFsRetries) {
          await sleep(retryDelayMs * (attempt + 1));
          continue;
        }
        throw new Error(
          `Cannot create lifecycle queue ticket in ${ticketsDir}: ${err.message}. Refusing to proceed unlocked.`,
          { cause: err },
        );
      }
    }
    throw new Error(
      `Cannot create lifecycle queue ticket in ${ticketsDir}. Refusing to proceed unlocked.`,
    );
  }

  async function removeTicket(file) {
    if (!file) return;
    try {
      await withRetry("remove ticket", () => fs.rmSync(file, { force: true }));
    } catch {
      // The ticket becomes a dead record if removal is not possible; release
      // still removes the owner lock so the queue cannot deadlock on cleanup.
    }
  }

  async function writeOwner(record) {
    const file = path.join(ownerDir, "owner.json");
    const temp = path.join(ownerDir, `.owner-${pid}-${random()}.tmp`);
    try {
      for (let attempt = 0; attempt <= maxFsRetries; attempt++) {
        try {
          fs.writeFileSync(temp, `${JSON.stringify(record, null, 2)}\n`);
          fs.renameSync(temp, file);
          return;
        } catch (err) {
          if (isTransient(err) && attempt < maxFsRetries) {
            await sleep(retryDelayMs * (attempt + 1));
            continue;
          }
          throw err;
        }
      }
    } finally {
      try {
        fs.rmSync(temp, { force: true });
      } catch {
        // best-effort temp cleanup
      }
    }
  }

  function makeHandle(token, ticket, alreadyOwner) {
    return {
      token,
      ticketId: ticket ? ticket.id : null,
      ticketFile: ticket ? ticket.file : null,
      queueDir: root,
      alreadyOwner,
      async release() {
        if (alreadyOwner) return;
        const ownToken = this.token;
        const owner = await readOwner();
        if (!owner) {
          await removeTicket(ticket ? ticket.file : null);
          return;
        }
        if (owner.record.token !== ownToken) {
          throw new Error(
            `Refusing to release lifecycle queue: owner record belongs to ${owner.record.branch} (pid ${owner.record.pid}), not this finish.`,
          );
        }
        await removeTicket(ticket ? ticket.file : null);
        const dest = await moveToQuarantine(owner.dir, "owner-released");
        await cleanupPath(dest);
      },
    };
  }

  async function acquire({
    branch,
    base = "develop",
    worktree = "",
    command = "finish",
    token: providedToken,
    signal,
  } = {}) {
    if (typeof branch !== "string" || !branch)
      throw new Error("lifecycle queue acquire needs a branch");
    if (typeof base !== "string" || !base)
      throw new Error("lifecycle queue acquire needs a base");
    if (typeof worktree !== "string")
      throw new Error("lifecycle queue worktree must be a string");
    if (typeof command !== "string" || !command)
      throw new Error("lifecycle queue acquire needs a command");
    // Standalone gate waits behind any same-branch holder; duplicate fail-fast
    // protects finishes from another finish, not a gate from the work it queues for.
    const duplicateBlocked = (otherCommand) =>
      command !== "gate" && otherCommand !== "gate";

    await ensureDirs();
    let ticket = null;
    let waitStartedAtMs = null;
    let lastLogAtMs = null;
    const acquiredAtMs = nowMs(now);

    const abortError = () => {
      const err = new Error(
        "Interrupted while waiting in the lifecycle queue.",
      );
      err.code = "QUEUE_ABORTED";
      return err;
    };

    const throwIfAborted = async () => {
      if (signal && signal.aborted) {
        if (ticket) await removeTicket(ticket.file);
        throw abortError();
      }
    };

    const maybeLogWait = (ownerRecord, waitingTickets) => {
      const at = nowMs(now);
      if (lastLogAtMs !== null && at - lastLogAtMs < logEveryMs) return;
      lastLogAtMs = at;
      if (!ticket) return;
      const index = waitingTickets.findIndex((t) => t.file === ticket.file);
      const position = index >= 0 ? index + 1 : waitingTickets.length + 1;
      const waited = formatDuration(at - (waitStartedAtMs ?? acquiredAtMs));
      if (ownerRecord) {
        const held = formatDuration(at - ownerRecord.startedAtMs);
        log(
          `waiting at position ${position}: holder ${ownerRecord.command} ${ownerRecord.branch} (pid ${ownerRecord.pid}) for ${held}; waited ${waited}.`,
        );
      } else {
        log(
          `waiting at position ${position} for an earlier queue ticket; waited ${waited}.`,
        );
      }
    };

    while (true) {
      await throwIfAborted();
      await ensureDirs();
      const owner = await readOwner();
      if (owner) {
        if (owner.alive) {
          if (providedToken && owner.record.token === providedToken) {
            if (owner.record.branch !== branch || owner.record.base !== base) {
              throw new Error(
                `Lifecycle queue token matches holder ${owner.record.branch} into ${owner.record.base}, not ${branch} into ${base}.`,
              );
            }
            return makeHandle(owner.record.token, null, true);
          }
          if (providedToken && command === "gate") {
            throw new Error(
              `Lifecycle queue token does not match holder ${owner.record.command} ${owner.record.branch} into ${owner.record.base} (pid ${owner.record.pid}); refusing to proceed.`,
            );
          }
          if (
            duplicateBlocked(owner.record.command) &&
            owner.record.branch === branch &&
            owner.record.base === base
          ) {
            throw new Error(
              `A finish for ${branch} into ${base} is already running (pid ${owner.record.pid}, started ${formatDuration(nowMs(now) - owner.record.startedAtMs)} ago). Wait for it instead of starting a duplicate.`,
            );
          }
          const all = await reclaimDeadTickets(await readTickets());
          const duplicate = all.find(
            (t) =>
              duplicateBlocked(t.record.command) &&
              t.record.branch === branch &&
              t.record.base === base &&
              (!ticket || t.file !== ticket.file),
          );
          if (duplicate) {
            if (ticket) await removeTicket(ticket.file);
            throw new Error(
              `Another finish for ${branch} into ${base} is already queued (pid ${duplicate.record.pid}, ticket ${path.basename(duplicate.file)}). Wait for it instead of starting a duplicate.`,
            );
          }
          if (!ticket) {
            ticket = await createTicket({ branch, base, worktree, command });
            waitStartedAtMs = nowMs(now);
          }
          const waiting = all.filter(
            (t) => t.record.token !== owner.record.token,
          );
          maybeLogWait(owner.record, waiting);
          await sleep(waitPollMs);
          continue;
        }
        await reclaimOwner(owner);
        continue;
      }

      const live = await reclaimDeadTickets(await readTickets());
      const duplicate = live.find(
        (t) =>
          duplicateBlocked(t.record.command) &&
          t.record.branch === branch &&
          t.record.base === base &&
          (!ticket || t.file !== ticket.file),
      );
      if (duplicate) {
        if (ticket) await removeTicket(ticket.file);
        throw new Error(
          `Another finish for ${branch} into ${base} is already queued (pid ${duplicate.record.pid}, ticket ${path.basename(duplicate.file)}). Wait for it instead of starting a duplicate.`,
        );
      }
      if (!ticket) {
        ticket = await createTicket({ branch, base, worktree, command });
        waitStartedAtMs = nowMs(now);
      }
      const sorted = live
        .concat(ticket)
        .filter((t, i, arr) => arr.findIndex((x) => x.file === t.file) === i)
        .sort((a, b) => a.id.localeCompare(b.id));
      const mine = sorted.findIndex((t) => t.file === ticket.file);
      if (mine < 0) {
        await removeTicket(ticket.file);
        ticket = await createTicket({ branch, base, worktree, command });
        continue;
      }
      if (sorted[0].file !== ticket.file) {
        maybeLogWait(null, sorted);
        await sleep(waitPollMs);
        continue;
      }

      let won = false;
      let winnerErr = null;
      for (let attempt = 0; attempt <= maxFsRetries; attempt++) {
        await throwIfAborted();
        try {
          fs.mkdirSync(ownerDir);
          won = true;
          break;
        } catch (err) {
          if (err.code === "EEXIST") {
            break;
          }
          if (isTransient(err) && attempt < maxFsRetries) {
            winnerErr = err;
            await sleep(retryDelayMs * (attempt + 1));
            continue;
          }
          winnerErr = err;
          break;
        }
      }
      if (!won) {
        if (winnerErr) {
          throw new Error(
            `Cannot claim lifecycle queue owner lock at ${ownerDir}: ${winnerErr.message}. Refusing to proceed unlocked.`,
            { cause: winnerErr },
          );
        }
        await sleep(waitPollMs);
        continue;
      }

      const startedAtMs = nowMs(now);
      const record = {
        version: 1,
        token: ticket.record.token,
        pid,
        branch,
        base,
        worktree,
        command,
        createdAtMs: ticket.record.createdAtMs,
        startedAtMs,
      };
      try {
        await writeOwner(record);
      } catch (err) {
        try {
          await withRetry("cleanup failed owner lock", () =>
            fs.rmSync(ownerDir, { recursive: true, force: true }),
          );
        } catch {
          // leave the corrupt owner lock for fail-closed recovery
        }
        throw new Error(
          `Cannot write lifecycle queue owner record at ${ownerDir}: ${err.message}. Refusing to proceed unlocked.`,
          { cause: err },
        );
      }
      const waitedMs = startedAtMs - (waitStartedAtMs ?? acquiredAtMs);
      log(
        `acquired for ${branch} into ${base} after ${formatDuration(waitedMs)} (pid ${pid}).`,
      );
      return makeHandle(ticket.record.token, ticket, false);
    }
  }

  return { queueDir: root, acquire };
}

module.exports = {
  createLifecycleQueue,
  resolveQueueDir,
  queueRootFromCommonDir,
  defaultIsAlive,
  formatDuration,
};
