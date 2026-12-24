import {
  buildCatalogSkill,
  needsHarness,
  parseSkillMarkdown,
  type SkillSourceDef,
} from "../../services/skillMetadata";

const hub: SkillSourceDef = {
  id: "repo-hub",
  label: "Repo Hub",
  host: "github.com",
  owner: "acme",
  repo: "skills",
  skillsPath: "skills",
};

const SAMPLE = `---
name: generate-test-plan
description: Generate comprehensive test plans for software releases.
version: 1.0.0
category: generate
domain: [delivery, testing]
tags:
 - test-plan
metadata:
  lifecycle: experimental
  version: "1.0.0"
  owner: group:platform
  tags:
    - certified
    - test-plan
    - qa
  scope: global
  category: Testing
  audience: Technical
  risk_tier: medium
---
# Test Plan Generation Skill

Reads \`core/harness/src/conventions/testing.md\`.
`;

const PLAIN = `---
name: business-logic
description: Performs triage and remediation of Business Logic SAST vulnerabilities
version: 1.0.0
metadata:
  tags: A04:2021 - Insecure Design
---

# Business Logic Triage`;

const CRLF =
  "---\r\nname: link-workspace-packages\r\ndescription: 'Link workspace packages in monorepos.'\r\n---\r\n\r\n# Link Workspace Packages\r\n";

describe("parseSkillMarkdown", () => {
  it("splits frontmatter from the body (LF and CRLF)", () => {
    const a = parseSkillMarkdown(SAMPLE);
    expect(a.frontmatter.name).toBe("generate-test-plan");
    expect(a.body.startsWith("# Test Plan Generation Skill")).toBe(true);
    const b = parseSkillMarkdown(CRLF);
    expect(b.frontmatter.description).toBe(
      "Link workspace packages in monorepos.",
    );
    expect(b.body.trim()).toBe("# Link Workspace Packages");
  });

  it("keeps the whole text as body when there is no or broken frontmatter", () => {
    expect(parseSkillMarkdown("# Just text").body).toBe("# Just text");
    const broken = parseSkillMarkdown("---\nname: [unclosed\n---\nBody");
    expect(broken.frontmatter).toEqual({});
    expect(broken.body).toBe("Body");
  });
});

describe("needsHarness", () => {
  it("detects references to a harness folder", () => {
    expect(needsHarness(SAMPLE)).toBe(true);
    expect(needsHarness(PLAIN)).toBe(false);
    expect(
      needsHarness(
        "x",
        '{"dependencies":{"templates":["core/harness/src/templates/a.md"]}}',
      ),
    ).toBe(true);
  });
});

describe("buildCatalogSkill", () => {
  const base = {
    fileCount: 11,
    sizeBytes: 48000,
    folderUrl: "https://x/tree/main/skills/n",
  };

  it("reads metadata category and generic metadata fields", () => {
    const skill = buildCatalogSkill({
      ...base,
      source: hub,
      name: "generate-test-plan",
      skillMd: SAMPLE,
      metadataJson: '{"triggers":["/generate-test-plan","/test-plan"]}',
    });
    expect(skill).toMatchObject({
      id: "repo-hub/generate-test-plan",
      category: "Development",
      rawCategory: "Testing",
      lifecycle: "experimental",
      risk: "medium",
      audience: "Technical",
      owner: "group:platform",
      version: "1.0.0",
      trust: "certified",
      needsHarness: true,
      triggers: ["/generate-test-plan", "/test-plan"],
      reviews: [],
    });
    expect(skill.tags).toEqual(["certified", "test-plan", "qa"]);
  });

  it("splits string tags and leaves missing metadata null", () => {
    const skill = buildCatalogSkill({
      ...base,
      source: hub,
      name: "business-logic",
      skillMd: PLAIN,
    });
    expect(skill.category).toBe("Uncategorized");
    expect(skill.rawCategory).toBeNull();
    expect(skill.version).toBe("1.0.0");
    expect(skill.tags).toEqual(["A04:2021 - Insecure Design"]);
    expect(skill.trust).toBe("none");
    expect(skill.lifecycle).toBeNull();
  });

  it("reads a skill with no category as Uncategorized", () => {
    const skill = buildCatalogSkill({
      ...base,
      source: hub,
      name: "link-workspace-packages",
      skillMd: CRLF,
    });
    expect(skill.category).toBe("Uncategorized");
    expect(skill.description).toBe("Link workspace packages in monorepos.");
    expect(skill.risk).toBeNull();
  });

  it("ignores malformed side files", () => {
    const skill = buildCatalogSkill({
      ...base,
      source: hub,
      name: "n",
      skillMd: SAMPLE,
      metadataJson: "{not json",
    });
    expect(skill.triggers).toEqual([]);
  });

  it("reads always_on, disable-model-invocation and top-level author", () => {
    const text = `---
name: example
author: Example Team
always_on: true
disable-model-invocation: true
description: Plan the day.
metadata:
  category: Documentation
---
body
`;
    const skill = buildCatalogSkill({
      ...base,
      source: hub,
      name: "example",
      skillMd: text,
    });
    expect(skill).toMatchObject({
      alwaysOn: true,
      userInvokedOnly: true,
      owner: "Example Team",
      category: "Content Creation",
      requiresCli: null,
    });
  });
});
