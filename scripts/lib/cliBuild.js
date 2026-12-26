"use strict";
/** Pure helpers for CLI bundle version/build identity (spec 229). */

const { execSync } = require("child_process");

function buildIdentity({
  env = process.env,
  cwd = process.cwd(),
  exec = execSync,
} = {}) {
  const override = env.FLOW_CLI_BUILD && String(env.FLOW_CLI_BUILD).trim();
  if (override) return override;
  try {
    const sha = exec("git rev-parse --short HEAD", {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return sha || "dev";
  } catch {
    return "dev";
  }
}

function cliDefines(version, build) {
  return {
    __FLOW_CLI_VERSION__: JSON.stringify(version),
    __FLOW_CLI_BUILD__: JSON.stringify(build),
  };
}

module.exports = { buildIdentity, cliDefines };
