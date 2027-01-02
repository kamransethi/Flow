import { PANEL_SAVE_TAGS, panelSaveTag } from "../../../webview/core/panelSave";

describe("panelSaveTag", () => {
  it("maps every save state to its shared label", () => {
    expect(panelSaveTag("clean")).toBe("Saved");
    expect(panelSaveTag("dirty")).toBe("Unsaved");
    expect(panelSaveTag("saving")).toBe("Saving\u2026");
    expect(panelSaveTag("conflict")).toBe("Conflict");
    expect(panelSaveTag("error")).toBe("Save failed");
    expect(PANEL_SAVE_TAGS.dirty).toBe("Unsaved");
  });
});
