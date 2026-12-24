/**
 * doctorChecks.ts — the "Doctor" diagnostics registry. Each subsystem with
 * a host-machine prerequisite (uv/python/node on PATH, MCP registration,
 * CLI tools, …) registers its own check here, next to the code it's
 * checking — see src/features/plugins/pythonEnv.ts,
 * src/features/flow/commands.ts, src/services/diagramCli.ts,
 * src/services/updateChecker.ts, src/features/plugins/index.ts,
 * src/features/documentExport.ts for the registered checks. This module
 * itself has no knowledge of any of them.
 */

export type DoctorStatus = "pass" | "warn" | "fail" | "skip";

/** One tool that a check actually ran, with what it reported. */
export interface DoctorToolReport {
  name: string;
  status: DoctorStatus;
  version?: string;
  /** Resolved binary path, so a stale second install on PATH is visible. */
  path?: string;
  note?: string;
}

/** Commands the user runs themselves, plus the docs page, for checks Flow
 * only reads (macOS toolchain). The Doctor shows each command with a copy
 * button and a docs button. */
export interface DoctorFix {
  commands: string[];
  docsUrl: string;
  /** Context shown above the commands. */
  note?: string;
}

export interface DoctorCheckResult {
  status: DoctorStatus;
  detail: string;
  fixHint?: string;
  fix?: DoctorFix;
  tools?: DoctorToolReport[];
}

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
