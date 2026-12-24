/**
 * @jest-environment jsdom
 */
import { showMissingFileState } from "../../../webview/extensions/LinkedContentNode";
import { createEmbedCard } from "../../../webview/core/uiDomEmbedCard";

describe("shared-component sweep", () => {
  it("missing-file state is the card's warning row with shared buttons", () => {
    const card = createEmbedCard({ type: "bpmn", label: "BPMN" });
    const locate = jest.fn();
    showMissingFileState(card, "a.bpmn", () => {}, locate);
    expect(card.root.dataset.state).toBe("missing");
    const row = card.root.querySelector(".ui-embed-card-missing");
    expect(row?.querySelector(".codicon-warning")).not.toBeNull();
    expect(card.root.textContent).not.toContain("⚠");
    const buttons = [
      ...card.root.querySelectorAll<HTMLButtonElement>(
        ".ui-embed-card-missing-actions button",
      ),
    ];
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Locate file\u2026",
      "Try again",
    ]);
    expect(buttons.every((b) => b.classList.contains("ui-button"))).toBe(true);
    buttons[0].click();
    expect(locate).toHaveBeenCalled();
  });
});
