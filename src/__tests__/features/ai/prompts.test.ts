/**
 * Tests for pure utility functions in features/ai/prompts.ts.
 */

import {
  DEFAULT_QUICK_PROMPTS,
  resolveTemplateVars,
} from "../../../features/ai/prompts";
import { BUILT_IN_PROMPT_NAMES } from "../../../shared/quickPromptsModel";

describe("built-in prompt names", () => {
  it("match the prompts the extension seeds", () => {
    expect(DEFAULT_QUICK_PROMPTS.map((p) => p.name)).toEqual([
      ...BUILT_IN_PROMPT_NAMES,
    ]);
  });
});

describe("resolveTemplateVars", () => {
  it("replaces a single variable", () => {
    expect(resolveTemplateVars("Hello {{name}}", { name: "World" })).toBe(
      "Hello World",
    );
  });

  it("replaces multiple variables", () => {
    expect(
      resolveTemplateVars("{{greeting}} {{name}}!", {
        greeting: "Hi",
        name: "Alice",
      }),
    ).toBe("Hi Alice!");
  });

  it("leaves unknown variables unchanged", () => {
    expect(resolveTemplateVars("Hello {{unknown}}", {})).toBe(
      "Hello {{unknown}}",
    );
  });

  it("replaces the same variable multiple times", () => {
    expect(resolveTemplateVars("{{x}} and {{x}}", { x: "hello" })).toBe(
      "hello and hello",
    );
  });

  it("returns string unchanged when no template vars", () => {
    expect(resolveTemplateVars("No variables here", { x: "y" })).toBe(
      "No variables here",
    );
  });

  it("handles empty string", () => {
    expect(resolveTemplateVars("", {})).toBe("");
  });

  it("handles empty replacement value", () => {
    expect(resolveTemplateVars("Hello {{name}}", { name: "" })).toBe("Hello ");
  });
});
