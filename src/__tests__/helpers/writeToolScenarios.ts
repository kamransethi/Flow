/**
 * Behaviour every flow_* write tool must have on both surfaces (spec 140 AC10).
 * The LM test and the MCP test run the same scenarios through their own invoker.
 *
 * Tool inputs pinned here (implementer: use these names):
 *   flow_fix_broken_link             { file, target, replacement, workspace }
 *   flow_add_tag                     { file, tag, workspace }
 *   flow_set_property                { file, key, value, workspace }
 *   flow_create_note_from_template   { path, title?, template?, workspace }
 * `file`/`path`/`template` are workspace-relative; absolute paths inside the
 * workspace are accepted; anything resolving outside the workspace is refused.
 */
import * as fs from "fs";
import * as path from "path";
import { createToolFixture, type ToolFixture } from "./flowToolFixture";

export interface ToolOutcome {
  text: string;
  failed: boolean;
}

export type Invoke = (
  name: string,
  input: Record<string, unknown>,
) => Promise<ToolOutcome>;

export function describeWriteTools(
  label: string,
  makeInvoke: (
    fx: ToolFixture,
  ) => Promise<{ invoke: Invoke; teardown?: () => void }>,
): void {
  describe(`${label}: write tools (spec 140 AC10)`, () => {
    let fx: ToolFixture;
    let invoke: Invoke;
    let teardown: (() => void) | undefined;

    beforeAll(async () => {
      fx = createToolFixture({
        "roadmap.md":
          "---\ntitle: Roadmap\ntags: [plan]\n---\n# Roadmap\n\nSee [[q3-plan]] and [[okrs]].\n\nAgain [[q3-plan]].\n",
        "okrs.md": "# OKRs\n\nBack to [[roadmap]].\n",
        "templates/plan.md": "# {{title}}\n\n## Goals\n\n- \n",
      });
      const s = await makeInvoke(fx);
      invoke = s.invoke;
      teardown = s.teardown;
    }, 90000);

    afterAll(() => {
      teardown?.();
      fx.cleanup();
    });

    const run = (name: string, input: Record<string, unknown>) =>
      invoke(name, { workspace: fx.ws, ...input });

    describe("flow_fix_broken_link", () => {
      it("rewrites the broken wikilink to the replacement and leaves other text alone", async () => {
        const out = await run("flow_fix_broken_link", {
          file: "roadmap.md",
          target: "q3-plan",
          replacement: "okrs",
        });
        expect(out.failed).toBe(false);
        const after = fx.read("roadmap.md");
        expect(after).not.toContain("[[q3-plan]]");
        expect(after.match(/\[\[okrs\]\]/g)).toHaveLength(3);
        expect(after).toContain("---\ntitle: Roadmap\ntags: [plan]\n---");
        expect(after).toContain("# Roadmap");
      });

      it("refuses a file outside the workspace and writes nothing", async () => {
        const before = fx.snapshot();
        const out = await run("flow_fix_broken_link", {
          file: "../outside.md",
          target: "x",
          replacement: "y",
        });
        expect(out.failed).toBe(true);
        expect(fx.snapshot()).toEqual(before);
      });

      it("refuses when the target is not in the file, without touching it", async () => {
        const before = fx.snapshot();
        const out = await run("flow_fix_broken_link", {
          file: "okrs.md",
          target: "does-not-exist",
          replacement: "roadmap",
        });
        expect(out.failed).toBe(true);
        expect(fx.snapshot()).toEqual(before);
      });
    });

    describe("flow_add_tag", () => {
      it("adds the tag to existing frontmatter once, keeping the others", async () => {
        const first = await run("flow_add_tag", {
          file: "roadmap.md",
          tag: "#q3",
        });
        expect(first.failed).toBe(false);
        await run("flow_add_tag", { file: "roadmap.md", tag: "q3" });
        const fm = fx.read("roadmap.md").split("---")[1];
        expect(fm).toContain("plan");
        expect(fm.match(/\bq3\b/g)).toHaveLength(1);
        expect(fm).not.toContain("#q3");
      });

      it("creates frontmatter for a note that has none and keeps the body", async () => {
        await run("flow_add_tag", { file: "okrs.md", tag: "goals" });
        const after = fx.read("okrs.md");
        expect(after.startsWith("---\n")).toBe(true);
        expect(after).toContain("goals");
        expect(after).toContain("# OKRs\n\nBack to [[roadmap]].");
      });

      it("refuses a path outside the workspace and an empty tag, writing nothing", async () => {
        const before = fx.snapshot();
        expect(
          (await run("flow_add_tag", { file: "../x.md", tag: "a" })).failed,
        ).toBe(true);
        expect(
          (await run("flow_add_tag", { file: "okrs.md", tag: "  " })).failed,
        ).toBe(true);
        expect(fx.snapshot()).toEqual(before);
      });
    });

    describe("flow_set_property", () => {
      it("sets a property, replacing an existing value and keeping other keys", async () => {
        await run("flow_set_property", {
          file: "roadmap.md",
          key: "status",
          value: "draft",
        });
        await run("flow_set_property", {
          file: "roadmap.md",
          key: "status",
          value: "final",
        });
        const fm = fx.read("roadmap.md").split("---")[1];
        expect(fm).toContain("title: Roadmap");
        expect(fm.match(/status:/g)).toHaveLength(1);
        expect(fm).toContain("status: final");
        expect(fm).not.toContain("draft");
      });

      it("refuses an empty key or an outside path, writing nothing", async () => {
        const before = fx.snapshot();
        expect(
          (
            await run("flow_set_property", {
              file: "okrs.md",
              key: "",
              value: "v",
            })
          ).failed,
        ).toBe(true);
        expect(
          (
            await run("flow_set_property", {
              file: "/etc/hosts",
              key: "a",
              value: "v",
            })
          ).failed,
        ).toBe(true);
        expect(fx.snapshot()).toEqual(before);
      });
    });

    describe("flow_create_note_from_template", () => {
      it("creates the note from the template, filling the title", async () => {
        const out = await run("flow_create_note_from_template", {
          path: "q3-plan.md",
          title: "Q3 plan",
          template: "templates/plan.md",
        });
        expect(out.failed).toBe(false);
        const body = fx.read("q3-plan.md");
        expect(body).toContain("# Q3 plan");
        expect(body).toContain("## Goals");
        expect(body).not.toContain("{{title}}");
      });

      it("never overwrites an existing note", async () => {
        const before = fx.read("okrs.md");
        const out = await run("flow_create_note_from_template", {
          path: "okrs.md",
          title: "Replaced",
        });
        expect(out.failed).toBe(true);
        expect(fx.read("okrs.md")).toBe(before);
      });

      it("refuses a path outside the workspace and a missing template, creating nothing", async () => {
        const before = fx.snapshot();
        expect(
          (
            await run("flow_create_note_from_template", {
              path: "../escape.md",
              title: "x",
            })
          ).failed,
        ).toBe(true);
        expect(
          (
            await run("flow_create_note_from_template", {
              path: "new.md",
              title: "x",
              template: "templates/nope.md",
            })
          ).failed,
        ).toBe(true);
        expect(fx.snapshot()).toEqual(before);
        expect(fx.exists("new.md")).toBe(false);
      });
    });

    describe("boundaries (review: workspace argument, note files only)", () => {
      it("ignores an agent-supplied workspace outside the open ones, writing nothing", async () => {
        const before = fx.snapshot();
        const parent = path.dirname(fx.ws);
        const rel = path.relative(parent, fx.ws);
        for (const workspace of ["/", parent]) {
          expect(
            (
              await invoke("flow_set_property", {
                workspace,
                file: `${rel}/okrs.md`,
                key: "k",
                value: "v",
              })
            ).failed,
          ).toBe(true);
          expect(
            (
              await invoke("flow_create_note_from_template", {
                workspace,
                path: "planted.md",
              })
            ).failed,
          ).toBe(true);
        }
        expect(fx.snapshot()).toEqual(before);
        expect(fx.exists("planted.md")).toBe(false);
      });

      it("refuses a non-Markdown target or template, writing nothing", async () => {
        fs.writeFileSync(`${fx.ws}/package.json`, "{}\n");
        const before = fx.snapshot();
        for (const [name, input] of [
          ["flow_set_property", { file: "package.json", key: "k", value: "v" }],
          ["flow_add_tag", { file: "package.json", tag: "a" }],
          [
            "flow_fix_broken_link",
            { file: "package.json", target: "x", replacement: "y" },
          ],
          ["flow_create_note_from_template", { path: ".vscode/tasks.json" }],
          ["flow_create_note_from_template", { path: "x.sh" }],
          [
            "flow_create_note_from_template",
            { path: "copy.md", template: "package.json" },
          ],
        ] as Array<[string, Record<string, unknown>]>) {
          expect((await run(name, input)).failed).toBe(true);
        }
        expect(fx.snapshot()).toEqual(before);
        expect(fx.exists("copy.md")).toBe(false);
        expect(fx.exists(".vscode/tasks.json")).toBe(false);
      });
    });
  });
}
