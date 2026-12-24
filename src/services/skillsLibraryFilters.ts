/**
 * Skills Library remembered filters, per user (`globalState`, spec 162).
 * Not a setting, so it lives in a Memento (ABSTRACTIONS.md persistence tree).
 * Everything read back is sanitised by the shared rules.
 */

import type * as vscode from "vscode";
import {
  sanitizeSavedSkillFilters,
  type SavedSkillFilters,
} from "../shared/skillsLibraryFilters";

export const SKILLS_FILTERS_KEY = "skillsLibrary.filters";

export interface SkillsFilterStore {
  get(): SavedSkillFilters;
  set(filters: unknown): Promise<void>;
}

export function createSkillsFilterStore(
  context: vscode.ExtensionContext,
): SkillsFilterStore {
  return {
    get: () =>
      sanitizeSavedSkillFilters(
        context.globalState.get<unknown>(SKILLS_FILTERS_KEY),
      ),
    async set(filters) {
      await context.globalState.update(
        SKILLS_FILTERS_KEY,
        sanitizeSavedSkillFilters(filters),
      );
    },
  };
}
