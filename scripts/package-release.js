#!/usr/bin/env node
/**
 * Runs `vsce package` for the local/release scripts without triggering vsce's
 * automatic `vscode:prepublish` build. By default it runs the release build
 * itself (like prepublish did); `--prebuilt` skips it for callers that already
 * built and tested (vsix). Restores package.json on errors, exit and signals.
 */
"use strict";

const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const { VSCE_PACKAGE_FLAGS } = require("./lib/packaging.js");
const { temporaryPackageText } = require("./lib/releasePlan.js");

const root = path.join(__dirname, "..");
const packageJsonPath = path.join(root, "package.json");
const original = fs.readFileSync(packageJsonPath, "utf8");
const pkg = JSON.parse(original);
const args = process.argv.slice(2);
const prebuilt = args.includes("--prebuilt");
const extra = args.filter((arg) => arg !== "--prebuilt").join(" ");

function restore() {
  try {
    fs.writeFileSync(packageJsonPath, original);
  } catch {
    // Best effort on exit; the next command will report the broken manifest.
  }
}

process.on("exit", restore);
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    restore();
    process.exit(128 + (signal === "SIGINT" ? 2 : 15));
  });
}

try {
  const releaseEnv = { ...process.env, FLOW_REQUIRE_OFK_CANVAS: "1" };
  if (!prebuilt) {
    execSync("npm run build:release:no-test", { cwd: root, stdio: "inherit", env: releaseEnv });
  } else {
    // --prebuilt must not bypass the release canvas guard (spec 249).
    execSync("npm run verify-build:release", { cwd: root, stdio: "inherit", env: releaseEnv });
  }
  fs.writeFileSync(
    packageJsonPath,
    temporaryPackageText(original, { publisher: pkg.publisher, name: pkg.name }),
  );
  execSync(`npx vsce package ${VSCE_PACKAGE_FLAGS}${extra ? ` ${extra}` : ""}`, {
    cwd: root,
    stdio: "inherit",
  });
} catch (error) {
  process.exitCode = error.status || 1;
} finally {
  restore();
}
