import { applyProfessionalStyle } from "../../../webview/excalidraw-panel/professionalStyle";

const NUNITO = 6;
type S = Record<string, unknown>;

describe("applyProfessionalStyle", () => {
  it("removes sloppiness from every element", () => {
    const input: S[] = [
      { type: "rectangle", id: "a", x: 0, y: 0 },
      { type: "arrow", id: "b", x: 0, y: 0, roughness: 2 },
    ];
    const out = applyProfessionalStyle(input, NUNITO);
    expect(out.map((e) => e.roughness)).toEqual([0, 0]);
  });

  it("sets the font on text elements and on shape labels", () => {
    const input: S[] = [
      { type: "text", id: "t", x: 0, y: 0, text: "Hi" },
      { type: "rectangle", id: "r", label: { text: "Box" } },
    ];
    const out = applyProfessionalStyle(input, NUNITO);
    expect(out[0].fontFamily).toBe(NUNITO);
    expect((out[1].label as Record<string, unknown>).fontFamily).toBe(NUNITO);
    expect(out[1].fontFamily).toBeUndefined();
  });

  it("keeps all other properties and does not mutate its input", () => {
    const input: S[] = [
      { type: "rectangle", id: "r", x: 5, label: { text: "A" } },
    ];
    const out = applyProfessionalStyle(input, NUNITO);
    expect(out[0]).toMatchObject({ type: "rectangle", id: "r", x: 5 });
    expect(input[0]).toEqual({
      type: "rectangle",
      id: "r",
      x: 5,
      label: { text: "A" },
    });
  });
});
