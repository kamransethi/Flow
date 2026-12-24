/**
 * Spec 159: the bundled skill catalog — validation of every folder under
 * `skills/`, rendering, hashing (including extra files), classification,
 * recommendation and loading from disk.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  classifyInstalledSkill,
  getBundledSkillsDir,
  hashSkill,
  loadBundledSkills,
  parseBundledSkill,
  recommendedSkill,
  renderPlaceholders,
  renderSkillFile,
  renderSkillFiles,
  type BundledSkill,
} from "../../services/bundledSkills";
import { PRODUCT } from "../../shared/productIdentity";
import { REPO_SKILLS_DIR } from "../helpers/repoSkills";

const MANIFEST = JSON.stringify({ label: "Demo skill", recommendFor: [".md"] });

function files(entries: Record<string, string>): Map<string, string> {
  return new Map(Object.entries(entries));
}

function demo(
  skillMd = "---\nname: demo\ndescription: Does a demo thing.\n---\n\n# Demo\n",
  extra: Record<string, string> = {},
  manifest = MANIFEST,
): BundledSkill {
  return parseBundledSkill(
    "demo",
    files({ "SKILL.md": skillMd, "flow-skill.json": manifest, ...extra }),
  );
}

describe("the repo's bundled skills", () => {
  it("all load without problems", async () => {
    const { skills, problems } = await loadBundledSkills(REPO_SKILLS_DIR);
    expect(problems).toEqual([]);
    expect(skills.map((s) => s.name)).toEqual([
      "flow-markdown",
      "flow-presentation",
    ]);
  });

  it("render with no markers or placeholders left", async () => {
    const { skills } = await loadBundledSkills(REPO_SKILLS_DIR);
    for (const skill of skills) {
      for (const file of renderSkillFiles(skill, "1.0.0")) {
        expect(file.content).not.toMatch(/<!-- (BEGIN|END) GENERATED|\{\{/);
      }
    }
  });
});

describe("parseBundledSkill", () => {
  it("reads name, description, label, recommendation and order", () => {
    const skill = demo();
    expect(skill).toMatchObject({
      name: "demo",
      description: "Does a demo thing.",
      label: "Demo skill",
      recommendFor: [".md"],
      order: 100,
      body: "# Demo\n",
      files: [],
    });
    expect(skill.hash).toBe(hashSkill("# Demo\n"));
  });

  it("substitutes product placeholders in frontmatter, body and extra files", () => {
    const skill = demo(
      "---\nname: demo\ndescription: For the {{product.name}}.\n---\n\n{{ product.shortName }} rocks.\n",
      { "references/a.md": "In {{product.name}}." },
    );
    expect(skill.description).toBe(`For the ${PRODUCT.name}.`);
    expect(skill.body).toBe(`${PRODUCT.shortName} rocks.\n`);
    expect(skill.files[0].content).toBe(`In ${PRODUCT.name}.`);
  });

  it("strips generated-block markers from the body", () => {
    const skill = demo(
      "---\nname: demo\ndescription: D.\n---\n\nA\n<!-- BEGIN GENERATED x: note -->\nB\n<!-- END GENERATED x -->\nC\n",
    );
    expect(skill.body).toBe("A\nB\nC\n");
  });

  it.each([
    [
      "no SKILL.md",
      files({ "flow-skill.json": MANIFEST }),
      "SKILL.md is missing",
    ],
    [
      "no manifest",
      files({ "SKILL.md": "---\nname: demo\n---\n" }),
      "flow-skill.json is missing",
    ],
    [
      "no frontmatter",
      files({ "SKILL.md": "# Demo\n", "flow-skill.json": MANIFEST }),
      "no frontmatter",
    ],
    [
      "a name that differs from the folder",
      files({
        "SKILL.md": "---\nname: other\ndescription: D.\n---\n",
        "flow-skill.json": MANIFEST,
      }),
      "must match the folder name",
    ],
    [
      "an empty description",
      files({
        "SKILL.md": "---\nname: demo\ndescription:\n---\n",
        "flow-skill.json": MANIFEST,
      }),
      "description must be",
    ],
    [
      "a description YAML can't hold plain",
      files({
        "SKILL.md": "---\nname: demo\ndescription: Use it: now.\n---\n",
        "flow-skill.json": MANIFEST,
      }),
      "plain YAML scalar",
    ],
    [
      "an unknown placeholder",
      files({
        "SKILL.md":
          "---\nname: demo\ndescription: D.\n---\n\n{{product.owner}}\n",
        "flow-skill.json": MANIFEST,
      }),
      "Unknown placeholder {{product.owner}}",
    ],
    [
      "install-time metadata in the source",
      files({
        "SKILL.md":
          "---\nname: demo\ndescription: D.\nmetadata:\n  content-hash: abc\n---\n",
        "flow-skill.json": MANIFEST,
      }),
      "added at install",
    ],
    [
      "invalid manifest JSON",
      files({
        "SKILL.md": "---\nname: demo\ndescription: D.\n---\n",
        "flow-skill.json": "{",
      }),
      "not valid JSON",
    ],
    [
      "a manifest without a label",
      files({
        "SKILL.md": "---\nname: demo\ndescription: D.\n---\n",
        "flow-skill.json": "{}",
      }),
      '"label"',
    ],
    [
      "an extension without a dot",
      files({
        "SKILL.md": "---\nname: demo\ndescription: D.\n---\n",
        "flow-skill.json": JSON.stringify({ label: "L", recommendFor: ["md"] }),
      }),
      '"recommendFor"',
    ],
    [
      "an unknown manifest field",
      files({
        "SKILL.md": "---\nname: demo\ndescription: D.\n---\n",
        "flow-skill.json": JSON.stringify({ label: "L", icon: "x" }),
      }),
      "unknown field(s) icon",
    ],
  ])("rejects %s", (_label, input, message) => {
    expect(() => parseBundledSkill("demo", input)).toThrow(message);
  });

  it("rejects an invalid name even when it matches the folder", () => {
    expect(() =>
      parseBundledSkill(
        "Bad_Name",
        files({
          "SKILL.md": "---\nname: Bad_Name\ndescription: D.\n---\n",
          "flow-skill.json": MANIFEST,
        }),
      ),
    ).toThrow("lowercase letters");
  });
});

describe("renderSkillFile", () => {
  it("adds the generated-by marker, hash and version after the source metadata", () => {
    const skill = demo(
      "---\nname: demo\ndescription: D.\nlicense: MIT\nmetadata:\n  author: Someone\n---\n\n# Demo\n",
    );
    expect(renderSkillFile(skill, "2.0.0")).toBe(
      [
        "---",
        "name: demo",
        "description: D.",
        "license: MIT",
        "metadata:",
        "  author: Someone",
        "  generated-by: flow-editor",
        `  content-hash: ${skill.hash}`,
        '  extension-version: "2.0.0"',
        "---",
        "",
        "# Demo",
        "",
      ].join("\n"),
    );
  });

  it("writes SKILL.md first, then the extra files, never the manifest", () => {
    const skill = demo(undefined, {
      "references/b.md": "B",
      "assets/a.txt": "A",
    });
    expect(renderSkillFiles(skill, "1.0.0").map((f) => f.path)).toEqual([
      "SKILL.md",
      "assets/a.txt",
      "references/b.md",
    ]);
  });
});

describe("classifyInstalledSkill with extra files", () => {
  const skill = demo(undefined, { "references/a.md": "Alpha\n" });
  const installed = new Map(
    renderSkillFiles(skill, "1.0.0").map((f) => [f.path, f.content]),
  );
  const reader =
    (overrides: Record<string, string | undefined> = {}) =>
    async (rel: string) =>
      rel in overrides ? overrides[rel] : installed.get(rel);

  it("is current when every file matches", async () => {
    expect(await classifyInstalledSkill(skill, reader())).toBe("current");
  });

  it("is outdated when an extra file is edited or deleted", async () => {
    expect(
      await classifyInstalledSkill(
        skill,
        reader({ "references/a.md": "Beta\n" }),
      ),
    ).toBe("outdated");
    expect(
      await classifyInstalledSkill(
        skill,
        reader({ "references/a.md": undefined }),
      ),
    ).toBe("outdated");
  });

  it("hashes extra files into the content hash", () => {
    expect(skill.hash).not.toBe(hashSkill(skill.body));
  });
});

describe("recommendedSkill", () => {
  const md = demo();
  const alsoMd = parseBundledSkill(
    "early",
    files({
      "SKILL.md": "---\nname: early\ndescription: D.\n---\n",
      "flow-skill.json": JSON.stringify({
        label: "Early",
        recommendFor: [".md", ".html"],
        order: 1,
      }),
    }),
  );

  it("picks the lowest order among matching skills, case-insensitively", () => {
    expect(recommendedSkill([md, alsoMd], "/w/notes.MD")?.name).toBe("early");
    expect(recommendedSkill([md], "/w/notes.md")?.name).toBe("demo");
  });

  it("returns undefined when no skill matches", () => {
    expect(recommendedSkill([md, alsoMd], "/w/data.csv")).toBeUndefined();
    expect(recommendedSkill([md], "/w/Makefile")).toBeUndefined();
  });
});

describe("loadBundledSkills", () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-skills-"));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  function write(rel: string, content: string): void {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }

  it("reads nested files and reports a broken folder without failing the rest", async () => {
    write("good/SKILL.md", "---\nname: good\ndescription: D.\n---\n\nBody\n");
    write("good/flow-skill.json", MANIFEST);
    write("good/references/deep/x.md", "X");
    write("good/.DS_Store", "junk");
    write("broken/SKILL.md", "no frontmatter");
    write("broken/flow-skill.json", MANIFEST);
    write("README.md", "not a skill folder");

    const { skills, problems } = await loadBundledSkills(dir);
    expect(skills.map((s) => s.name)).toEqual(["good"]);
    expect(skills[0].files.map((f) => f.path)).toEqual([
      "references/deep/x.md",
    ]);
    expect(problems).toEqual([
      'Skipped bundled skill "broken": SKILL.md has no frontmatter',
    ]);
  });

  it("reports a missing catalog folder", async () => {
    const { skills, problems } = await loadBundledSkills(
      path.join(dir, "nope"),
    );
    expect(skills).toEqual([]);
    expect(problems[0]).toMatch(/^Can't read bundled skills at /);
  });

  it("resolves dist/skills under the extension path", () => {
    expect(getBundledSkillsDir("/ext")).toBe(
      path.join("/ext", "dist", "skills"),
    );
  });
});

describe("renderPlaceholders", () => {
  it("leaves text without placeholders unchanged", () => {
    expect(renderPlaceholders("a { b } {c}")).toBe("a { b } {c}");
  });
});
