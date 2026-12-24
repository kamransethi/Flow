import * as vscode from "vscode";
import {
  AI_TEXT_CONTEXT_KEY,
  AI_VISION_CONTEXT_KEY,
  aiContextActivator,
} from "../../../features/activation/aiContext";
import { setAiProviders } from "../../helpers/aiProviderConfig";

type ConfigListener = (e: {
  affectsConfiguration: (section: string) => boolean;
}) => void;

const changed = (...keys: string[]) => ({
  affectsConfiguration: (s: string) => keys.map((k) => `flow.${k}`).includes(s),
});

function activate(): ConfigListener {
  const on = vscode.workspace.onDidChangeConfiguration as jest.Mock;
  on.mockClear();
  const subscribe = jest.fn();
  aiContextActivator.activate({ extensionContext: {} as never, subscribe });
  expect(subscribe).toHaveBeenCalledTimes(1);
  return on.mock.calls[0][0] as ConfigListener;
}

describe("aiContextActivator", () => {
  let execute: jest.SpyInstance;

  beforeEach(() => {
    execute = jest
      .spyOn(vscode.commands, "executeCommand")
      .mockResolvedValue(undefined as never);
  });
  afterEach(() => jest.restoreAllMocks());

  it("sets both context keys false on activation by default", () => {
    activate();
    expect(execute).toHaveBeenCalledWith(
      "setContext",
      AI_TEXT_CONTEXT_KEY,
      false,
    );
    expect(execute).toHaveBeenCalledWith(
      "setContext",
      AI_VISION_CONTEXT_KEY,
      false,
    );
  });

  it("uses the fixed key names the palette generator writes", () => {
    expect(AI_TEXT_CONTEXT_KEY).toBe("flow.aiTextEnabled");
    expect(AI_VISION_CONTEXT_KEY).toBe("flow.aiVisionEnabled");
  });

  it.each(["aiConnection", "llmProvider", "llmVisionProvider"])(
    "updates both keys when %s changes",
    (key) => {
      const listener = activate();
      execute.mockClear();
      setAiProviders("ollama", "Ollama");
      listener(changed(key));
      expect(execute).toHaveBeenCalledWith(
        "setContext",
        AI_TEXT_CONTEXT_KEY,
        true,
      );
      expect(execute).toHaveBeenCalledWith(
        "setContext",
        AI_VISION_CONTEXT_KEY,
        true,
      );
    },
  );

  it("ignores unrelated settings", () => {
    const listener = activate();
    execute.mockClear();
    listener(changed("fontCode"));
    expect(execute).not.toHaveBeenCalled();
  });
});
