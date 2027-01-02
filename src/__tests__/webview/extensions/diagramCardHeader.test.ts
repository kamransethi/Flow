/** @jest-environment jsdom */
import { createDiagramCardHeader } from "../../../webview/extensions/diagramCardHeader";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("diagram card header cues (spec 276 FR-006)", () => {
  it("shows the registry label and Inline chip with the fence tooltip", () => {
    const onMove = jest.fn();
    const header = createDiagramCardHeader({
      formatId: "mermaid",
      mode: "inline",
      fence: "mermaid",
    });
    expect(header.label).toBe("Mermaid");
    expect(
      header.header.querySelector(".linked-content-format-label")?.textContent,
    ).toBe("Mermaid");
    const chip = header.header.querySelector<HTMLElement>(
      ".linked-content-mode-chip",
    );
    expect(chip?.textContent).toBe("Inline");
    expect(chip?.title).toContain("mermaid");
    expect(header.header.getAttribute("aria-label")).toBe("Mermaid · Inline");
    expect(onMove).not.toHaveBeenCalled();
  });

  it("shows the filename chip for an external file", () => {
    const header = createDiagramCardHeader({
      formatId: "mermaid",
      mode: "external",
      filePath: "./media/order_pipeline.mmd",
    });
    const chip = header.header.querySelector<HTMLElement>(
      ".linked-content-file-chip",
    );
    expect(chip?.textContent).toBe("order_pipeline.mmd");
    expect(chip?.hidden).toBe(false);
    expect(header.header.getAttribute("aria-label")).toBe(
      "Mermaid / order_pipeline.mmd",
    );
    expect(
      header.header.querySelector<HTMLElement>(".linked-content-mode-chip")
        ?.hidden,
    ).toBe(true);
  });

  it("marks a legacy inline canvas and offers Move to file", () => {
    const onMove = jest.fn();
    const header = createDiagramCardHeader({
      formatId: "drawing",
      mode: "inline",
      legacy: true,
      onMoveToFile: onMove,
    });
    expect(header.label).toBe("Excalidraw");
    const chip = header.header.querySelector<HTMLElement>(
      ".linked-content-mode-chip",
    );
    expect(chip?.textContent).toBe("Inline (legacy)");
    expect(header.header.getAttribute("aria-label")).toBe(
      "Excalidraw · Inline (legacy)",
    );
    const button = header.header.querySelector<HTMLButtonElement>(
      '[data-action="move-to-file"]',
    );
    expect(button).not.toBeNull();
    expect(button?.hidden).toBe(false);
    button?.click();
    expect(onMove).toHaveBeenCalledTimes(1);
  });
});
