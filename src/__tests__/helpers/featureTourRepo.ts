import * as fs from "fs";
import * as path from "path";

export const FEATURE_TOUR_REPO_URL =
  "https://github.com/kamransethi/flow-feature-tour";

/**
 * Locate the public feature-tour repo used by CLI and E2E tests. It normally
 * sits beside this repository (or beside a worktree's main checkout) as
 * `flow-feature-tour`; `FLOW_FEATURE_TOUR_ROOT` overrides the location.
 */
export function resolveFeatureTourRoot(): string {
  const override = process.env.FLOW_FEATURE_TOUR_ROOT?.trim();
  if (override) {
    const resolved = path.resolve(override);
    if (isFeatureTourRepo(resolved)) return resolved;
    throw new Error(
      `FLOW_FEATURE_TOUR_ROOT points at "${override}", which is not a flow-feature-tour checkout.`,
    );
  }
  const lookedIn: string[] = [];
  let current = path.resolve(__dirname);
  while (true) {
    const candidate = path.join(path.dirname(current), "flow-feature-tour");
    if (!lookedIn.includes(candidate)) {
      lookedIn.push(candidate);
      if (isFeatureTourRepo(candidate)) return fs.realpathSync(candidate);
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error(
    `Feature tour repo not found. Clone ${FEATURE_TOUR_REPO_URL} beside this repository as "flow-feature-tour", or set FLOW_FEATURE_TOUR_ROOT. Looked in: ${lookedIn.join(", ")}`,
  );
}

function isFeatureTourRepo(dir: string): boolean {
  return (
    fs.existsSync(path.join(dir, "README.md")) &&
    fs.existsSync(path.join(dir, "01_writing"))
  );
}
