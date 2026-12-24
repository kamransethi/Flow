import {
  AI_DISABLED_MESSAGE,
  aiAvailability,
} from "../../shared/aiAvailability";

describe("aiAvailability", () => {
  it.each([
    ["disabled", "Disabled", false, false],
    ["ideAgent", "Disabled", true, false],
    ["ollama", "Disabled", true, false],
    ["disabled", "Ollama", false, false],
    ["ideAgent", "Ollama", true, false],
    ["ollama", "Ollama", true, true],
  ])(
    "connection %s / vision %s → text %s, vision %s",
    (aiConnection, llmVisionProvider, text, vision) => {
      expect(aiAvailability({ aiConnection, llmVisionProvider })).toEqual({
        text,
        vision,
      });
    },
  );

  it("treats missing or unknown values as disabled", () => {
    expect(aiAvailability({})).toEqual({ text: false, vision: false });
    expect(aiAvailability({ aiConnection: "GitHub Copilot" })).toEqual({
      text: false,
      vision: false,
    });
  });

  it("names the setting in the disabled message", () => {
    expect(AI_DISABLED_MESSAGE).toBe(
      "AI is disabled. Choose an AI connection in Settings → AI.",
    );
  });
});
