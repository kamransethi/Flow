/** @jest-environment jsdom */
import { renderBrokenLinks } from "../../../webview/features/brokenLinksSection";

const runHostCommand = jest.fn();
jest.mock("../../../webview/core/hostCommands", () => ({
  runHostCommand: (...args: unknown[]) => runHostCommand(...args),
}));

describe("renderBrokenLinks for an ignored note", () => {
  let container: HTMLElement;
  beforeEach(() => {
    container = document.createElement("div");
    runHostCommand.mockClear();
  });

  it("shows a quiet note naming the matching pattern, not the empty state", () => {
    const count = renderBrokenLinks(
      container,
      { entries: [], ambiguous: [], ignored: { pattern: "docs/site/" } },
      jest.fn(),
    );

    expect(count).toBe(0);
    expect(container.querySelector(".ui-empty-state-title")?.textContent).toBe(
      "Link Guardian ignores this file",
    );
    expect(container.textContent).toContain("matches docs/site/");
    expect(container.textContent).not.toContain("No broken links");
  });

  it("opens the ignore list setting from the action", () => {
    renderBrokenLinks(
      container,
      { entries: [], ambiguous: [], ignored: { pattern: "docs/site/" } },
      jest.fn(),
    );
    const button = container.querySelector("button");
    expect(button?.textContent).toBe("Edit ignore list");

    button?.click();

    expect(runHostCommand).toHaveBeenCalledWith(
      "workbench.action.openSettings",
      ["flow.linkGuardian.ignore"],
    );
  });

  it("does not show the note for a note that is not ignored", () => {
    renderBrokenLinks(container, { entries: [], ambiguous: [] }, jest.fn());

    expect(container.textContent).not.toContain("Link Guardian ignores");
    expect(container.querySelector(".ui-empty-state-title")?.textContent).toBe(
      "No broken links in this note",
    );
  });
});
