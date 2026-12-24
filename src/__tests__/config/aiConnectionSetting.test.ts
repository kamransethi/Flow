import {
  planAiConnectionMigration,
  planIdeAgentModelMigration,
  resolveAiConnection,
  resolveIdeAgentModel,
} from "../../config/aiConnectionSetting";
import {
  asAiConnection,
  legacyProviderToConnection,
} from "../../shared/aiConnection";

describe("aiConnection values", () => {
  it("accepts only the three connection ids", () => {
    expect(asAiConnection("ideAgent")).toBe("ideAgent");
    expect(asAiConnection("GitHub Copilot")).toBeUndefined();
    expect(asAiConnection(undefined)).toBeUndefined();
  });

  it("maps each legacy llmProvider value", () => {
    expect(legacyProviderToConnection("GitHub Copilot")).toBe("ideAgent");
    expect(legacyProviderToConnection("Ollama")).toBe("ollama");
    expect(legacyProviderToConnection("Disabled")).toBe("disabled");
    expect(legacyProviderToConnection("Bogus")).toBeUndefined();
  });
});

describe("resolveAiConnection", () => {
  it("defaults to disabled", () => {
    expect(resolveAiConnection(undefined, undefined)).toBe("disabled");
    expect(resolveAiConnection({}, {})).toBe("disabled");
  });

  it("prefers an explicit aiConnection over the legacy value", () => {
    expect(
      resolveAiConnection(
        { globalValue: "ollama" },
        { globalValue: "GitHub Copilot" },
      ),
    ).toBe("ollama");
  });

  it("falls back to the legacy llmProvider value", () => {
    expect(resolveAiConnection({}, { globalValue: "GitHub Copilot" })).toBe(
      "ideAgent",
    );
  });

  it("uses the most specific scope", () => {
    expect(
      resolveAiConnection(
        { globalValue: "ideAgent", workspaceValue: "ollama" },
        undefined,
      ),
    ).toBe("ollama");
  });
});

describe("planAiConnectionMigration", () => {
  it("copies legacy values at the scope they were set", () => {
    expect(
      planAiConnectionMigration(
        {},
        { globalValue: "GitHub Copilot", workspaceValue: "Ollama" },
      ),
    ).toEqual([
      { target: "global", value: "ideAgent" },
      { target: "workspace", value: "ollama" },
    ]);
  });

  it("does nothing once aiConnection is set anywhere", () => {
    expect(
      planAiConnectionMigration(
        { workspaceValue: "disabled" },
        { globalValue: "Ollama" },
      ),
    ).toEqual([]);
  });

  it("skips unknown legacy values", () => {
    expect(planAiConnectionMigration({}, { globalValue: "Bogus" })).toEqual([]);
  });
});

describe("ideAgentModel", () => {
  it("resolves the explicit value, else the legacy aiModel, else empty", () => {
    expect(
      resolveIdeAgentModel(
        { globalValue: "gpt-5" },
        { globalValue: "gpt-4.1" },
      ),
    ).toBe("gpt-5");
    expect(resolveIdeAgentModel({}, { globalValue: "gpt-4o" })).toBe("gpt-4o");
    expect(resolveIdeAgentModel(undefined, undefined)).toBe("");
  });

  it("copies an explicit aiModel, never over an explicit ideAgentModel", () => {
    expect(planIdeAgentModelMigration({}, { globalValue: "gpt-4.1" })).toEqual([
      { target: "global", value: "gpt-4.1" },
    ]);
    expect(
      planIdeAgentModelMigration(
        { globalValue: "" },
        { globalValue: "gpt-4o" },
      ),
    ).toEqual([]);
  });
});
