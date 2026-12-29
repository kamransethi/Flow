#!/usr/bin/env node
/**
 * Release gate runner (`npm run gate:release`): the same levels as before,
 * with FLOW_REQUIRE_OFK_CANVAS=1 so a missing/stale canvas bundle fails
 * instead of a canvas test skipping (spec 249). Cross-platform.
 */
"use strict";

const { spawnSync } = require("child_process");

const commands = [
  "npm run lint:all",
  "npm run build:debug",
  "jest --forceExit",
  "npm run test:playwright",
  "npm run test:e2e",
];

for (const command of commands) {
  const result = spawnSync(command, {
    stdio: "inherit",
    shell: true,
    env: { ...process.env, FLOW_REQUIRE_OFK_CANVAS: "1" },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
