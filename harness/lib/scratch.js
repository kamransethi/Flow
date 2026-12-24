"use strict";
/**
 * harness/lib/scratch.js — clears the repo's gitignored `tmp/` scratch at
 * session start so logs, caches and agent job files do not pile up. Keeps
 * `tmp/waves/` (the wave runner writes there while a chain runs) and the
 * wave-chain lock; logs of waves marked `done` are pruned.
 */

const fs = require("fs");
const path = require("path");

const KEEP = new Set(["waves", "wave-chain.lock"]);

function pruneDoneWaveLogs(main) {
  let manifest;
  try {
    manifest = JSON.parse(
      fs.readFileSync(
        path.join(main, "harness", "config", "waves.json"),
        "utf8",
      ),
    );
  } catch {
    return [];
  }
  const removed = [];
  const dir = path.join(main, "tmp", "waves");
  for (const wave of Array.isArray(manifest.waves) ? manifest.waves : []) {
    if (wave.status !== "done" || !wave.id) continue;
    const name = `${wave.id}.log`;
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) continue;
    try {
      fs.rmSync(file, { force: true });
      removed.push(name);
    } catch {
      // Locked; retried at the next session start.
    }
  }
  return removed;
}

/** Removes repo `tmp/` scratch except wave logs and the wave-chain lock. */
function pruneScratch(main) {
  const dir = path.join(main, "tmp");
  const removed = [];
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir)) {
      if (KEEP.has(name)) continue;
      try {
        fs.rmSync(path.join(dir, name), {
          recursive: true,
          force: true,
          maxRetries: 3,
          retryDelay: 100,
        });
        removed.push(name);
      } catch {
        // Locked; retried at the next session start.
      }
    }
  }
  removed.push(...pruneDoneWaveLogs(main));
  return removed;
}

module.exports = { pruneScratch };
