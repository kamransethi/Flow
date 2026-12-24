import {
  formatSkillSourceSpec,
  parseRepoInput,
  parseSkillSourceSpec,
  skillSourceKey,
} from "../../shared/skillSourceSpec";

describe("parseSkillSourceSpec", () => {
  it("defaults host and path", () => {
    expect(parseSkillSourceSpec("acme/agent-skills")).toEqual({
      host: "github.com",
      owner: "acme",
      repo: "agent-skills",
      skillsPath: "skills",
    });
  });

  it("reads a nested path", () => {
    expect(parseSkillSourceSpec("acme/agent-skills/.opencode/skills")).toEqual(
      expect.objectContaining({ skillsPath: ".opencode/skills" }),
    );
  });

  it("detects a host by its dot and reads the branch", () => {
    expect(parseSkillSourceSpec("ghe.example.com/team/skills#release")).toEqual(
      {
        host: "ghe.example.com",
        owner: "team",
        repo: "skills",
        skillsPath: "skills",
        branch: "release",
      },
    );
  });

  it("allows slashes in the branch", () => {
    expect(parseSkillSourceSpec("a/b/skills#feature/x")).toEqual(
      expect.objectContaining({ branch: "feature/x" }),
    );
  });

  it.each([
    "",
    "   ",
    "acme",
    "acme/skills/../x",
    "/acme/skills",
    "bad_owner/repo",
    `${"a".repeat(40)}/repo`,
    "acme/repo/a b",
    "acme/repo#",
    "acme/repo#bad branch",
    "ghe.example.com/team",
    "acme/repo//x",
  ])("rejects %j", (text) => {
    expect(parseSkillSourceSpec(text)).toEqual({ error: expect.any(String) });
  });

  it("round-trips through formatSkillSourceSpec", () => {
    for (const t of [
      "acme/agent-skills",
      "acme/agent-skills/.opencode/skills",
      "ghe.example.com/team/skills#release",
    ]) {
      const def = parseSkillSourceSpec(t);
      if ("error" in def) throw new Error(def.error);
      expect(parseSkillSourceSpec(formatSkillSourceSpec(def))).toEqual(def);
    }
  });

  it("builds a lower-cased key", () => {
    const def = parseSkillSourceSpec("Acme/Skills/Dir");
    if ("error" in def) throw new Error(def.error);
    expect(skillSourceKey(def)).toBe("github.com/acme/skills/dir");
  });
});

describe("parseRepoInput", () => {
  it("accepts owner/repo", () => {
    expect(parseRepoInput("acme/skills")).toEqual(
      expect.objectContaining({ owner: "acme", repo: "skills" }),
    );
  });

  it("reads a pasted URL with tree/branch/path", () => {
    expect(
      parseRepoInput(
        "https://ghe.example.com/acme/skills/tree/main/pkg/skills",
      ),
    ).toEqual({
      host: "ghe.example.com",
      owner: "acme",
      repo: "skills",
      skillsPath: "pkg/skills",
      branch: "main",
    });
  });

  it("strips .git from a bare repo URL", () => {
    expect(parseRepoInput("https://github.com/acme/skills.git/")).toEqual({
      host: "github.com",
      owner: "acme",
      repo: "skills",
      skillsPath: "skills",
    });
  });

  it("rejects garbage", () => {
    expect(parseRepoInput("not a url")).toEqual({ error: expect.any(String) });
    expect(parseRepoInput("https://github.com/acme")).toEqual({
      error: expect.any(String),
    });
  });
});
