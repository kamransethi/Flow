/**
 * Host wrapper over the shared tool probe (moved to core so the CLI can use
 * it). Exposes a replaceable probeTool function for host tests/mocks while the
 * shared implementation stays in src/core/graph/toolProbe.ts.
 */
import {
  compareVersions,
  isWindowsAppsStub,
  parseVersion,
  probeTool as coreProbeTool,
  resolveOnPath,
  type ToolProbeResult,
} from "../core/graph/toolProbe";

export { compareVersions, isWindowsAppsStub, parseVersion, resolveOnPath };
export type { ToolProbeResult };

export function probeTool(
  command: string,
  args: string[] = ["--version"],
): ToolProbeResult {
  return coreProbeTool(command, args);
}
