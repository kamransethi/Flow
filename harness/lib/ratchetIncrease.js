"use strict";
/**
 * Pure helpers for harness/checks/lint-ratchet-increase.js (spec 153 G2, ADR 0012):
 * find numbers in the ratchet files that went up against the merge base.
 */

/** Flattens nested objects to `a.b.c -> number`; non-numbers are ignored. */
function flattenNumbers(value, prefix = "", out = {}) {
  if (typeof value === "number") {
    out[prefix] = value;
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      flattenNumbers(v, prefix ? `${prefix}.${k}` : k, out);
    }
  }
  return out;
}

/** `"name": 123` pairs of bundleBudgets.js, keyed by name. */
function budgetNumbers(source) {
  const out = {};
  const re = /"([^"]+)":\s*(\d+)/g;
  let m;
  while ((m = re.exec(source)) !== null) out[m[1]] = Number(m[2]);
  return out;
}

/** Entries whose value rose, or that are new and above zero. */
function increases(before, after) {
  const found = [];
  for (const [key, now] of Object.entries(after)) {
    const was = before[key];
    if (was === undefined ? now > 0 : now > was) {
      found.push({ key, was: was ?? 0, now });
    }
  }
  return found;
}

/** True when a commit message carries a `Ratchet-increase: <reason>` line. */
function hasReasonLine(messages) {
  return messages.some((m) => /^Ratchet-increase:\s*\S+/m.test(m));
}

module.exports = { flattenNumbers, budgetNumbers, increases, hasReasonLine };
