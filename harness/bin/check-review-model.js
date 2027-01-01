#!/usr/bin/env node
/**
 * Checks the reviewer agents' pinned models are present in `opencode models`
 * (spec 279). Run before dispatching a reviewer or starting a wave.
 *
 *   node harness/bin/check-review-model.js
 * Env: CHECK_REVIEW_MODEL_ROOT  scan a different root (tests)
 *      FLOW_OPENCODE_BIN        OpenCode executable override
 */
"use strict";

const path = require("path");
const { checkReviewerModels } = require("../lib/reviewerModel");

function main({ root: rootOpt, run } = {}) {
  const root =
    rootOpt ||
    (process.env.CHECK_REVIEW_MODEL_ROOT
      ? path.resolve(process.env.CHECK_REVIEW_MODEL_ROOT)
      : path.resolve(__dirname, "../.."));
  const result = checkReviewerModels(root, run ? { run } : {});
  for (const entry of result.models) {
    console.log(
      `${entry.agent}: ${entry.model || "(no model pinned)"} — ${entry.available ? "available" : "unavailable"}`,
    );
  }
  if (result.ok) {
    console.log("check:review-model  OK");
    return 0;
  }
  console.log(`check:review-model  ${result.reason}`);
  return 1;
}

if (require.main === module) process.exit(main());

module.exports = { main };
