/** @jest-environment node */
/**
 * Spec 153 F1: a walkthrough step that completes on a setting must name a
 * live setting. The "Turn on AI" step waited on the deprecated `llmProvider`,
 * which nothing writes any more, so it could never complete.
 */
import * as fs from "fs";
import * as path from "path";

interface Pkg {
  contributes: {
    configuration: {
      properties: Record<string, { deprecationMessage?: string }>;
    };
    walkthroughs: Array<{
      steps: Array<{ id: string; completionEvents?: string[] }>;
    }>;
  };
}

const pkg = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "../../../package.json"), "utf8"),
) as Pkg;

describe("walkthrough completion events", () => {
  const events = pkg.contributes.walkthroughs.flatMap((w) =>
    w.steps.flatMap((s) =>
      (s.completionEvents ?? [])
        .filter((e) => e.startsWith("onSettingChanged:"))
        .map((e) => ({ step: s.id, key: e.slice("onSettingChanged:".length) })),
    ),
  );

  it("has at least one setting-driven step (the AI step)", () => {
    expect(events.some((e) => e.step === "ai")).toBe(true);
  });

  it.each(events.map((e) => [e.step, e.key]))(
    "step %s completes on a live setting (%s)",
    (_step, key) => {
      const prop = pkg.contributes.configuration.properties[key];
      expect(prop).toBeDefined();
      expect(prop.deprecationMessage).toBeUndefined();
    },
  );

  it("the AI step completes on aiConnection", () => {
    expect(events.find((e) => e.step === "ai")?.key).toBe("flow.aiConnection");
  });
});
