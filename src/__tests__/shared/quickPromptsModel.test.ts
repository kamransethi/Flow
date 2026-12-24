import {
  EMPTY_QUICK_PROMPT,
  canMovePrompt,
  duplicatePrompt,
  filterPrompts,
  hasPromptErrors,
  isBuiltInPrompt,
  isPromptDirty,
  isPromptEnabled,
  movePrompt,
  removePrompt,
  replacePrompt,
  setPromptEnabled,
  uniqueCopyName,
  validatePromptDraft,
  validatePromptList,
  type QuickPrompt,
} from "../../shared/quickPromptsModel";

const make = (
  name: string,
  scope: QuickPrompt["scope"] = "document",
  extra: Partial<QuickPrompt> = {},
): QuickPrompt => ({
  name,
  prompt: `Do ${name}`,
  systemPrompt: "",
  icon: "sparkle",
  scope,
  ...extra,
});

const names = (list: readonly QuickPrompt[]) => list.map((p) => p.name);

describe("quick prompts model: classification", () => {
  it("marks seeded names as built in and everything else as custom", () => {
    expect(isBuiltInPrompt({ name: "Summarize" })).toBe(true);
    expect(isBuiltInPrompt({ name: "My prompt" })).toBe(false);
  });

  it("treats a missing enabled flag as enabled", () => {
    expect(isPromptEnabled({})).toBe(true);
    expect(isPromptEnabled({ enabled: true })).toBe(true);
    expect(isPromptEnabled({ enabled: false })).toBe(false);
  });
});

describe("quick prompts model: reorder", () => {
  const list = [make("A"), make("B", "selection"), make("C"), make("D")];

  it("moves a prompt up and down", () => {
    expect(names(movePrompt(list, "C", "up"))).toEqual(["A", "C", "B", "D"]);
    expect(names(movePrompt(list, "B", "down"))).toEqual(["A", "C", "B", "D"]);
  });

  it("does nothing at the ends", () => {
    expect(names(movePrompt(list, "A", "up"))).toEqual(names(list));
    expect(names(movePrompt(list, "D", "down"))).toEqual(names(list));
    expect(canMovePrompt(list, "A", "up")).toBe(false);
    expect(canMovePrompt(list, "D", "down")).toBe(false);
    expect(canMovePrompt(list, "B", "up")).toBe(true);
  });

  it("does nothing for an unknown name", () => {
    expect(names(movePrompt(list, "Z", "up"))).toEqual(names(list));
    expect(canMovePrompt(list, "Z", "down")).toBe(false);
  });

  it("swaps with the neighbouring visible prompt when filtered", () => {
    const visible = new Set(["A", "C", "D"]);
    expect(names(movePrompt(list, "C", "up", visible))).toEqual([
      "C",
      "B",
      "A",
      "D",
    ]);
    expect(canMovePrompt(list, "A", "up", visible)).toBe(false);
    expect(canMovePrompt(list, "D", "down", visible)).toBe(false);
  });

  it("does not mutate the input", () => {
    const before = names(list);
    movePrompt(list, "C", "up");
    expect(names(list)).toEqual(before);
  });
});

describe("quick prompts model: validation", () => {
  it("requires a name and a prompt", () => {
    const errors = validatePromptDraft({ name: "  ", prompt: "" }, []);
    expect(errors.name).toMatch(/Enter a name/);
    expect(errors.prompt).toMatch(/Enter the instruction/);
    expect(hasPromptErrors(errors)).toBe(true);
  });

  it("rejects a duplicate name regardless of case and spacing", () => {
    const errors = validatePromptDraft({ name: " summarize ", prompt: "x" }, [
      "Summarize",
    ]);
    expect(errors.name).toMatch(/already exists/);
    expect(errors.prompt).toBeUndefined();
  });

  it("rejects an over-long name", () => {
    const errors = validatePromptDraft(
      { name: "x".repeat(61), prompt: "x" },
      [],
    );
    expect(errors.name).toMatch(/60 characters/);
  });

  it("accepts a valid draft", () => {
    expect(
      hasPromptErrors(
        validatePromptDraft({ name: "Fix", prompt: "Fix it" }, []),
      ),
    ).toBe(false);
  });

  it("validates a whole list for the host", () => {
    expect(validatePromptList([make("A"), make("B")])).toBeNull();
    expect(validatePromptList([make("A"), make("a")])).toMatch(/Two prompts/);
    expect(validatePromptList([make("")])).toMatch(/needs a name/);
    expect(
      validatePromptList([make("A", "document", { prompt: " " })]),
    ).toMatch(/no instruction/);
  });
});

