"use strict";
/**
 * Child worker for the real-process lifecycle queue concurrency test.
 * Usage: node queueWorker.js <queueDir> <id> <resultFile> <holdMs>
 */
const fs = require("fs");
const path = require("path");
const { createLifecycleQueue } = require("../../lib/lifecycleQueue");

async function main() {
  const [queueDir, id, resultFile, holdRaw] = process.argv.slice(2);
  const holdMs = Number(holdRaw);
  const queue = createLifecycleQueue({
    queueDir,
    waitPollMs: 20,
    logEveryMs: 500,
  });
  const acquiredAt = Date.now();
  const handle = await queue.acquire({
    branch: `feat/${id}`,
    base: "develop",
    worktree: process.cwd(),
    command: "queue-worker",
  });
  const startedAt = Date.now();
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, holdMs);
  const endedAt = Date.now();
  await handle.release();
  fs.mkdirSync(path.dirname(resultFile), { recursive: true });
  fs.writeFileSync(
    resultFile,
    JSON.stringify({
      id,
      acquiredAt,
      startedAt,
      endedAt,
      waitedMs: startedAt - acquiredAt,
    }),
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
