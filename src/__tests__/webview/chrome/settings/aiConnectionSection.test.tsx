/** @jest-environment jsdom */

/**
 * Settings → AI connection (spec 129): rows follow the connection and the
 * host, lists load only for the chosen connection, and the endpoint test uses
 * the connection-row state model.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SettingsPageRenderer } from "../../../../webview/chrome/settings/SettingsPageRenderer";
import { aiPage } from "../../../../webview/settings/settingsPageDefs";
import { AI_DISABLED_NOTE } from "../../../../webview/chrome/settings/pages/AiConnectionSection";
import { MessageType } from "../../../../shared/messageTypes";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
const onAction = jest.fn();
const onUpdateSetting = jest.fn();

function render(settings: Record<string, unknown>) {
  act(() =>
    root.render(
      <SettingsPageRenderer
        page={aiPage}
        settings={settings}
        onUpdateSetting={onUpdateSetting}
        onBrowsePath={jest.fn()}
        onAction={onAction}
        onRunDoctorChecks={jest.fn()}
      />,
    ),
  );
}

const q = (testId: string) =>
  container.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const actionTypes = () => onAction.mock.calls.map((c) => c[0]);

beforeEach(() => {
  onAction.mockClear();
  onUpdateSetting.mockClear();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("AI connection: Disabled", () => {
  it("offers the three connections and explains why nothing else shows", () => {
    render({ aiConnection: "disabled", _aiHost: { agent: "vscodeChat" } });
    const select = q("select-aiConnection") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual([
      "disabled",
      "ideAgent",
      "ollama",
    ]);
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      "Disabled",
      "Local IDE agent",
      "Ollama-compatible endpoint",
    ]);
    expect(q("ai-connection-disabled-note")?.textContent).toBe(
      AI_DISABLED_NOTE,
    );
    expect(q("setting-ideAgentModel")).toBeNull();
    expect(q("setting-ollamaEndpoint")).toBeNull();
    expect(q("setting-llmVisionProvider")).toBeNull();
  });

  it("makes no model lookup or endpoint check", () => {
    render({ aiConnection: "disabled", _aiHost: { agent: "vscodeChat" } });
    expect(onAction).not.toHaveBeenCalled();
  });
});

describe("AI connection: Local IDE agent in VS Code", () => {
  const settings = {
    aiConnection: "ideAgent",
    ideAgentModel: "",
    _aiHost: { agent: "vscodeChat", label: "VS Code Chat" },
    _ideAgentModels: ["gpt", "other"],
    _ideAgentModelsLabels: {
      gpt: "GPT-4.1 (copilot)",
      other: "Other model (copilot)",
    },
  };

  it("lists the host's models with vendor labels after Host default", () => {
    render(settings);
    const select = q("select-ideAgentModel") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      "Host default",
      "GPT-4.1 (copilot)",
      "Other model (copilot)",
    ]);
    expect(select.value).toBe("");
  });

  it("loads the IDE agent model list, and nothing for Ollama", () => {
    render(settings);
    expect(onAction).toHaveBeenCalledWith(MessageType.SETTINGS_FETCH_MODELS, {
      providerId: "ideAgent",
      modelsKey: "_ideAgentModels",
    });
    expect(actionTypes()).not.toContain(MessageType.SETTINGS_CHECK_OLLAMA);
  });

  it("waits for the host before loading models", () => {
    render({ aiConnection: "ideAgent" });
    expect(onAction).not.toHaveBeenCalled();
  });
});

describe("AI connection: Ollama-compatible endpoint", () => {
  const base = {
    aiConnection: "ollama",
    ollamaEndpoint: "http://localhost:11434",
    ollamaModel: "llama3.2:latest",
    llmVisionProvider: "Disabled",
    _ollamaModels: ["llama3.2:latest", "llava:latest"],
  };

  it("checks the endpoint and loads its models", () => {
    render(base);
    expect(onAction).toHaveBeenCalledWith(MessageType.SETTINGS_CHECK_OLLAMA);
    expect(onAction).toHaveBeenCalledWith(MessageType.SETTINGS_FETCH_MODELS, {
      providerId: "ollama",
      modelsKey: "_ollamaModels",
    });
  });

  it("shows endpoint, model and image analysis; the vision model only when on", () => {
    render(base);
    expect(q("setting-ollamaEndpoint")).not.toBeNull();
    expect(q("select-ollamaModel")).not.toBeNull();
    expect(q("setting-llmVisionProvider")).not.toBeNull();
    expect(q("setting-ollamaImageModel")).toBeNull();
    render({ ...base, llmVisionProvider: "Ollama" });
    expect(q("setting-ollamaImageModel")).not.toBeNull();
  });

  it.each([
    [{ checking: true }, "Checking localhost:11434", "Testing…"],
    [
      { available: true, endpoint: "http://localhost:11434" },
      "Connected",
      "Test again",
    ],
    [
      {
        available: false,
        endpoint: "http://localhost:11434",
        error: "Not reachable at http://localhost:11434.",
      },
      "Not reachable at http://localhost:11434.",
      "Test connection",
    ],
    [
      { available: true, endpoint: "http://gpu-box:11434" },
      "URL changed. Test again.",
      "Test connection",
    ],
    [undefined, "Saved, not verified", "Test connection"],
  ])("endpoint check %j → %s", (status, text, label) => {
    render({ ...base, _ollamaStatus: status });
    expect(q("reachability-ollamaEndpoint")?.textContent).toContain(text);
    expect(q("test-ollamaEndpoint")?.textContent).toBe(label);
  });

  it("Test connection re-checks and reloads models", () => {
    render(base);
    onAction.mockClear();
    act(() => q("test-ollamaEndpoint")?.click());
    expect(actionTypes()).toEqual([
      MessageType.SETTINGS_CHECK_OLLAMA,
      MessageType.SETTINGS_FETCH_MODELS,
    ]);
  });
});
