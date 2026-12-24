/** @jest-environment node */
/**
 * Spec 140 AC11: the dead home-grown agent loop and the commit-message
 * generator are removed (code, messages, settings, docs), not just unused.
 */
import * as fs from "fs";
import * as path from "path";
import { MessageType } from "../../shared/messageTypes";

const ROOT = path.resolve(__dirname, "../../..");
const exists = (rel: string) => fs.existsSync(path.join(ROOT, rel));
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, out);
    else out.push(abs);
  }
  return out;
}

describe("retired agent loop (spec 140 AC11)", () => {
  it("src/features/agents/ is gone", () => {
    expect(exists("src/features/agents")).toBe(false);
  });

  it("the agent handler and its tests are gone", () => {
    expect(exists("src/editor/handlers/agentHandler.ts")).toBe(false);
    expect(exists("src/__tests__/editor/handlers/agentHandler.test.ts")).toBe(
      false,
    );
  });

  it("no MessageType entry starts with AGENT_", () => {
    const keys = Object.keys(MessageType).filter((k) => k.startsWith("AGENT_"));
    expect(keys).toEqual([]);
  });

  it("no source file imports features/agents or agentHandler", () => {
    const offenders = walk(path.join(ROOT, "src"))
      .filter((f) => /\.(ts|tsx)$/.test(f))
      .filter((f) => !f.endsWith("hostAgentRetirement.test.ts"))
      .filter((f) =>
        /from ["'][^"']*(features\/agents\/|\/agentHandler["'])/.test(
          fs.readFileSync(f, "utf8"),
        ),
      )
      .map((f) => path.relative(ROOT, f));
    expect(offenders).toEqual([]);
  });

  it("the agent docs no longer describe the legacy loop", () => {
    for (const doc of [
      "harness/docs/ARCHITECTURE.md",
      "harness/docs/ABSTRACTIONS.md",
    ]) {
      const text = read(doc);
      expect(text).not.toMatch(/features\/agents\//);
      expect(text).not.toMatch(/registerAgentTool/);
    }
  });
});

describe("retired commit-message generator (spec 140 AC11)", () => {
  it("the handler and its test are gone", () => {
    expect(exists("src/features/ai/commitMessageHandler.ts")).toBe(false);
    expect(
      exists("src/__tests__/features/ai/commitMessageHandler.test.ts"),
    ).toBe(false);
  });

  it("its message types are gone, TRIGGER_GIT_SYNC stays", () => {
    const keys = Object.keys(MessageType);
    expect(keys.filter((k) => /GENERATE_COMMIT/.test(k))).toEqual([]);
    expect(keys).toContain("TRIGGER_GIT_SYNC");
  });

  it("no source references the generator", () => {
    const offenders = walk(path.join(ROOT, "src"))
      .filter((f) => /\.(ts|tsx)$/.test(f))
      .filter((f) => !f.endsWith("hostAgentRetirement.test.ts"))
      .filter((f) =>
        /commitMessageHandler|handleGenerateCommitMessage|GENERATE_COMMIT_MESSAGE/.test(
          fs.readFileSync(f, "utf8"),
        ),
      )
      .map((f) => path.relative(ROOT, f));
    expect(offenders).toEqual([]);
  });

  it("ARCHITECTURE.md no longer lists commitMessageHandler", () => {
    expect(read("harness/docs/ARCHITECTURE.md")).not.toMatch(
      /commitMessageHandler/,
    );
  });
});

describe("new surface exists (guards against deleting the wrong thing)", () => {
  it("ADR 0016 exists and is listed in the ADR index", () => {
    const adr = fs
      .readdirSync(path.join(ROOT, "docs/adr"))
      .find((f) => f.startsWith("0016-"));
    expect(adr).toBeDefined();
    expect(read("docs/adr/README.md")).toContain("0016");
  });

  it("RECIPES.md drops the Ask agent entry recipe and keeps flow_* tools", () => {
    const recipes = read("harness/docs/RECIPES.md");
    expect(recipes).not.toMatch(/Add an Ask agent entry/);
    expect(recipes).toMatch(/Add a flow_\* tool/);
  });
});
