/** @jest-environment jsdom */

/** The Ask AI prompt cache keeps only well-formed, enabled prompts, typed. */

import {
  getCachedAiPrompts,
  setCachedAiPrompts,
} from "../../../webview/features/aiPromptsLoader";

describe("aiPromptsLoader", () => {
  afterEach(() => setCachedAiPrompts([]));

  it("narrows the host list to typed prompts", () => {
    setCachedAiPrompts([
      { name: "Fix tone", prompt: "Kinder", scope: "selection", icon: "" },
      {
        label: "Outline",
        prompt: "Outline it",
        scope: "document",
        icon: "list-tree",
      },
      { name: "Off", prompt: "x", scope: "document", enabled: false },
      { name: "No scope", prompt: "x" },
      { prompt: "No name", scope: "document" },
      null,
      "junk",
    ]);
    expect(getCachedAiPrompts()).toEqual([
      { name: "Fix tone", prompt: "Kinder", scope: "selection" },
      {
        name: "Outline",
        prompt: "Outline it",
        scope: "document",
        icon: "list-tree",
      },
    ]);
  });
});
