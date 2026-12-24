/**
 * Captures the tools registered through vscode.lm.registerTool so a test can
 * call prepareInvocation / invoke on them (spec 140).
 */
import * as vscode from "vscode";
import { registerLanguageModelTools } from "../../features/llm/languageModelTools";

export interface CapturedLmTool {
  prepareInvocation?: (
    options: { input: Record<string, unknown> },
    token: unknown,
  ) => unknown;
  invoke: (
    options: { input: Record<string, unknown> },
    token: unknown,
  ) => Promise<{ content: Array<{ value?: string }> }>;
}

export function captureLmTools(): Map<string, CapturedLmTool> {
  const tools = new Map<string, CapturedLmTool>();
  (vscode.lm as unknown as Record<string, unknown>).registerTool = jest.fn(
    (name: string, tool: CapturedLmTool) => {
      tools.set(name, tool);
      return { dispose: () => tools.delete(name) };
    },
  );
  registerLanguageModelTools({
    subscriptions: [],
  } as unknown as vscode.ExtensionContext);
  return tools;
}

const TOKEN = {
  isCancellationRequested: false,
  onCancellationRequested: jest.fn(),
};

export async function invokeLm(
  tools: Map<string, CapturedLmTool>,
  name: string,
  input: Record<string, unknown>,
): Promise<{ text: string; json: unknown }> {
  const tool = tools.get(name);
  if (!tool) throw new Error(`LM tool ${name} is not registered`);
  const result = await tool.invoke({ input }, TOKEN);
  const text = result.content.map((p) => p.value ?? "").join("");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { text, json };
}

export async function prepareLm(
  tools: Map<string, CapturedLmTool>,
  name: string,
  input: Record<string, unknown>,
): Promise<{
  invocationMessage?: string;
  confirmationMessages?: { title?: string; message?: unknown };
}> {
  const tool = tools.get(name);
  if (!tool?.prepareInvocation)
    throw new Error(`${name} has no prepareInvocation`);
  return (await tool.prepareInvocation({ input }, TOKEN)) as never;
}
