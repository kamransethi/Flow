"use strict";
/**
 * Deterministic Jest shard assignment. A suite belongs to shard
 * (sha256(repo-relative-suite-path)[0..16) mod shardCount) + 1, so the same
 * suite list and shard count yield the same buckets on every machine.
 */

const crypto = require("crypto");
const { normalize } = require("./affectedTests");

function hashSuite(suite) {
  return crypto.createHash("sha256").update(normalize(suite)).digest("hex");
}

const MAX_SHARD_COUNT = 10000;

function validateShard(count, index) {
  if (!Number.isInteger(count) || count < 1 || count > MAX_SHARD_COUNT) {
    throw new Error(
      `shard count must be an integer between 1 and ${MAX_SHARD_COUNT}`,
    );
  }
  if (!Number.isInteger(index) || index < 1 || index > count) {
    throw new Error(`shard index must be between 1 and ${count}`);
  }
}

function shardFor(suite, count) {
  validateShard(count, 1);
  const bucket = BigInt(`0x${hashSuite(suite).slice(0, 16)}`) % BigInt(count);
  return Number(bucket) + 1;
}

function parseShard(value) {
  const match = /^(\d+)\/(\d+)$/.exec(String(value || ""));
  if (!match) {
    throw new Error("shard must look like i/n (for example 1/4)");
  }
  const index = Number(match[1]);
  const count = Number(match[2]);
  validateShard(count, index);
  return { index, count };
}

function assignShards(suites, count) {
  validateShard(count, 1);
  const buckets = Array.from({ length: count }, () => []);
  for (const suite of [...new Set((suites || []).map(normalize))].sort()) {
    buckets[shardFor(suite, count) - 1].push(suite);
  }
  return buckets;
}

function suitesForShard(suites, index, count) {
  validateShard(count, index);
  return assignShards(suites, count)[index - 1];
}

module.exports = {
  MAX_SHARD_COUNT,
  hashSuite,
  shardFor,
  parseShard,
  assignShards,
  suitesForShard,
};
