/**
 * Environment for real-git test children. Jest's jsdom environment makes
 * `process.env` a copy, so a test's `beforeAll` edits never reach
 * `execFileSync("git", ...)` unless the env is passed explicitly. Ignore the
 * host system Git config (Git for Windows sets core.autocrlf=true) and pin LF.
 */
export function cleanGitEnv(
  base: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const parsed = Number.parseInt(base.GIT_CONFIG_COUNT ?? "", 10);
  const index = Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
  return {
    ...base,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_COUNT: String(index + 1),
    [`GIT_CONFIG_KEY_${index}`]: "core.autocrlf",
    [`GIT_CONFIG_VALUE_${index}`]: "false",
  };
}
