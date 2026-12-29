/**
 * doctorChecks.ts — the "Doctor" diagnostics registry. Each subsystem with a
 * host-machine prerequisite (uv/python/node on PATH, MCP registration, CLI
 * tools, ...) registers its own check here, next to the code it's checking.
 * Tool detection itself lives in `src/core/graph/doctorTools.ts` so the CLI
 * `flow doctor` and the Settings Doctor share one implementation.
 */

import type { DoctorCheckResult } from "../core/graph/doctorTools";

export type {
  DoctorFix,
  DoctorStatus,
  DoctorToolReport,
  DoctorCheckResult,
} from "../core/graph/doctorTools";

export interface DoctorCheck {
  id: string;
  label: string;
  /** One-line explanation of why this check matters, shown under the label. */
  description: string;
  /** Lower runs/shows first. Doctor page and background sweep both sort by this. */
  priority: number;
  run(): Promise<DoctorCheckResult>;
}

let checks: DoctorCheck[] = [];

export function registerDoctorCheck(check: DoctorCheck): void {
  if (checks.some((c) => c.id === check.id)) {
    throw new Error(
      `A doctor check with id "${check.id}" is already registered`,
    );
  }
  checks.push(check);
}

export async function runAllDoctorChecks(): Promise<
  (DoctorCheck & { result: DoctorCheckResult })[]
> {
  const settled = await Promise.allSettled(checks.map((c) => c.run()));
  return checks
    .map((c, i) => {
      const outcome = settled[i];
      const result: DoctorCheckResult =
        outcome.status === "fulfilled"
          ? outcome.value
          : {
              status: "fail",
              detail:
                outcome.reason instanceof Error
                  ? outcome.reason.message
                  : String(outcome.reason),
            };
      return { ...c, result };
    })
    .sort((a, b) => a.priority - b.priority);
}

/** Test-only: clears the registry so tests don't leak state into each other. */
export function __resetDoctorChecksForTest(): void {
  checks = [];
}
