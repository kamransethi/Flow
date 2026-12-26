/**
 * CLI version/build identity injected at bundle time by scripts/build-cli.js
 * (spec 229). Unit tests and unbundled runs fall back to dev values.
 */

declare const __FLOW_CLI_VERSION__: string | undefined;
declare const __FLOW_CLI_BUILD__: string | undefined;

function injected(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : fallback;
}

export const CLI_VERSION = injected(
  typeof __FLOW_CLI_VERSION__ === "string" ? __FLOW_CLI_VERSION__ : undefined,
  "0.0.0-dev",
);

export const CLI_BUILD = injected(
  typeof __FLOW_CLI_BUILD__ === "string" ? __FLOW_CLI_BUILD__ : undefined,
  "dev",
);

export function formatCliVersion(
  version = CLI_VERSION,
  build = CLI_BUILD,
): string {
  return `flow ${version} (build ${build})`;
}
