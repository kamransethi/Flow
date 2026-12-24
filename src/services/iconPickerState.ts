/**
 * Icon picker state — `context.globalState`-backed (spec 121 C5).
 *
 * Two keys:
 * - `flow.iconPicker.recents`: extension-wide most-recently-used icon ids
 *   (`check`, `ph:rocket-bold`), newest first, de-duplicated, capped at
 *   {@link ICON_RECENTS_LIMIT};
 * - `flow.iconPicker.views`: the last tab + Phosphor weight per picker
 *   caller context (`panels`, `frontmatter`, `quickPrompts`, `default`).
 *
 * Not user-facing settings, so they live in globalState per the persistence
 * decision tree in harness/docs/ABSTRACTIONS.md. Everything read back is sanitized with the
 * shared rules in shared/iconPickerState.ts.
 */

import type * as vscode from "vscode";
import { ICON_PICKER_CONTEXTS } from "../shared/iconRef";
import {
  addIconRecent,
  sanitizeIconPickerViews,
  sanitizeIconRecents,
  setIconPickerView,
  type IconPickerState,
  type IconPickerViews,
} from "../shared/iconPickerState";

export const ICON_RECENTS_STATE_KEY = "flow.iconPicker.recents";
export const ICON_VIEWS_STATE_KEY = "flow.iconPicker.views";

/** Stored state, sanitized (corrupted or stale entries are dropped). */
export function getIconPickerState(
  context: vscode.ExtensionContext,
): IconPickerState {
  return {
    ids: sanitizeIconRecents(context.globalState.get(ICON_RECENTS_STATE_KEY)),
    views: sanitizeIconPickerViews(
      context.globalState.get(ICON_VIEWS_STATE_KEY),
    ),
  };
}

/** An untrusted RECORD_ICON_PICK payload. */
export interface IconPickInput {
  id: unknown;
  context: unknown;
  view: unknown;
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

function sameViews(a: IconPickerViews, b: IconPickerViews): boolean {
  return ICON_PICKER_CONTEXTS.every(
    (c) => a[c]?.tab === b[c]?.tab && a[c]?.weight === b[c]?.weight,
  );
}

/**
 * Records a pick and returns the updated state. An id `parseIconId`
 * rejects is not added; an unknown context or invalid view is not
 * remembered; unchanged values are not rewritten.
 */
export async function recordIconPick(
  context: vscode.ExtensionContext,
  pick: IconPickInput,
): Promise<IconPickerState> {
  const current = getIconPickerState(context);
  const ids =
    typeof pick.id === "string"
      ? addIconRecent(current.ids, pick.id)
      : current.ids;
  const views = setIconPickerView(current.views, pick.context, pick.view);
  if (!sameIds(ids, current.ids)) {
    await context.globalState.update(ICON_RECENTS_STATE_KEY, ids);
  }
  if (!sameViews(views, current.views)) {
    await context.globalState.update(ICON_VIEWS_STATE_KEY, views);
  }
  return { ids, views };
}
