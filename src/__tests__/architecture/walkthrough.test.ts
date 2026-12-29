/** @jest-environment node */
/** The Get Started walkthrough steps resolve to real titles and media files. */
import * as fs from "fs";
import * as path from "path";

interface Step {
  id: string;
  title: string;
  description: string;
  media?: { markdown?: string };
}

const root = path.resolve(__dirname, "../../..");
const pkg = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8"),
) as {
  contributes: {
    walkthroughs: { id: string; steps: Step[] }[];
  };
};
const nls = JSON.parse(
  fs.readFileSync(path.join(root, "package.nls.json"), "utf8"),
) as Record<string, string>;

const resolve = (s: string) =>
  s.replace(/^%([^%]+)%$/, (_m, k: string) => nls[k] ?? s);

const steps =
  pkg.contributes.walkthroughs.find((w) => w.id === "flow.getStarted")?.steps ??
  [];

describe("Get Started walkthrough", () => {
  it("has steps and takes titles/descriptions from package.nls.json", () => {
    expect(steps.length).toBeGreaterThan(0);
    for (const step of steps) {
      expect(step.title).toMatch(/^%[^%]+%$/);
      expect(step.description).toMatch(/^%[^%]+%$/);
      expect(nls[step.title.slice(1, -1)]).toBeDefined();
      expect(nls[step.description.slice(1, -1)]).toBeDefined();
    }
  });

  it("has no environment-setup step", () => {
    expect(
      steps.filter((s) => /environment|set\s*up flow/i.test(resolve(s.title))),
    ).toEqual([]);
  });

  it("links its media markdown files that exist", () => {
    for (const step of steps) {
      if (!step.media?.markdown) continue;
      expect(fs.existsSync(path.join(root, step.media.markdown))).toBe(true);
    }
  });

  it("opens every step body with the step title and has body text", () => {
    for (const step of steps) {
      const media = step.media?.markdown;
      expect(media).toBeTruthy();
      const lines = fs
        .readFileSync(path.join(root, media!), "utf8")
        .trim()
        .split(/\r?\n/);
      expect(lines[0]).toBe(`# ${resolve(step.title)}`);
      expect(lines.slice(1).join("\n").trim().length).toBeGreaterThan(80);
    }
  });
});
