import {
  CUSTOM_PRESET,
  selectedPreset,
  type NumberPreset,
} from "../../../../webview/chrome/settings/presetSetting";

const PRESETS: NumberPreset[] = [
  { value: 640, label: "Narrow" },
  { value: 720, label: "Default" },
  { value: 960, label: "Wide" },
  { value: 2560, label: "Full", from: 1920 },
];

describe("selectedPreset (spec 144)", () => {
  it.each([
    [640, "640"],
    [720, "720"],
    [960, "960"],
    [2560, "2560"],
  ])("selects the preset equal to %i", (value, expected) => {
    expect(selectedPreset(value, PRESETS)).toBe(expected);
  });

  it("selects Full for the stored 1920 default and anything above", () => {
    expect(selectedPreset(1920, PRESETS)).toBe("2560");
    expect(selectedPreset(2200, PRESETS)).toBe("2560");
  });

  it.each([600, 777, 1919])("is custom for %i", (value) => {
    expect(selectedPreset(value, PRESETS)).toBe(CUSTOM_PRESET);
  });
});
