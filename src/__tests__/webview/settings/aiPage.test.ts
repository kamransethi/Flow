import {
  AI_CONNECTION_ITEMS,
  aiPage,
} from "../../../webview/settings/pages/aiPage";

describe("Settings → AI connection choices (spec 129)", () => {
  it("lists Disabled first, then the IDE agent and the endpoint", () => {
    expect(
      AI_CONNECTION_ITEMS.aiConnection.options.map((o) => o.value),
    ).toEqual(["disabled", "ideAgent", "ollama"]);
    expect(AI_CONNECTION_ITEMS.aiConnection.description).toContain(
      "Disabled hides",
    );
  });

  it("offers image analysis only as Off / On through the endpoint", () => {
    expect(
      AI_CONNECTION_ITEMS.llmVisionProvider.options.map((o) => o.value),
    ).toEqual(["Disabled", "Ollama"]);
    expect(AI_CONNECTION_ITEMS.llmVisionProvider.description).toContain(
      "Off hides",
    );
  });

  it("lists every connection row for search, and not the retired keys", () => {
    const keys = (aiPage.extraEntries ?? []).map((e) => e.key);
    expect(keys).toEqual(Object.keys(AI_CONNECTION_ITEMS));
    expect(keys).not.toContain("llmProvider");
    expect(keys).not.toContain("aiModel");
  });
});
