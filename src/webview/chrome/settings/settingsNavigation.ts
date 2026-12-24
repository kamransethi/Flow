/**
 * Where the Settings surface opens: an explicit deep link wins, then the page
 * the user last visited, then the first page.
 */

import {
  normalizeSettingsPageId,
  type SettingsTarget,
} from "../../../shared/settingsPages";
import { getVscodeApi } from "../../utils/vscodeApi";

interface StatefulApi {
  getState?: () => unknown;
  setState?: (state: unknown) => void;
}

const STATE_KEY = "settingsLastPage";
let memoryPage: string | undefined;

function stateApi(): StatefulApi | null {
  return getVscodeApi() as StatefulApi | null;
}

export function readLastSettingsPage(): string | undefined {
  const state = stateApi()?.getState?.();
  const stored =
    state && typeof state === "object"
      ? (state as Record<string, unknown>)[STATE_KEY]
      : undefined;
  return normalizeSettingsPageId(stored) ?? normalizeSettingsPageId(memoryPage);
}

export function writeLastSettingsPage(pageId: string): void {
  memoryPage = pageId;
  const api = stateApi();
  if (!api?.setState) return;
  const state = api.getState?.();
  api.setState({
    ...(state && typeof state === "object" ? state : {}),
    [STATE_KEY]: pageId,
  });
}

export function resolveInitialPage(
  target: SettingsTarget | undefined,
  pageIds: readonly string[],
  anchorPage?: string,
): string {
  const candidates = [target?.page, anchorPage, readLastSettingsPage()];
  for (const candidate of candidates) {
    if (candidate && pageIds.includes(candidate)) return candidate;
  }
  return pageIds[0] ?? "editor";
}
