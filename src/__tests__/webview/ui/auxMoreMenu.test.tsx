/** @jest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Editor } from "@tiptap/core";
import { AuxMoreMenu } from "../../../webview/components/AuxToolbar";
import { listEditorCommands } from "../../../webview/core/editorCommands";
import { onExtensionEvent } from "../../../webview/core/extensionEventBus";
import { notifyInspectorChange } from "../../../webview/core/inspectorHost";
import { refreshToolbars } from "../../../webview/toolbar/hooks/useEditorState";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";
import { MessageType } from "../../../shared/messageTypes";
import { PRODUCT } from "../../../shared/productIdentity";
import { applyFlowMode } from "../../../webview/shared/flowTheme";
import "../../../webview/core/builtinCommands";
import "../../../webview/core/appCommands";
import "../../../webview/features/aboutDialog";

jest.mock("../../../webview/toolbar/hooks/useEditorState", () => ({
  ...jest.requireActual("../../../webview/toolbar/hooks/useEditorState"),
  refreshToolbars: jest.fn(),
}));

installDialogPolyfill();

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const fakeEditor = {
  view: { hasFocus: () => true },
  commands: { focus: jest.fn() },
} as unknown as Editor;

describe("⋯ menu", () => {
  let container: HTMLElement;
  let root: Root;
  let postMessage: jest.Mock;

  beforeEach(() => {
    document.body.innerHTML = "";
    applyFlowMode("light");
    postMessage = jest.fn();
    (window as unknown as { vscode: unknown }).vscode = { postMessage };
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root.render(<AuxMoreMenu editor={fakeEditor} />);
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    delete (window as unknown as { vscode?: unknown }).vscode;
  });

  function openMenu(): void {
    const trigger =
      container.querySelector<HTMLButtonElement>(".aux-more-trigger")!;
    act(() => trigger.click());
  }

  function menu(): HTMLElement {
    return container.querySelector<HTMLElement>('[role="menu"]')!;
  }

  /** Item labels with "|" for each separator. */
  function layout(): string[] {
    return Array.from(
      menu().querySelectorAll<HTMLElement>(
        '[role="menuitem"], [role="menuitemradio"], [role="separator"]',
      ),
    ).map((el) =>
      el.getAttribute("role") === "separator"
        ? "|"
        : (el.querySelector(".ui-menu-item-label")?.textContent ??
          el.textContent ??
          ""),
    );
  }

  function item(label: string): HTMLElement {
    const found = Array.from(
      menu().querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ).find((el) => el.textContent?.includes(label));
    if (!found) throw new Error(`no item ${label}`);
    return found;
  }

  it("renders only the ⋯ trigger, labelled More", () => {
    const buttons = container.querySelectorAll("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0].getAttribute("aria-label")).toBe("More");
  });

  it("lists the more-surface commands in order without theme radios", () => {
    openMenu();
    expect(layout()).toEqual([
      expect.stringMatching(/^Focus mode/),
      "|",
      "Show in graph",
      "|",
      "Settings",
      "Open feature tour",
      `About ${PRODUCT.name}`,
    ]);
    expect(menu().textContent).not.toContain("Theme:");
  });

  it("has one entry per more-surface command", () => {
    openMenu();
    const count = menu().querySelectorAll('[role="menuitem"]').length;
    expect(count).toBe(listEditorCommands({ surface: "more" }).length);
  });

  it("no longer lists Open as text or the copy link entries", () => {
    openMenu();
    const text = menu().textContent ?? "";
    expect(text).not.toContain("Open as text");
    expect(text).not.toContain("Copy link");
    expect(text).not.toContain("Start presentation");
  });

  it("Show in graph posts OPEN_GRAPH_VIEW", () => {
    openMenu();
    act(() => item("Show in graph").click());
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.OPEN_GRAPH_VIEW,
    });
  });

  it("Settings opens the extension settings", () => {
    const listener = jest.fn();
    const off = onExtensionEvent("openExtensionSettings", listener);
    openMenu();
    act(() => item("Settings").click());
    off();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("About opens the About dialog", () => {
    openMenu();
    act(() => item("About").click());
    expect(document.querySelector(".ui-dialog")?.textContent).toContain(
      `About ${PRODUCT.name}`,
    );
  });

  it("refreshes the toolbars when the Properties panel opens or closes", () => {
    const refresh = refreshToolbars as jest.Mock;
    refresh.mockClear();
    act(() => notifyInspectorChange());
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    act(() => notifyInspectorChange());
    expect(refresh).toHaveBeenCalledTimes(1);
    root = createRoot(container);
  });
});
