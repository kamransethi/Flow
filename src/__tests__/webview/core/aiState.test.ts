import {
  getAiState,
  isRequirementMet,
  onAiStateChange,
  setAiState,
} from "../../../webview/core/aiState";

describe("aiState", () => {
  afterEach(() => setAiState({ text: false, vision: false }));

  it("starts with AI off", () => {
    expect(getAiState()).toEqual({ text: false, vision: false });
  });

  it("notifies subscribers on change only", () => {
    const seen: boolean[] = [];
    const off = onAiStateChange((s) => seen.push(s.text));
    setAiState({ text: true, vision: false });
    setAiState({ text: true, vision: false });
    setAiState({ text: false, vision: false });
    off();
    setAiState({ text: true, vision: false });
    expect(seen).toEqual([true, false]);
  });
});

describe("isRequirementMet", () => {
  afterEach(() => setAiState({ text: false, vision: false }));

  it("meets no requirement always and each AI requirement per provider", () => {
    expect(isRequirementMet(undefined)).toBe(true);
    expect(isRequirementMet("aiText")).toBe(false);
    expect(isRequirementMet("aiVision")).toBe(false);
    setAiState({ text: true, vision: false });
    expect(isRequirementMet("aiText")).toBe(true);
    expect(isRequirementMet("aiVision")).toBe(false);
    setAiState({ text: false, vision: true });
    expect(isRequirementMet("aiText")).toBe(false);
    expect(isRequirementMet("aiVision")).toBe(true);
  });
});
