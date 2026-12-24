/** @jest-environment jsdom */

/**
 * Spec 138 (AC13, AC16): `MenuAction` accepts `isEnabled`; an action that is
 * not enabled renders disabled with its reason, stays focusable and never runs.
 */

import {
  actionMenuEntry,
  openContextMenu,
  type ContextMenuHandle,
  type MenuAction,
} from "../../../webview/core/uiDomContextMenu";

/** The new optional fields; typed as an extension so the file compiles before they exist. */
type EnabledAction = MenuAction & {
  isEnabled: () => boolean;
  disabledReason: string;
};

let handle: ContextMenuHandle | null = null;

afterEach(() => {
  handle?.close();
  handle = null;
  document.body.innerHTML = "";
});

function action(
  enabled: boolean,
  run: () => boolean,
  extra: Partial<EnabledAction> = {},
): EnabledAction {
  return {
    id: "row.moveUp",
    label: "Move row up",
    icon: "arrow-up",
    run,
    isEnabled: () => enabled,
    disabledReason: "Already the first row",
    ...extra,
  };
}

function render(a: EnabledAction, onFailed = jest.fn()): HTMLElement {
  handle = openContextMenu({ x: 0, y: 0 }, [actionMenuEntry(a, onFailed)], {
    label: "Test",
  });
  return handle.el.querySelector<HTMLElement>(".ui-menu-item")!;
}

describe("MenuAction.isEnabled", () => {
  it("renders aria-disabled (not the disabled attribute) when isEnabled returns false", () => {
    const item = render(
      action(
        false,
        jest.fn(() => true),
      ),
    );
    expect(item.getAttribute("aria-disabled")).toBe("true");
    expect(item.hasAttribute("disabled")).toBe(false);
  });

  it("shows the reason as secondary text, not only a tooltip", () => {
    const item = render(
      action(
        false,
        jest.fn(() => true),
      ),
    );
    expect(item.textContent).toContain("Already the first row");
    expect(item.querySelector(".ui-menu-text")?.textContent).toBe(
      "Move row up",
    );
  });

  it("does not run on click or Enter and posts no failure notice", () => {
    const run = jest.fn(() => true);
    const onFailed = jest.fn();
    const item = render(action(false, run), onFailed);

    item.click();
    item.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );

    expect(run).not.toHaveBeenCalled();
    expect(onFailed).not.toHaveBeenCalled();
    expect(handle?.isOpen()).toBe(true);
  });

  it("stays reachable by keyboard focus", () => {
    const item = render(
      action(
        false,
        jest.fn(() => true),
      ),
    );
    item.focus();
    expect(document.activeElement).toBe(item);
  });

  it("renders an enabled action normally and runs it", () => {
    const run = jest.fn(() => true);
    const item = render(action(true, run));
    expect(item.getAttribute("aria-disabled")).not.toBe("true");
    item.click();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("re-evaluates isEnabled each time the entry is built", () => {
    let enabled = false;
    const a = action(
      false,
      jest.fn(() => true),
      { isEnabled: () => enabled },
    );
    expect(actionMenuEntry(a).disabled).toBe(true);
    enabled = true;
    expect(actionMenuEntry(a).disabled).toBe(false);
  });
});
