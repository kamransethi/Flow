/** @jest-environment node */
/**
 * Ask agent is removed from every production surface; built-in Ask AI stays.
 */
import * as fs from "fs";
import * as path from "path";
import { MessageType } from "../../shared/messageTypes";
import { EDITOR_COMMAND_META } from "../../shared/editorCommandMeta";

const ROOT = path.resolve(__dirname, "../../..");
const exists = (rel: string) => fs.existsSync(path.join(ROOT, rel));

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, out);
    else out.push(abs);
  }
  return out;
}

describe("Ask agent removal", () => {
  it("removes the handler, flow, prompt and UI files", () => {
    for (const rel of [
      "src/shared/payloads/askAgentPayloads.ts",
      "src/features/llm/askAgentFlow.ts",
      "src/features/llm/askAgentPrompt.ts",
      "src/features/flow/graphAskAgent.ts",
      "src/features/agentMarkdown/askAgentCodeAction.ts",
      "src/editor/handlers/askAgentHandler.ts",
      "src/webview/core/askAgentCommands.ts",
      "src/webview/features/askAgentComposer.ts",
      "src/webview/features/askAgentComposer.css",
      "src/webview/graph-panel/askAgentHook.ts",
    ]) {
      expect({ rel, exists: exists(rel) }).toEqual({ rel, exists: false });
    }
  });

  it("removes Ask agent message types and commands", () => {
    const keys = Object.keys(MessageType).filter((k) =>
      /ask.?agent|homeaskagent/i.test(k),
    );
    expect(keys).toEqual([]);
    const ids = EDITOR_COMMAND_META.filter((m) => /ask.?agent/i.test(m.id)).map(
      (m) => m.id,
    );
    expect(ids).toEqual([]);
  });

  it("keeps built-in Ask AI commands and messages", () => {
    expect(EDITOR_COMMAND_META.some((m) => m.id === "selection.askAi")).toBe(
      true,
    );
    expect(Object.keys(MessageType)).toContain("AI_REFINE");
  });

  it("no production source mentions Ask agent", () => {
    const offenders = walk(path.join(ROOT, "src"))
      .filter((f) => /\.(ts|tsx|css)$/.test(f))
      .filter((f) => !f.includes(`${path.sep}__tests__${path.sep}`))
      .filter((f) => /ask[\s_-]?agent/i.test(fs.readFileSync(f, "utf8")))
      .map((f) => path.relative(ROOT, f));
    expect(offenders).toEqual([]);
  });
});
