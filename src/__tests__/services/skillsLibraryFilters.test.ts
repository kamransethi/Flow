import type * as vscode from "vscode";
import {
  SKILLS_FILTERS_KEY,
  createSkillsFilterStore,
} from "../../services/skillsLibraryFilters";
import { DEFAULT_SAVED_SKILL_FILTERS } from "../../shared/skillsLibraryFilters";

function makeContext(initial?: unknown) {
  const store = new Map<string, unknown>();
  if (initial !== undefined) store.set(SKILLS_FILTERS_KEY, initial);
  const context = {
    globalState: {
      get: jest.fn((key: string) => store.get(key)),
      update: jest.fn((key: string, value: unknown) => {
        store.set(key, value);
        return Promise.resolve();
      }),
    },
  } as unknown as vscode.ExtensionContext;
  return { context, store };
}

describe("skills filter store (globalState)", () => {
  it("reads defaults from nothing or garbage", () => {
    expect(createSkillsFilterStore(makeContext().context).get()).toEqual(
      DEFAULT_SAVED_SKILL_FILTERS,
    );
    expect(createSkillsFilterStore(makeContext(42).context).get()).toEqual(
      DEFAULT_SAVED_SKILL_FILTERS,
    );
  });

  it("round-trips sanitised filters under skillsLibrary.filters", async () => {
    const { context, store } = makeContext();
    const filters = createSkillsFilterStore(context);
    await filters.set({ source: "hub", risk: "low", query: "no", extra: 1 });
    expect(store.get("skillsLibrary.filters")).toEqual({
      ...DEFAULT_SAVED_SKILL_FILTERS,
      source: "hub",
      risk: "low",
    });
    expect(filters.get().source).toBe("hub");
  });
});
