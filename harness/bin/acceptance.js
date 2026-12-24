#!/usr/bin/env node
/**
 * Mockup frame and menu acceptance (harness/docs/ACCEPTANCE.md).
 *
 *   node harness/bin/acceptance.js new <name> --html <mockup.html> [--spec <spec-dir>]
 *   node harness/bin/acceptance.js new <name> --frames "first, second"
 *   node harness/bin/acceptance.js verify <file>
 *   node harness/bin/acceptance.js check [file...]
 */
"use strict";

const path = require("path");
const {
  createArtifacts,
  lintAcceptance,
  verifyChecklist,
} = require("../lib/acceptance");

function rootDir() {
  return process.env.ACCEPTANCE_ROOT
    ? path.resolve(process.env.ACCEPTANCE_ROOT)
    : path.resolve(__dirname, "../..");
}

function optionValue(args, name) {
  const index = args.indexOf(name);
  if (index < 0) return undefined;
  const value = args[index + 1];
  return value && !value.startsWith("--") ? value : undefined;
}

function positionalArgs(args) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--")) {
      i++;
      continue;
    }
    out.push(args[i]);
  }
  return out;
}

function main(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  const root = rootDir();

  if (command === "new") {
    const name = positionalArgs(rest)[0];
    const frames = optionValue(rest, "--frames");
    const mockup = optionValue(rest, "--html") ?? optionValue(rest, "--mockup");
    const spec = optionValue(rest, "--spec");
    try {
      const result = createArtifacts(root, {
        name,
        mockup,
        spec,
        frames: frames ? frames.split(",") : undefined,
      });
      console.log(
        `mockup: created ${result.spec}, ${result.checklist} and ${result.manifest} with ${result.frames.length} frame(s).`,
      );
      console.log(
        `Next: fill the spec and each required item, then run npm run acceptance:verify -- ${result.checklist}`,
      );
      return 0;
    } catch (error) {
      console.error(`mockup: ${error.message}`);
      return 1;
    }
  }

  if (command === "verify") {
    const file = positionalArgs(rest)[0];
    if (!file) {
      console.error("usage: node harness/bin/acceptance.js verify <file>");
      return 1;
    }
    const result = verifyChecklist(root, file, {
      onCommand: (cmd) => console.log(`acceptance: check ${cmd}`),
    });
    if (!result.ok) {
      for (const problem of result.problems) {
        console.error(`acceptance: ${problem}`);
      }
      return 1;
    }
    if (result.verified === 0) {
      console.log("acceptance: no complete rows to verify.");
      return 0;
    }
    console.log(
      `acceptance: ${result.verified} row(s) verified; evidence written to ${result.evidencePath}`,
    );
    return 0;
  }

  if (command === "check") {
    const files = positionalArgs(rest);
    const result = lintAcceptance(root, files.length > 0 ? files : undefined);
    if (result.problems.length > 0) {
      for (const problem of result.problems) {
        console.error(`lint:acceptance  ${problem}`);
      }
      return 1;
    }
    console.log(
      `lint:acceptance  OK (${result.checked} checklists, ${result.complete} complete items)`,
    );
    return 0;
  }

  console.error(
    'usage: node harness/bin/acceptance.js new <name> --html <path> [--spec <dir>] | new <name> --frames "a, b" | verify <file> | check [file...]',
  );
  return 1;
}

if (require.main === module) process.exit(main());

module.exports = { main };
