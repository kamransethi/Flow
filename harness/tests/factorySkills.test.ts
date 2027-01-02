/** @jest-environment node */
/**
 * Factory skill contracts (specs/189-superpowers-factory): static routing and
 * instruction smoke tests, not behavioural evaluation of an agent.
 */
import * as fs from "fs";
import * as path from "path";

const ROOT = path.resolve(__dirname, "../..");
const read = (...parts: string[]): string =>
  fs.readFileSync(path.join(ROOT, ...parts), "utf8");

const build = read(".agents", "skills", "flow-build", "SKILL.md");
const debug = read(".agents", "skills", "flow-debug", "SKILL.md");
const review = read(".agents", "skills", "flow-review", "SKILL.md");
const assess = read(".agents", "skills", "flow-assess", "SKILL.md");
const wave = read(".opencode", "agents", "flow-wave.md");
const agents = read("AGENTS.md");
const lock = JSON.parse(read("skills-lock.json")) as {
  skills: Record<string, unknown>;
};

describe("factory skill contracts", () => {
  it("defines Flow-owned debug and review skills outside the vendored lock", () => {
    for (const [name, text] of [
      ["flow-debug", debug],
      ["flow-review", review],
    ]) {
      expect(text.startsWith("---")).toBe(true);
      expect(text).toContain(`name: ${name}`);
      expect(text).toMatch(/^description: .+/m);
      expect(lock.skills[name]).toBeUndefined();
    }
  });

  it("flow-build paraphrases before planning and records the spec understanding", () => {
    const paraphrase = build.search(/## 3\. Paraphrase/i);
    const plan = build.search(/## 5\. Plan/i);
    expect(paraphrase).toBeGreaterThan(-1);
    expect(plan).toBeGreaterThan(paraphrase);
    expect(build).toMatch(/goal/i);
    expect(build).toMatch(/scope/i);
    expect(build).toMatch(/assumptions/i);
    expect(build).toMatch(/exclusions/i);
    expect(build).toContain("## Understanding");
    expect(build).toContain("## Approaches considered");
    expect(build).toMatch(/just do it/i);
    expect(build).toMatch(/unattended wave/i);
  });

  it("fact-checks the owner's claims and asks assumptions via structured question cards (spec 205)", () => {
    const agentsCheck = agents.slice(
      agents.search(/2\. \*\*Fact-check/),
      agents.search(/3\. \*\*Follow the recipe/),
    );
    const agentsAsk = agents.slice(
      agents.search(/6\. \*\*Paraphrase before assuming/),
      agents.search(/7\. \*\*Route defects/),
    );
    const buildQuestions = build.slice(
      build.search(/## 1\. Questions/i),
      build.search(/## 2\. Architecture/i),
    );
    const buildParaphrase = build.slice(
      build.search(/## 3\. Paraphrase/i),
      build.search(/## 4\. Precedence/i),
    );
    for (const text of [agentsCheck, buildQuestions]) {
      expect(text).toMatch(/fact-check/i);
      expect(text).toMatch(/factual\s+claims?/i);
      expect(text).toMatch(/premise/i);
      expect(text).toMatch(/against\s+the\s+actual\s+code/i);
      expect(text).toMatch(/before\s+planning/i);
    }
    expect(agentsCheck).toMatch(
      /tell\s+me\s+where\s+the\s+code\s+differs\s+before\s+acting/i,
    );
    for (const text of [agentsAsk, buildQuestions, buildParaphrase]) {
      expect(text).toMatch(/structured\s+question\s+tool/i);
      expect(text).toMatch(/card\s+options\s+with\s+descriptions/i);
      expect(text).toMatch(/recommended\s+option\s+first/i);
      expect(text).toMatch(/never\s+as\s+prose/i);
      expect(text).toMatch(/changes\s+what\s+gets\s+built/i);
    }
    expect(agentsAsk).toMatch(/unattended\s+`flow-wave`\s+runs\s+never\s+ask/i);
    expect(agentsAsk).toMatch(/stop\s+and\s+report\s+a\s+blocker/i);
    expect(buildParaphrase).toMatch(
      /corrections\s+from\s+the\s+code\s+fact-check/i,
    );
  });

  it("flow-build defines debug, UI mockup and review precedence", () => {
    expect(build).toContain("flow-debug");
    expect(build).toContain("flow-review");
    expect(build).toMatch(/reproduction and\s+root-cause isolation/i);
    expect(build).toMatch(/mockup:new/);
    expect(build).toMatch(/acceptance\.md/i);
    expect(build).toMatch(/src\/shared\//);
    expect(build).toMatch(/harness\//);
    expect(build).toMatch(/\.opencode\/agents\//);
    expect(build).toMatch(/review never replaces the gate/i);
  });

  it("flow-debug requires reproduction, root-cause isolation and regression proof", () => {
    expect(debug).toMatch(/reproduc/i);
    expect(debug).toMatch(/root[- ]cause/i);
    expect(debug).toMatch(/regression/i);
    expect(debug).toMatch(/caller/i);
    expect(debug).toMatch(/docs,\s+comments and typos/i);
    expect(debug).toContain("flow-build");
    expect(debug).toMatch(/verification/i);
  });

  it("flow-review names mandatory triggers, one bounded reviewer, artifact and blocking findings", () => {
    for (const trigger of [
      "src/shared/",
      "harness/",
      ".opencode/agents/",
      "src/editor/webviewShell.ts",
      "src/core/graph/uvRuntime.ts",
      "src/core/graph/diagramCli.ts",
    ]) {
      expect(review).toContain(trigger);
    }
    expect(review).toMatch(/CSP/);
    expect(review).toMatch(/credential/i);
    expect(review).toMatch(/secret/i);
    expect(review).toMatch(/one bounded fresh\s+`?flow-reviewer`?/i);
    expect(review).toMatch(/does not implement/i);
    expect(review).toMatch(/does not spawn more\s+agents/i);
    expect(review).toMatch(/review\.md/);
    expect(review).toMatch(/critical/i);
    expect(review).toMatch(/blocking/i);
    expect(review).toMatch(/cryptographic proof/i);
    expect(review).toContain("check:review-model");
    expect(review).toContain("lint:review");
    for (const field of ["Base", "Head", "Reviewer", "Model", "Verdict"]) {
      expect(review).toContain(`**${field}**`);
    }
    expect(review).toMatch(/failed dispatch is a blocker/i);
    expect(review).toMatch(/existing\s+tests,\s+fixtures\s+and\s+specs/i);
    expect(review).toMatch(/old\s+behaviour/i);
    expect(review).toMatch(/test\s+updates\s+needed/i);
  });

  it("pins the reviewer agents to OpenRouter GLM Flash Latest and keeps flow-wave (spec 279)", () => {
    for (const name of ["flow-reviewer", "flow-spec-reviewer"]) {
      const text = read(".opencode", "agents", `${name}.md`);
      const artifact =
        name === "flow-reviewer" ? "review.md" : "spec-review.md";
      expect(text.startsWith("---")).toBe(true);
      expect(text).toContain("mode: subagent");
      expect(text).toContain("model: openrouter/~z-ai/glm-flash-latest");
      expect(text).toMatch(/action: edit[\s\S]*review\.md/);
      expect(text).toContain(`resource: "specs/*/${artifact}"`);
      expect(text).toContain(
        `resource: ".opencode/worktrees/*/specs/*/${artifact}"`,
      );
      expect(text).toMatch(/action: "\*"[\s\S]*effect: deny/);
      expect(text).toMatch(/do not spawn subagents/i);
    }
    const reviewer = read(".opencode", "agents", "flow-reviewer.md");
    expect(reviewer).toMatch(/existing\s+tests,\s+fixtures\s+and\s+specs/i);
    expect(reviewer).toMatch(/old\s+behaviour/i);
    expect(
      fs.existsSync(path.join(ROOT, ".opencode", "agents", "flow-wave.md")),
    ).toBe(true);
    expect(build).toContain("flow-spec-reviewer");
    expect(build).toContain("spec-review.md");
    expect(build).toContain("check:review-model");
    expect(build).toMatch(/step\s+is\s+required/i);
    expect(build).toMatch(/spec-kit\s+spec/i);
    expect(build).toMatch(/`lint:specs`\s+advisory\s+notice/i);
    expect(build).toMatch(/session\s+Location/i);
    expect(build).toMatch(/\bcd`?\s+alone\s+does\s+not\s+move\s+it/i);
    expect(agents).toContain("lint:review");
  });

  it("records one harness-feedback fragment at finish in build and wave (spec 209)", () => {
    for (const text of [build, wave]) {
      expect(text).toContain("harness/state/feedback/");
      expect(text).toMatch(/friction/i);
      expect(text).toMatch(/proposed fix/i);
    }
    const readme = read("harness", "state", "feedback", "README.md");
    expect(readme).toContain("| Date | Spec | Friction | Proposed fix |");
    // The closure convention links a landed fix back to the row it kills
    // (spec 197, FR-003).
    for (const text of [
      read("harness", "HARNESS.md"),
      read("harness", "docs", "WORKFLOW.md"),
    ]) {
      expect(text).toMatch(/names\s+that friction text/);
    }
  });

  it("writes one session handoff fragment on the branch at finish (spec 209)", () => {
    for (const text of [build, wave]) {
      expect(text).toContain("harness/state/handoffs/");
      expect(text).toMatch(/handoff/i);
    }
    const harness = read("harness", "HARNESS.md");
    const workflow = read("harness", "docs", "WORKFLOW.md");
    for (const text of [harness, workflow]) {
      expect(text).toContain("harness/state/handoffs/");
    }
    // The wave's develop-side tail keeps only spec status; handoffs are branch work.
    expect(wave).toMatch(
      /handoff and feedback fragments are written on the branch/i,
    );
    expect(read("harness", "state", "handoffs", "README.md")).toMatch(
      /One file per session/,
    );
  });

  it("carries the PowerShell UTF-8 rule, one-session-per-phase norm and EXTRA_HANDLER_FILES hint (spec 199)", () => {
    const workflow = read("harness", "docs", "WORKFLOW.md");
    expect(workflow).toMatch(/UTF8Encoding\(\$false\)/);
    expect(workflow).toMatch(/Get-Content`\/`Set-Content/);
    expect(workflow).toMatch(/one session per phase/i);
    const contracts = read("harness", "checks", "lint-message-contracts.js");
    expect(contracts).toContain("add that file to EXTRA_HANDLER_FILES in");
    expect(contracts).toContain("so this check scans it");
  });

  it("defines the spec-phase rules for the unattended agent (spec 200)", () => {
    expect(wave).toMatch(/entry with a `tasks` list is a \*\*spec phase\*\*/i);
    expect(wave).toMatch(/only those task ids/i);
    expect(wave).toMatch(
      /Append your phase's review as a new `## <phase id>` section/i,
    );
    expect(wave).toMatch(/never rewrite or delete earlier sections/i);
    expect(wave).toMatch(/no unchecked task remains/i);
    expect(wave).toMatch(/one bounded `flow-reviewer` agent/i);
    expect(wave).toMatch(/read-only brief/i);
    expect(wave).toMatch(/failed dispatch is a blocker/i);
    expect(wave).toContain("check:review-model");
    expect(wave).toContain("lint:review");
    expect(wave).toMatch(/main checkout/i);
    expect(wave).toMatch(/develop-side/i);
    expect(wave).toMatch(/direct commits on `develop`/i);
  });

  it("chains spec phases without pausing (spec 200)", () => {
    const workflow = read("harness", "docs", "WORKFLOW.md");
    const harness = read("harness", "HARNESS.md");
    const readme = read("harness", "README.md");
    expect(workflow).toMatch(/one session per phase/i);
    expect(workflow).toMatch(/chained without the owner/i);
    expect(workflow).toMatch(/never the work/i);
    expect(workflow).toMatch(
      /instead of ending with "next phase,\s*fresh\s+session"/i,
    );
    expect(workflow).toMatch(/spec phase/i);
    expect(agents).toMatch(/spec phase/i);
    expect(agents).toMatch(/never the work/i);
    expect(agents).toMatch(
      /instead of ending with "next phase,\s*fresh\s+session"/i,
    );
    expect(harness).toMatch(/spec phase/i);
    expect(readme).toMatch(/spec phase/i);
    expect(build).toMatch(/phased spec/i);
    expect(build).toMatch(/unchecked later-phase tasks/i);
    expect(build).toMatch(
      /never end with "next phase, fresh session" while unchecked work remains/i,
    );
    expect(build).toMatch(/npm run wave:next/);
  });

  it("puts Flow development skills in .agents/skills and keeps flow-wave OpenCode-only (spec 210)", () => {
    for (const name of [
      "flow-assess",
      "flow-build",
      "flow-debug",
      "flow-docs",
      "flow-release",
      "flow-review",
      "flow-ui",
    ]) {
      expect(
        fs.existsSync(path.join(ROOT, ".agents", "skills", name, "SKILL.md")),
      ).toBe(true);
      expect(
        fs.existsSync(path.join(ROOT, ".opencode", "skills", name, "SKILL.md")),
      ).toBe(false);
    }
    expect(
      fs.existsSync(path.join(ROOT, ".opencode", "agents", "flow-wave.md")),
    ).toBe(true);
    expect(
      fs.existsSync(path.join(ROOT, ".agents", "skills", "flow-wave")),
    ).toBe(false);
    expect(
      fs.existsSync(
        path.join(ROOT, ".agents", "skills", "flow-markdown", "SKILL.md"),
      ),
    ).toBe(false);
    expect(
      fs.existsSync(
        path.join(ROOT, ".opencode", "skills", "flow-markdown", "SKILL.md"),
      ),
    ).toBe(true);
  });

  it("keeps the release skill's preflight, GitHub Release, docs deploy and retrospective lessons", () => {
    const release = read(".agents", "skills", "flow-release", "SKILL.md");
    expect(release).not.toMatch(/--no-github-release/);
    expect(release).toMatch(/GitHub Release/);
    expect(release).toMatch(/GitHub Pages/);
    expect(release).toMatch(/gh-pages/);
    expect(release).toMatch(/1024x1024/);
    expect(release).toMatch(/display name/i);
    expect(release).toMatch(/Flow Markdown Editor/);
    expect(release).toMatch(/git push --dry-run --no-verify origin develop/);
    expect(release).toMatch(/BASE_IMAGES_URL/);
    expect(release).toMatch(/Release retrospective/);
    expect(release).toMatch(/<YYYY-MM-DD>-release-v<version>\.md/);
    expect(release).toMatch(/moderation/i);
  });

  it("wires the upstream Spec Kit assess stages and DeepSeek prototypes (spec 210)", () => {
    for (const command of [
      "/speckit-assess-intake",
      "/speckit-assess-research",
      "/speckit-assess-define",
      "/speckit-assess-shape",
      "/speckit-assess-decide",
    ]) {
      expect(assess).toContain(command);
    }
    expect(assess).toMatch(/DeepSeek subagents/i);
    expect(assess).toMatch(/at most three/i);
    expect(assess).toMatch(/no nested agents/i);
    expect(assess).toMatch(/tmp\/assess\//);
    expect(assess).toContain(".specify/assessments/<slug>/");
    expect(assess).toMatch(/needs-clarification/i);
    expect(assess).toMatch(/\bkill\b/);
    expect(assess).toMatch(/npm run spec:new/);
    for (const stage of ["intake", "research", "define", "shape", "decide"]) {
      expect(
        fs.existsSync(
          path.join(
            ROOT,
            ".agents",
            "skills",
            `speckit-assess-${stage}`,
            "SKILL.md",
          ),
        ),
      ).toBe(true);
      expect(
        fs.existsSync(
          path.join(
            ROOT,
            ".specify",
            "extensions",
            "assess",
            "commands",
            `speckit.assess.${stage}.md`,
          ),
        ),
      ).toBe(true);
    }
    expect(fs.existsSync(path.join(ROOT, ".specify", "assessments"))).toBe(
      true,
    );
    expect(read(".ignore")).toContain("!.specify/");
    expect(read(".ignore")).toContain("!.specify/**");
    const vscodeignore = read(".vscodeignore");
    for (const excluded of [".agents/**", ".specify/**", ".ignore"]) {
      expect(vscodeignore).toContain(excluded);
    }
    expect(read("AGENTS.md")).toContain("flow-assess");
    expect(read("harness", "docs", "WORKFLOW.md")).toMatch(/assess-first/i);
  });

  it("requires exact-HEAD completion proof in build and wave while waves stay non-interactive", () => {
    expect(build).toMatch(/stamped on the exact committed HEAD/i);
    expect(wave).toMatch(/stamped on the exact committed HEAD/i);
    expect(wave).not.toMatch(/paraphrase|question tool/i);
    expect(agents).toContain("flow-debug");
    expect(agents).toContain("flow-review");
    expect(agents).toMatch(/src\/shared\//);
    expect(agents).toMatch(/harness\//);
  });
});
