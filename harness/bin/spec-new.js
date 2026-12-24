#!/usr/bin/env node
/**
 * Feature spec scaffolding (harness/docs/WORKFLOW.md § Spec lifecycle).
 *
 *   node harness/bin/spec-new.js <name> [--mockup <html>] [--html <html>] [--today YYYY-MM-DD]
 *
 * Creates specs/<NNN>-<slug>/{spec.md,plan.md,tasks.md,checklist.md}. A mockup
 * HTML is copied into that folder so the spec stays self-contained.
 */
"use strict";

const path = require("path");
const { createSpec } = require("../lib/specs");

function rootDir() {
  return process.env.SPEC_NEW_ROOT
    ? path.resolve(process.env.SPEC_NEW_ROOT)
    : path.resolve(__dirname, "../..");
}

function main(argv = process.argv.slice(2)) {
  const positional = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--mockup" || arg === "--html") opts.mockup = argv[++i];
    else if (arg === "--today") opts.today = argv[++i];
    else if (arg.startsWith("--")) {
      console.error(`spec:new: unknown option ${arg}`);
      return 1;
    } else positional.push(arg);
  }
  try {
    const result = createSpec(rootDir(), { ...opts, name: positional[0] });
    console.log(`spec:new: created ${result.spec}, plan.md, tasks.md and checklist.md`);
    console.log(
      `Next: fill requirements/acceptance criteria, then implement and check tasks before Status: Implemented`,
    );
    return 0;
  } catch (error) {
    console.error(`spec:new: ${error.message}`);
    return 1;
  }
}

if (require.main === module) process.exit(main());

module.exports = { main };
