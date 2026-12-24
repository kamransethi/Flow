/**
 * Which files the host agent may have just changed (spec 153 B1). Stateful,
 * registers nothing. A change counts as the agent's only when Flow handed the
 * agent a prompt, or ran a `flow_*` write tool, within the last
 * `AGENT_ACTIVITY_WINDOW_MS`. Anything else (git pull, another editor, a
 * terminal) is an unknown source.
 */

import * as path from "path";

export const AGENT_ACTIVITY_WINDOW_MS = 30 * 60 * 1000;

interface Activity {
  at: number;
  /** Normalised paths the activity named. */
  files: Set<string>;
}

let activities: Activity[] = [];

function key(fsPath: string): string {
  const normal = path.normalize(fsPath);
  return process.platform === "win32" ? normal.toLowerCase() : normal;
}

function prune(now: number): void {
  activities = activities.filter((a) => now - a.at <= AGENT_ACTIVITY_WINDOW_MS);
}

/**
 * Flow handed the agent a prompt that names `files`. A hand-off naming no
 * file is not recorded: it would label every later change as the agent's.
 */
export function noteAgentHandoff(
  files: readonly string[] | undefined,
  now = Date.now(),
): void {
  prune(now);
  if (!files?.length) return;
  activities.push({ at: now, files: new Set(files.map(key)) });
}

/** A Flow write tool changed `fsPath` on the agent's behalf. */
export function noteAgentWrite(fsPath: string, now = Date.now()): void {
  noteAgentHandoff([fsPath], now);
}

/** True when the agent may have changed `fsPath` recently. */
export function wasAgentRecentlyActive(
  fsPath: string,
  now = Date.now(),
): boolean {
  prune(now);
  const k = key(fsPath);
  return activities.some((a) => a.files.has(k));
}

/** Forget everything (tests). */
export function resetAgentActivity(): void {
  activities = [];
}
