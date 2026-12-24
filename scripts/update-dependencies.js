#!/usr/bin/env node
/**
 * Update direct npm dependencies used by the extension.
 *
 * Usage:
 *   node scripts/update-dependencies.js --dry-run
 *   node scripts/update-dependencies.js
 *   node scripts/update-dependencies.js --group tiptap --no-build
 *
 * Groups are maintained here so related packages can be updated together. The
 * default updates every direct dependency in package.json, including runtime,
 * editor, diagram, spreadsheet, and build dependencies. Use --group when a
 * smaller, focused update is safer.
 */

"use strict";

const { execFileSync, spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const PACKAGE_PATH = path.join(ROOT, "package.json");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const noBuild = args.includes("--no-build");
const groupIndex = args.indexOf("--group");
const requestedGroup = groupIndex >= 0 ? args[groupIndex + 1] : undefined;

const GROUPS = {
  tiptap: (name) => name.startsWith("@tiptap/"),
  mermaid: (name) => name === "mermaid",
  ironcalc: (name) => name.startsWith("@ironcalc/"),
  tailwind: (name) => name === "tailwindcss" || name.startsWith("@tailwindcss/"),
  excalidraw: (name) => name.startsWith("@excalidraw/"),
};

// Keep known breaking major upgrades out of the unattended all-dependencies
// path. These packages require coordinated source changes or have peers that
// are not compatible with the current application.
const MAX_MAJOR_VERSIONS = {
  typescript: 5,
  "dictionary-en-us": 2,
  "@ironcalc/wasm": 0,
  "@ironcalc/wasm-xlsx": 0,
  "@ironcalc/workbook": 0,
  "@types/node": 22,
};

// Capping specific minor versions (e.g., for VS Code API matching)
const MAX_MINOR_VERSIONS = {
  "@types/vscode": "1.95",
  // Spec 168 / ADR 0020: internal engine API, upgraded by hand with its contract test.
  "@openflowkit/openflowkit-mcp": "0.3",
};

function log(message = "") {
  process.stdout.write(`${message}\n`);
}

function latestVersion(packageName) {
  try {
    return execFileSync("npm", ["view", packageName, "version"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return undefined;
  }
}

function isAllowedVersion(packageName, version) {
  const maxMinor = MAX_MINOR_VERSIONS[packageName];
  if (maxMinor !== undefined) {
    const [allowedMajor, allowedMinor] = maxMinor.split(".").map(x => Number.parseInt(x, 10));
    const [major, minor] = version.split(".").map(x => Number.parseInt(x, 10));
    if (major > allowedMajor) return false;
    if (major === allowedMajor && minor > allowedMinor) return false;
    return true;
  }

  const maxMajor = MAX_MAJOR_VERSIONS[packageName];
  if (maxMajor === undefined) return true;
  const major = Number.parseInt(version.split(".")[0], 10);
  return Number.isFinite(major) && major <= maxMajor;
}

function getPrefix(range) {
  return range.match(/^[\^~]/)?.[0] ?? "^";
}

function isUpdateableRange(range) {
  return typeof range === "string" && /^[\^~]?\d+\.\d+\.\d+$/.test(range);
}

function getTargets(packageJson) {
  const sections = ["dependencies", "devDependencies"];
  const targets = [];

  for (const section of sections) {
    for (const [name, range] of Object.entries(packageJson[section] ?? {})) {
      if (!isUpdateableRange(range)) continue;
      if (requestedGroup && !GROUPS[requestedGroup]?.(name)) continue;
      targets.push({ name, range, section });
    }
  }

  return targets;
}

function applyUpdates(packageJson, updates) {
  for (const update of updates) {
    packageJson[update.section][update.name] =
      getPrefix(update.range) + update.latest;
  }
}

function runCommand(command, commandArgs) {
  return spawnSync(command, commandArgs, {
    cwd: ROOT,
    stdio: "inherit",
    shell: process.platform === "win32",
  }).status;
}

if (requestedGroup && !GROUPS[requestedGroup]) {
  log(`Unknown group: ${requestedGroup}`);
  log(`Available groups: ${Object.keys(GROUPS).join(", ")}`);
  process.exit(1);
}

const packageJson = JSON.parse(fs.readFileSync(PACKAGE_PATH, "utf8"));
const targets = getTargets(packageJson);

log("\n━━━ Dependency Update ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
log(`Scope: ${requestedGroup ?? "all direct dependencies"}`);
if (dryRun) log("DRY RUN: no files will be changed");
log(`Checking ${targets.length} package(s) against npm…\n`);

const updates = [];
for (const target of targets) {
  const current = target.range.replace(/^[\^~]/, "");
  const latest = latestVersion(target.name);

  if (!latest) {
    log(`? ${target.name} — could not resolve; skipped`);
    continue;
  }
  if (!isAllowedVersion(target.name, latest)) {
    log(`• ${target.name} ${current} → ${latest} (skipped: compatibility cap)`);
    continue;
  }
  if (latest === current) {
    log(`✓ ${target.name} ${current}`);
    continue;
  }

  updates.push({ ...target, latest });
  log(`↑ ${target.name} ${current} → ${latest}`);
}

if (updates.length === 0) {
  log("\nAll selected dependencies are current.");
  process.exit(0);
}

if (dryRun) {
  log(`\nDry run complete: ${updates.length} update(s) available.`);
  log("Rerun without --dry-run to update package.json and package-lock.json.");
  process.exit(0);
}

applyUpdates(packageJson, updates);
fs.writeFileSync(PACKAGE_PATH, `${JSON.stringify(packageJson, null, 2)}\n`);
log(`\nUpdated package.json (${updates.length} package(s)).`);

if (runCommand("npm", ["install"]) !== 0) {
  log("npm install failed. package.json was updated; fix the install and rerun npm install.");
  process.exit(1);
}

if (!noBuild) {
  log("\nRunning roundtrip tests…");
  if (runCommand("npm", ["run", "test:roundtrip"]) !== 0) {
    log("Roundtrip tests failed after the dependency update.");
    process.exit(1);
  }

  log("\nRunning release build verification…");
  if (runCommand("npm", ["run", "build:release:no-test"]) !== 0) {
    log("Release build verification failed after the dependency update.");
    process.exit(1);
  }
}

log("\nDependency update complete. Review package.json and package-lock.json.");
