/** @jest-environment jsdom */

import { act } from "react";
import type { Editor } from "@tiptap/core";
import { runEditorCommand } from "../../../webview/core/editorCommands";
import { emitExtensionEvent } from "../../../webview/core/extensionEventBus";
import "../../../webview/features/aboutDialog";
import { MessageType } from "../../../shared/messageTypes";
import { URLS } from "../../../shared/urls";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";

installDialogPolyfill();

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const globals = globalThis as unknown as { __FLOW_DEPS__?: unknown };

const dialog = () => document.querySelector(".ui-dialog") as HTMLElement;

describe("Opening About", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    delete document.body.dataset.autoUpdateEnabled;
  });

  afterEach(() => {
    delete globals.__FLOW_DEPS__;
  });

  it("opens through the app.about command", () => {
    act(() => runEditorCommand("app.about", {} as Editor));
    expect(dialog()).not.toBeNull();
    expect(dialog().textContent).toContain("About");
  });

  it("still opens on the auxToolbarShowAbout event", () => {
    act(() => emitExtensionEvent("auxToolbarShowAbout"));
    expect(dialog()).not.toBeNull();
  });

  it("lists the dependency versions injected at build time, without Shiki", () => {
    globals.__FLOW_DEPS__ = {
      "@tiptap/core": "3.31.4",
      mermaid: "12.2.0",
      "highlight.js": "11.12.0",
      lowlight: "3.3.0",
    };
    act(() => runEditorCommand("app.about", {} as Editor));
    const rows = Array.from(
      dialog().querySelectorAll(".about-modal-version"),
    ).map((row) => row.textContent);
    expect(rows).toEqual(
      expect.arrayContaining([
        "TipTap3.31.4",
        "Mermaid12.2.0",
        "highlight.js11.12.0",
        "lowlight3.3.0",
      ]),
    );
    expect(dialog().textContent).not.toContain("Shiki");
  });

  it("asks the host for the update state through postMessage when the flag is on", () => {
    document.body.dataset.autoUpdateEnabled = "true";
    const post = jest.fn();
    window.vscode = { postMessage: post } as unknown as typeof window.vscode;
    act(() => runEditorCommand("app.about", {} as Editor));
    expect(post).toHaveBeenCalledWith({ type: MessageType.CHECK_FOR_UPDATE });
    delete (window as unknown as { vscode?: unknown }).vscode;
  });

  it("omits the Updates section when auto-update is disabled", () => {
    const post = jest.fn();
    window.vscode = { postMessage: post } as unknown as typeof window.vscode;
    act(() => runEditorCommand("app.about", {} as Editor));
    expect(dialog().textContent).not.toContain("Updates");
    expect(dialog().textContent).not.toContain("Check for updates");
    expect(post).not.toHaveBeenCalledWith({
      type: MessageType.CHECK_FOR_UPDATE,
    });
    delete (window as unknown as { vscode?: unknown }).vscode;
  });
});

describe("About dialog", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    document.body.dataset.autoUpdateEnabled = "true";
    act(() => {
      emitExtensionEvent("auxToolbarShowAbout");
    });
  });

  afterEach(() => {
    delete document.body.dataset.autoUpdateEnabled;
  });

  function primaryButtons(): HTMLButtonElement[] {
    return Array.from(
      dialog().querySelectorAll<HTMLButtonElement>(".ui-button-primary"),
    );
  }

  function sendUpdateState(state: Record<string, unknown>): void {
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: MessageType.UPDATE_STATE_CHANGED, state },
        }),
      );
    });
  }

  it("has exactly one primary button", () => {
    expect(dialog()).not.toBeNull();
    expect(primaryButtons()).toHaveLength(1);
    expect(primaryButtons()[0].textContent).toBe("Close");
  });

  it("is an info dialog with no Cancel", () => {
    const labels = Array.from(
      dialog().querySelector(".ui-dialog-footer-end")!.children,
    ).map((b) => b.textContent?.trim());
    expect(labels).toEqual(["Close"]);
  });

  it("shows the AGPL-3.0 license", () => {
    expect(dialog().textContent).toContain("AGPL-3.0");
  });

  it("shows the checking state with an inline status", () => {
    expect(dialog().querySelector(".ui-inline-status")?.textContent).toContain(
      "Checking for updates",
    );
  });

  it("keeps Close as the one primary and offers Open release page in the update row", () => {
    sendUpdateState({
      state: "available",
      version: "9.9.9",
      releaseUrl: "https://example.com/r",
    });
    const primary = primaryButtons();
    expect(primary).toHaveLength(1);
    expect(primary[0].textContent).toBe("Close");
    const open = Array.from(
      dialog().querySelectorAll<HTMLButtonElement>(".ui-button-secondary"),
    ).find((b) => b.textContent === "Open release page")!;
    expect(open).toBeDefined();
    expect(dialog().textContent).toContain("9.9.9");
    const post = jest.fn();
    window.vscode = { postMessage: post } as unknown as typeof window.vscode;
    open.click();
    expect(post).toHaveBeenCalledWith({ type: MessageType.START_UPDATE });
  });

  it("shows a failed update check as an inline error with Retry", () => {
    sendUpdateState({ state: "error", message: "Rate limited" });
    const error = dialog().querySelector(".ui-inline-error")!;
    expect(error.textContent).toContain("Rate limited");
    expect(error.textContent).toContain("Retry");
    expect(primaryButtons()).toHaveLength(1);
  });

  it("Escape closes the dialog", () => {
    dialog().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(dialog()).toBeNull();
  });

  it("a backdrop click does nothing", () => {
    dialog().dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(dialog()).not.toBeNull();
  });

  it("the primary closes the dialog", () => {
    primaryButtons()[0].click();
    return new Promise((r) => setTimeout(r, 0)).then(() => {
      expect(dialog()).toBeNull();
    });
  });
});

describe("About dialog links", () => {
  const expected = {
    Documentation: "https://kamransethi.github.io/Flow/",
    Changelog: "https://github.com/kamransethi/Flow/blob/develop/CHANGELOG.md",
    Features: "https://kamransethi.github.io/Flow/docs/writing/writing",
  };

  it("pins the shared URLs", () => {
    expect(URLS.docs).toBe(expected.Documentation);
    expect(URLS.changelog).toBe(expected.Changelog);
    expect(URLS.features).toBe(expected.Features);
    expect(URLS.aiFeatures).toBe(
      "https://kamransethi.github.io/Flow/docs/ai/ai",
    );
  });

  it("renders them as the Documentation, Changelog and Features links", () => {
    document.body.innerHTML = "";
    delete document.body.dataset.autoUpdateEnabled;
    act(() => emitExtensionEvent("auxToolbarShowAbout"));
    const links = Array.from(
      dialog().querySelectorAll(".about-modal-links a"),
    ) as HTMLAnchorElement[];
    const byText = (label: string) =>
      links
        .find((a) => a.textContent?.includes(label))
        ?.getAttribute("data-url");
    for (const [label, url] of Object.entries(expected)) {
      expect(byText(label)).toBe(url);
    }
  });
});
