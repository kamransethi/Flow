import { buildSourceSpec } from "../../../webview/skills-panel/SourceDialogs";

const empty = { repo: "", path: "", branch: "", host: "" };

describe("buildSourceSpec", () => {
  it("accepts owner/repo", () => {
    expect(buildSourceSpec({ ...empty, repo: "acme/agent-skills" })).toEqual({
      spec: "acme/agent-skills",
      id: "custom:github.com/acme/agent-skills/skills",
    });
  });

  it("fills host, folder and branch from a pasted URL", () => {
    expect(
      buildSourceSpec({
        ...empty,
        repo: "https://ghe.example.com/team/skills/tree/dev/agents",
      }),
    ).toMatchObject({ spec: "ghe.example.com/team/skills/agents#dev" });
  });

  it("lets a filled field win over the URL", () => {
    expect(
      buildSourceSpec({
        ...empty,
        repo: "acme/x",
        path: "agents",
        branch: "dev",
        host: "ghe.example.com",
      }),
    ).toMatchObject({ spec: "ghe.example.com/acme/x/agents#dev" });
  });

  it("puts each error on its own field", () => {
    expect(buildSourceSpec({ ...empty, repo: "nope" })).toEqual({
      errors: { repo: "Use owner/repo." },
    });
    expect(buildSourceSpec({ ...empty, repo: "a/b", path: "../x" })).toEqual({
      errors: { path: "Folder path is not valid." },
    });
    expect(buildSourceSpec({ ...empty, repo: "a/b", branch: "a..b" })).toEqual({
      errors: { branch: "Branch is not valid." },
    });
    expect(
      buildSourceSpec({ ...empty, repo: "a/b", host: "bad_host.com" }),
    ).toEqual({ errors: { host: "Host is not valid." } });
  });
});
