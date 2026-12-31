"use strict";
/**
 * Add an env-scoped `core.autocrlf=false` Git config after any inherited
 * GIT_CONFIG_COUNT entries so Windows system config cannot leak CRLF and
 * unrelated parent-injected entries (safe.directory, proxies) are preserved.
 */
function lfGitEnv(base = process.env) {
  const parsed = Number.parseInt(base.GIT_CONFIG_COUNT ?? "", 10);
  const index = Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
  return {
    ...base,
    GIT_CONFIG_COUNT: String(index + 1),
    [`GIT_CONFIG_KEY_${index}`]: "core.autocrlf",
    [`GIT_CONFIG_VALUE_${index}`]: "false",
  };
}

module.exports = { lfGitEnv };
