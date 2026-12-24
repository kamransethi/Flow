/** @jest-environment jsdom */

import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Chip } from "../../../webview/components/Badge";
import { Button } from "../../../webview/components/Button";
import { Icon } from "../../../webview/components/Icon";
import { InlineStatus } from "../../../webview/components/InlineStatus";
import { ToneStatus } from "../../../webview/components/ToneStatus";
import {
  createButton,
  createChip,
  createIcon,
} from "../../../webview/core/uiDomButtons";
import {
  createInlineStatus,
  type InlineStatusState,
} from "../../../webview/core/uiDomFields";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLElement;
let root: Root;
function render(ui: ReactElement): Element {
  act(() => root.render(ui));
  return container.firstElementChild!;
}
beforeEach(() => {
  document.body.innerHTML = "";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));

describe("InlineStatus tones", () => {
  it.each([
    ["warning", "codicon-warning"],
    ["info", "codicon-info"],
    ["neutral", "codicon-circle-outline"],
  ] as const)("%s has an icon, a tone class and role=status", (state, icon) => {
    const react = render(<InlineStatus state={state} message="Heads up" />);
    const dom = createInlineStatus(state as InlineStatusState, "Heads up");
    for (const el of [react, dom]) {
      expect(el.className).toBe(`ui-inline-status ui-inline-status-${state}`);
      expect(el.getAttribute("role")).toBe("status");
      expect(el.querySelector(`.${icon}`)).not.toBeNull();
      expect(el.textContent).toBe("Heads up");
    }
  });

  it("ToneStatus maps warning and neutral onto InlineStatus", () => {
    const el = render(
      <ToneStatus tone="warning">Token expires soon</ToneStatus>,
    );
    expect(el.classList.contains("ui-inline-status-warning")).toBe(true);
    act(() => root.render(<ToneStatus tone="neutral">Not set</ToneStatus>));
    expect(container.querySelector(".ui-inline-status-neutral")).not.toBeNull();
  });
});

describe("Chip", () => {
  it("renders tone, selected state and a labelled remove button in both builders", () => {
    const onRemove = jest.fn();
    const react = render(
      <Chip label="Bug" variant="info" selected onRemove={onRemove} />,
    );
    const dom = createChip({
      label: "Bug",
      variant: "info",
      selected: true,
      onRemove,
    });
    for (const el of [react, dom]) {
      expect(el.classList.contains("ui-chip-info")).toBe(true);
      expect(el.classList.contains("ui-chip-selected")).toBe(true);
      expect(el.getAttribute("data-selected")).toBe("true");
      const remove = el.querySelector<HTMLButtonElement>(".ui-chip-remove")!;
      expect(remove.getAttribute("aria-label")).toBe("Remove Bug");
    }
    act(() => dom.querySelector<HTMLButtonElement>(".ui-chip-remove")!.click());
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it("is plain without selected or onRemove", () => {
    const el = createChip({ label: "x" });
    expect(el.classList.contains("ui-chip-selected")).toBe(false);
    expect(el.querySelector(".ui-chip-remove")).toBeNull();
  });
});

describe("button title and pressed", () => {
  it("createButton and Button carry title and aria-pressed", () => {
    const dom = createButton({
      label: "Bold",
      title: "Bold (Ctrl+B)",
      pressed: true,
    });
    expect(dom.title).toBe("Bold (Ctrl+B)");
    expect(dom.getAttribute("aria-pressed")).toBe("true");
    expect(dom.classList.contains("ui-button-pressed")).toBe(true);
    const react = render(
      <Button title="Bold (Ctrl+B)" pressed={false}>
        Bold
      </Button>,
    );
    expect(react.getAttribute("title")).toBe("Bold (Ctrl+B)");
    expect(react.getAttribute("aria-pressed")).toBe("false");
    expect(createButton({ label: "x" }).hasAttribute("aria-pressed")).toBe(
      false,
    );
  });
});

describe("Icon size 12", () => {
  it("is supported by both builders", () => {
    expect(createIcon("add", 12).getAttribute("class")).toContain("ui-icon-12");
    const el = render(<Icon name="add" size={12} />);
    expect(el.getAttribute("class")).toContain("ui-icon-12");
  });
});