describe("quick prompts model: dirty tracking", () => {
  const initial = make("A");

  it("is clean for an identical draft", () => {
    expect(isPromptDirty({ ...initial }, initial)).toBe(false);
  });

  it.each([
    ["name", { name: "B" }],
    ["prompt", { prompt: "other" }],
    ["systemPrompt", { systemPrompt: "role" }],
    ["icon", { icon: "table" }],
    ["scope", { scope: "selection" as const }],
  ])("is dirty after changing %s", (_field, change) => {
    expect(isPromptDirty({ ...initial, ...change }, initial)).toBe(true);
  });

  it("ignores the enabled flag, which saves on its own", () => {
    expect(isPromptDirty({ ...initial, enabled: false }, initial)).toBe(false);
  });
});

describe("quick prompts model: list edits", () => {
  it("stores only disabled prompts with an explicit flag", () => {
    const disabled = setPromptEnabled([make("A")], "A", false);
    expect(disabled[0].enabled).toBe(false);
    const enabled = setPromptEnabled(disabled, "A", true);
    expect("enabled" in enabled[0]).toBe(false);
  });

  it("replaces, and removes, by name", () => {
    const list = [make("A"), make("B")];
    expect(names(replacePrompt(list, "A", make("A2")))).toEqual(["A2", "B"]);
    expect(names(removePrompt(list, "A"))).toEqual(["B"]);
  });

  it("builds a unique copy name", () => {
    expect(uniqueCopyName("A", ["A"])).toBe("A copy");
    expect(uniqueCopyName("A", ["A", "A copy"])).toBe("A copy 2");
    expect(uniqueCopyName("A", ["A", "a copy", "A copy 2"])).toBe("A copy 3");
  });

  it("duplicates right after the original and enabled", () => {
    const result = duplicatePrompt(
      [make("A", "document", { enabled: false }), make("B")],
      "A",
    )!;
    expect(names(result.list)).toEqual(["A", "A copy", "B"]);
    expect(result.copyName).toBe("A copy");
    expect(isPromptEnabled(result.list[1])).toBe(true);
    expect(duplicatePrompt([make("A")], "missing")).toBeNull();
  });

  it("starts a new prompt as an enabled document prompt", () => {
    expect(EMPTY_QUICK_PROMPT.scope).toBe("document");
    expect(EMPTY_QUICK_PROMPT.name).toBe("");
  });
});

describe("quick prompts model: filtering", () => {
  const list = [
    make("Shorten", "selection"),
    make("Summarize"),
    make("Rephrase", "selection", { prompt: "Say it differently" }),
  ];

  it("matches the name or the prompt text, ignoring case", () => {
    expect(names(filterPrompts(list, "SHORT"))).toEqual(["Shorten"]);
    expect(names(filterPrompts(list, "differently"))).toEqual(["Rephrase"]);
  });

  it("narrows by scope", () => {
    expect(names(filterPrompts(list, "", "selection"))).toEqual([
      "Shorten",
      "Rephrase",
    ]);
    expect(names(filterPrompts(list, "su", "selection"))).toEqual([]);
  });

  it("returns everything for an empty query", () => {
    expect(filterPrompts(list, "  ")).toHaveLength(3);
  });
});
