/**
 * Environment for real-git test children. Jest's jsdom environment makes
 * `process.env` a copy, so a test's `beforeAll` edits never reach
 * `execFileSync("git", ...)` unless the env is passed explicitly. Ignore the
 * host system Git config (Git for Windows sets core.autocrlf=true) and pin LF.
 */
export function cleanGitEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "core.autocrlf",
    GIT_CONFIG_VALUE_0: "false",
  };
}
