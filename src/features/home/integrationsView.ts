/**
 * integrationsView.ts — the Git row of the Flow sidebar's Integrations view:
 * status dot and one line of state, opening Source Control when clicked.
 */

import type { HomeNode } from "./homeTree";

export interface GitState {
  repositories: number;
  /** Uncommitted changes across the repositories. */
  changes: number;
}

export interface IntegrationsSnapshot {
  /** Undefined when the Git extension is unavailable. */
  git: GitState | undefined;
}

export interface IntegrationsSources {
  git: () => Promise<GitState | undefined>;
}

export async function readIntegrations(
  sources: IntegrationsSources,
): Promise<IntegrationsSnapshot> {
  let git: GitState | undefined;
  try {
    git = await sources.git();
  } catch {
    git = undefined;
  }
  return { git };
}

function gitRow(git: GitState | undefined): HomeNode {
  let description: string;
  if (!git || git.repositories === 0) description = "No repository";
  else if (git.changes === 0) description = "No changes";
  else
    description = `${git.changes} unsaved change${git.changes === 1 ? "" : "s"}`;
  return {
    id: "integrations.git",
    label: "Git",
    description,
    tooltip: "Open Source Control",
    icon: "source-control",
    contextValue: "integrations.git",
    command: { command: "workbench.view.scm", title: "Open Source Control" },
  };
}

export function buildIntegrationNodes(
  snapshot: IntegrationsSnapshot,
): HomeNode[] {
  return [gitRow(snapshot.git)];
}
