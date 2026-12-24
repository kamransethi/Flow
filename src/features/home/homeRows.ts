/**
 * homeRows.ts: pure helpers behind the Flow Home snapshot (spec 160). Rows are
 * plain JSON; every click is an action id the host looks up in the registry
 * built with the snapshot, so the existing `HomeNode` builders feed Home
 * unchanged.
 */

import type {
  HomeAction,
  HomeNoteRef,
  HomeRow,
  HomeTone,
} from "../../shared/payloads/homePayloads";
import type { HomeNode } from "./homeTree";
import { pathStyleFor } from "../../core/graph/pathStyle";

/** What an action runs: a VS Code command id and its arguments (host-only; may hold objects). */
export interface HomeCommand {
  command: string;
  args?: unknown[];
}

export interface ActionRegistry {
  /** Stores `cmd` under `id` (last write wins) and returns `id`. */
  register(id: string, cmd: HomeCommand): string;
  get(id: string): HomeCommand | undefined;
  entries(): [string, HomeCommand][];
}

export function createActionRegistry(): ActionRegistry {
  const map = new Map<string, HomeCommand>();
  return {
    register(id, cmd) {
      map.set(id, cmd);
      return id;
    },
    get: (id) => map.get(id),
    entries: () => [...map.entries()],
  };
}

const TONE_BY_ICON_COLOR: Record<string, HomeTone> = {
  "charts.green": "ok",
  "charts.yellow": "warn",
  "charts.orange": "warn",
  "charts.red": "danger",
  "charts.blue": "info",
  disabledForeground: "muted",
  errorForeground: "danger",
};

/** Registers `command` under `id` and returns the id; the one place a command becomes an action. */
export function registerCommand(
  registry: ActionRegistry,
  id: string,
  command: string,
  ...args: unknown[]
): string {
  return registry.register(id, args.length ? { command, args } : { command });
}

/** A label-only action button, registered under `id`. */
export function toHomeAction(
  registry: ActionRegistry,
  id: string,
  label: string,
  command: string,
  extra: { icon?: string; danger?: boolean; args?: unknown[] } = {},
): HomeAction {
  const { args = [], ...rest } = extra;
  return {
    actionId: registerCommand(registry, id, command, ...args),
    label,
    ...rest,
  };
}

/**
 * Converts a tree node (and its children) to a plain row. Row ids are
 * `<prefix>:<node.id>`; a node with a command gets action id `row:<row id>`.
 */
export function toHomeRow(
  node: HomeNode,
  registry: ActionRegistry,
  prefix: string,
): HomeRow {
  const id = `${prefix}:${node.id}`;
  const row: HomeRow = { id, label: node.label };
  if (node.description !== undefined) row.description = node.description;
  if (node.tooltip !== undefined) row.tooltip = node.tooltip;
  if (node.icon !== undefined) row.icon = node.icon;
  const tone = node.iconColor ? TONE_BY_ICON_COLOR[node.iconColor] : undefined;
  if (tone) row.tone = tone;
  if (node.command) {
    row.actionId = registry.register(`row:${id}`, {
      command: node.command.command,
      ...(node.command.arguments ? { args: node.command.arguments } : {}),
    });
  }
  if (node.children?.length) {
    row.children = node.children.map((c) => toHomeRow(c, registry, prefix));
  }
  return row;
}

/** Registers "open this note" and returns a ref the webview can render. */
export function toNoteRef(
  registry: ActionRegistry,
  link: { workspacePath: string; path: string; title: string },
): HomeNoteRef {
  const { workspacePath, path: notePath, title } = link;
  return {
    workspacePath,
    path: notePath,
    title,
    actionId: registerCommand(
      registry,
      `open:${workspacePath}:${notePath}`,
      "vscode.open",
      pathStyleFor(workspacePath, notePath).join(workspacePath, notePath),
    ),
  };
}
