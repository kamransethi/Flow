"use strict";
/**
 * Picks Jest's worker count from the machine's RAM and CPUs. Each jsdom worker
 * peaks near 1 GB, so one worker per 5 GB keeps a 24 GB machine around 4 workers
 * (~4 GB peak) instead of the 11 CPU-based workers that make it thrash.
 * FLOW_JEST_WORKERS overrides the calculation.
 */
const GB = 1024 ** 3;

function jestMaxWorkers({ totalMemory, parallelism, override } = {}) {
  const requested = Number.parseInt(override ?? "", 10);
  if (Number.isInteger(requested) && requested > 0) return requested;
  const byCpu = Math.max(1, (parallelism ?? 1) - 1);
  const byRam = Math.max(1, Math.floor((totalMemory ?? 0) / (5 * GB)));
  return Math.max(1, Math.min(byCpu, byRam));
}

module.exports = { jestMaxWorkers };
