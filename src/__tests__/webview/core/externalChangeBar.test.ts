import { createExternalChangeBar } from "../../../webview/core/externalChangeBar";
import { createUnsavedBar } from "../../../webview/core/uiDomPanels";

describe("createUnsavedBar (DOM twin of UnsavedBar)", () => {
  it("renders the message, a danger discard with icon and the primary last", () => {
    const onPrimary = jest.fn();
    const onDiscard = jest.fn();
    const bar = createUnsavedBar({
      message: "Changed",
      primaryLabel: "Apply",
      discardLabel: "Skip",
      onPrimary,
      onDiscard,
      testId: "bar",
    });
    expect(bar.className).toBe("ui-unsaved-bar");
    expect(bar.getAttribute("role")).toBe("status");
    expect(bar.dataset.testid).toBe("bar");
    expect(bar.querySelector(".ui-unsaved-bar-message")?.textContent).toBe(
      "Changed",
    );
    const buttons = bar.querySelectorAll(".ui-unsaved-bar-actions button");
    expect([...buttons].map((b) => b.textContent)).toEqual(["Skip", "Apply"]);
    expect(buttons[0].className).toContain("ui-button-danger");
    expect(buttons[0].querySelector(".phosphor-icon")).not.toBeNull();
    expect(buttons[1].className).toContain("primary");
    (buttons[0] as HTMLButtonElement).click();
    (buttons[1] as HTMLButtonElement).click();
    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(onPrimary).toHaveBeenCalledTimes(1);
  });

  it("keeps a non-destructive discard ghost when discardDanger is false", () => {
    const bar = createUnsavedBar({
      message: "Changed",
      primaryLabel: "Apply",
      discardLabel: "Close",
      discardDanger: false,
      onPrimary: () => undefined,
      onDiscard: () => undefined,
    });
    const discard = bar.querySelector(
      ".ui-unsaved-bar-actions button",
    ) as HTMLButtonElement;
    expect(discard.className).toContain("ui-button-ghost");
    expect(discard.className).not.toContain("ui-button-danger");
  });
});

describe("createExternalChangeBar", () => {
  let editorEl: HTMLElement;

  beforeEach(() => {
    document.body.innerHTML =
      '<div id="editor"></div><div id="version-footer"></div>';
    editorEl = document.getElementById("editor") as HTMLElement;
  });

  function setup() {
    const onReload = jest.fn();
    const onKeepMine = jest.fn();
    const bar = createExternalChangeBar({
      anchor: () => editorEl,
      onReload,
      onKeepMine,
    });
    return { bar, onReload, onKeepMine };
  }

  const find = () =>
    document.querySelector<HTMLElement>('[data-testid="external-change-bar"]');

  it("is absent until shown", () => {
    setup();
    expect(find()).toBeNull();
  });

  it("shows a non-modal bar right after the editor", () => {
    const { bar } = setup();
    bar.show();
    const el = find();
    expect(el).not.toBeNull();
    expect(editorEl.nextElementSibling).toBe(el);
    expect(el?.textContent).toContain("File changed on disk");
    const labels = [...(el?.querySelectorAll("button") ?? [])].map(
      (b) => b.textContent,
    );
    expect(labels).toEqual(["Keep mine", "Reload"]);
    expect(bar.isVisible()).toBe(true);
  });

  it("shows only one bar when shown twice", () => {
    const { bar } = setup();
    bar.show();
    bar.show();
    expect(
      document.querySelectorAll('[data-testid="external-change-bar"]'),
    ).toHaveLength(1);
  });

  it("Reload calls onReload", () => {
    const { bar, onReload, onKeepMine } = setup();
    bar.show();
    find()
      ?.querySelector<HTMLButtonElement>(
        '[data-testid="external-change-reload"]',
      )
      ?.click();
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(onKeepMine).not.toHaveBeenCalled();
  });

  it("Keep mine calls onKeepMine", () => {
    const { bar, onReload, onKeepMine } = setup();
    bar.show();
    const keep = [...(find()?.querySelectorAll("button") ?? [])].find(
      (b) => b.textContent === "Keep mine",
    );
    keep?.click();
    expect(onKeepMine).toHaveBeenCalledTimes(1);
    expect(onReload).not.toHaveBeenCalled();
  });

  it("hide removes the bar", () => {
    const { bar } = setup();
    bar.show();
    bar.hide();
    expect(find()).toBeNull();
    expect(bar.isVisible()).toBe(false);
    bar.hide();
  });
});
