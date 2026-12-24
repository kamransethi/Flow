/**
 * @jest-environment jsdom
 *
 * Presentation mode as a full-screen stage (spec 125 WP-D, UX review
 * P-29..P-31): one entry point shared by the toolbar action and the host
 * "Start presentation" command, standard keys, one slide counter, an Exit
 * button with the right icon, and controls that fade after a pause.
 */
import * as fs from "fs";
import * as path from "path";
import { act } from "react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  CONTROLS_HIDE_DELAY_MS,
  PresentationModeExtension,
  presentationKeyAction,
} from "../../webview/features/presentation";
import {
  featureRegistry,
  type FeatureInitContext,
} from "../../webview/core/featureRegistry";
import { emitExtensionEvent } from "../../webview/core/extensionEventBus";
import {
  dispatchHostMessage,
  type HostMessageContext,
} from "../../webview/core/hostMessageRouter";
import { MessageType } from "../../shared/messageTypes";
import { HtmlCommentBlock } from "../../webview/extensions/htmlComment";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let editor: Editor;
let cleanups: Array<() => void> = [];

const featureCtx: FeatureInitContext = {
  vscode: { postMessage: jest.fn() },
  setState: jest.fn(),
  getEditor: () => editor,
  immediateUpdate: jest.fn(),
  tocPaneOptions: {
    mount: document.createElement("div"),
    onNavigate: jest.fn(),
  },
};

const hostCtx: HostMessageContext = {
  getEditor: () => editor,
  vscode: { postMessage: jest.fn() },
  getCurrentFrontmatter: () => null,
};

function mount(content = "<p>one</p><hr><p>two</p><hr><p>three</p>"): void {
  const surface = document.createElement("div");
  surface.className = "markdown-editor";
  document.body.appendChild(surface);
  editor = new Editor({
    element: surface,
    extensions: [StarterKit, PresentationModeExtension, HtmlCommentBlock],
    content,
  });
  editor.commands.setTextSelection(1);
  cleanups = featureRegistry.initAll(editor, featureCtx);
}

const active = () =>
  document.body.classList.contains("presentation-mode-active");
const counters = () =>
  document.querySelectorAll('[data-testid="presentation-counter"]');
const counterText = () => counters()[0]?.textContent?.trim();
const controlsMount = () =>
  document.querySelector<HTMLElement>(".presentation-controls-mount");

function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    editor.view.dom.dispatchEvent(event);
  });
  return event;
}

function start(): void {
  act(() => {
    emitExtensionEvent("togglePresentationMode");
  });
}

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn();
});

beforeEach(() => {
  mount();
});

afterEach(() => {
  act(() => {
    for (const fn of cleanups) fn();
  });
  editor.destroy();
  document.body.innerHTML = "";
  jest.useRealTimers();
});

describe("presentationKeyAction", () => {
  const key = (k: string, init: KeyboardEventInit = {}) =>
    presentationKeyAction(new KeyboardEvent("keydown", { key: k, ...init }));

  it("maps the standard presenter keys", () => {
    expect(key("ArrowRight")).toBe("next");
    expect(key(" ")).toBe("next");
    expect(key("PageDown")).toBe("next");
    expect(key("ArrowLeft")).toBe("prev");
    expect(key(" ", { shiftKey: true })).toBe("prev");
    expect(key("PageUp")).toBe("prev");
    expect(key("Home")).toBe("first");
    expect(key("End")).toBe("last");
    expect(key("Escape")).toBe("exit");
  });

  it("leaves other keys and editor shortcuts alone", () => {
    expect(key("a")).toBeNull();
    expect(key("ArrowDown")).toBeNull();
    expect(key("s", { metaKey: true })).toBeNull();
  });
});

describe("presentation stage", () => {
  it("starts from the toolbar action and shows exactly one counter", () => {
    start();
    expect(active()).toBe(true);
    expect(counters()).toHaveLength(1);
    expect(counterText()).toBe("1 / 3");
  });

  it("starts from the host START_PRESENTATION message, and a repeat does not stop it", () => {
    act(() => {
      dispatchHostMessage({ type: MessageType.START_PRESENTATION }, hostCtx);
    });
    expect(active()).toBe(true);
    act(() => {
      dispatchHostMessage({ type: MessageType.START_PRESENTATION }, hostCtx);
    });
    expect(active()).toBe(true);
    expect(counters()).toHaveLength(1);
  });

  it("navigates with arrows, Space, Shift+Space, PageUp/PageDown, Home and End", () => {
    start();
    expect(press("ArrowRight").defaultPrevented).toBe(true);
    expect(counterText()).toBe("2 / 3");
    press(" ");
    expect(counterText()).toBe("3 / 3");
    press(" ");
    expect(counterText()).toBe("3 / 3");
    press(" ", { shiftKey: true });
    expect(counterText()).toBe("2 / 3");
    press("PageUp");
    expect(counterText()).toBe("1 / 3");
    press("ArrowLeft");
    expect(counterText()).toBe("1 / 3");
    press("PageDown");
    expect(counterText()).toBe("2 / 3");
    press("End");
    expect(counterText()).toBe("3 / 3");
    press("Home");
    expect(counterText()).toBe("1 / 3");
  });

  it("does not let keys edit the document while presenting", () => {
    start();
    expect(editor.isEditable).toBe(false);
    act(() => {
      emitExtensionEvent("togglePresentationMode");
    });
    expect(editor.isEditable).toBe(true);
  });

  it("exits on Escape and removes the controls", () => {
    start();
    press("Escape");
    expect(active()).toBe(false);
    expect(controlsMount()).toBeNull();
  });

  it("has an Exit button with the screen-normal icon (not Copy) that exits", () => {
    start();
    const exit = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Exit presentation (Esc)"]',
    );
    expect(exit).not.toBeNull();
    expect(exit?.querySelector(".codicon-screen-normal")).not.toBeNull();
    expect(exit?.querySelector(".codicon-copy")).toBeNull();
    act(() => exit?.click());
    expect(active()).toBe(false);
  });

  it("ignores keys typed into the controls (sliders keep their arrows)", () => {
    start();
    const select = controlsMount()?.querySelector("select");
    expect(select).not.toBeNull();
    const event = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      select?.dispatchEvent(event);
    });
    expect(counterText()).toBe("1 / 3");
  });

  it("opens the slide overview with O, selects with arrows and presents with Enter", () => {
    start();
    press("o");
    const overview = document.querySelector(".presentation-overview");
    expect(overview).not.toBeNull();
    expect(
      overview?.querySelectorAll(".presentation-overview-card"),
    ).toHaveLength(3);
    expect(
      overview
        ?.querySelector(".presentation-overview-card.is-selected")
        ?.getAttribute("data-slide-index"),
    ).toBe("0");
    const right = press("ArrowRight");
    expect(right.defaultPrevented).toBe(true);
    expect(
      document
        .querySelector(".presentation-overview-card.is-selected")
        ?.getAttribute("data-slide-index"),
    ).toBe("1");
    press("Enter");
    expect(document.querySelector(".presentation-overview")).toBeNull();
    expect(counterText()).toBe("2 / 3");
  });

  it("closes the overview with Esc without leaving the presentation", () => {
    start();
    press("o");
    expect(document.querySelector(".presentation-overview")).not.toBeNull();
    press("Escape");
    expect(document.querySelector(".presentation-overview")).toBeNull();
    expect(active()).toBe(true);
  });

  it("opens presenter view with P, shows notes, next slide and a pausable timer", () => {
    jest.useFakeTimers();
    mount(
      '<p>one</p><div data-html-comment-block="">&lt;!-- Open with the promise. --&gt;</div><hr><p>two</p><hr><p>three</p>',
    );
    start();
    press("p");
    const presenter = document.querySelector(".presentation-presenter");
    expect(presenter).not.toBeNull();
    expect(presenter?.textContent).toContain("Open with the promise.");
    expect(
      presenter?.querySelector(".presentation-presenter-next")?.textContent,
    ).toContain("two");
    const clock = presenter?.querySelector(".presentation-presenter-clock");
    expect(clock?.textContent).toBe("00:00");
    act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(clock?.textContent).toBe("00:02");
    const pause = presenter?.querySelector<HTMLButtonElement>(
      'button[aria-label="Pause timer"]',
    );
    act(() => pause?.click());
    expect(
      document.querySelector(
        '.presentation-presenter button[aria-label="Resume timer"]',
      ),
    ).not.toBeNull();
    act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(
      document.querySelector(".presentation-presenter-clock")?.textContent,
    ).toBe("00:02");
    press("p");
    expect(document.querySelector(".presentation-presenter")).toBeNull();
    expect(active()).toBe(true);
  });

  it("shows the presenting top bar with progress and Overview / Presenter actions", () => {
    start();
    const top = document.querySelector(".presentation-topbar");
    expect(top).not.toBeNull();
    expect(top?.textContent).toContain("Presenting");
    expect(
      top?.querySelector(".presentation-progress")?.getAttribute("aria-label"),
    ).toBe("Slide 1 of 3");
    const overviewButton = top?.querySelector<HTMLButtonElement>(
      'button[aria-label="Open slide overview (O)"]',
    );
    expect(overviewButton).not.toBeNull();
    act(() => overviewButton?.click());
    expect(document.querySelector(".presentation-overview")).not.toBeNull();
    act(() => {
      document
        .querySelector<HTMLButtonElement>(".presentation-overview-close")
        ?.click();
    });
    expect(document.querySelector(".presentation-overview")).toBeNull();
    const presenterButton = top?.querySelector<HTMLButtonElement>(
      'button[aria-label="Open presenter view (P)"]',
    );
    act(() => presenterButton?.click());
    expect(document.querySelector(".presentation-presenter")).not.toBeNull();
  });

  it("marks the current slide Presenting and keeps speaker notes out of previews", () => {
    mount(
      '<p>one</p><div data-html-comment-block="">&lt;!-- Speaker note --&gt;</div><hr><p>two</p><hr><p>three</p>',
    );
    start();
    press("o");
    const overview = document.querySelector(".presentation-overview");
    expect(overview?.querySelector(".presentation-overview-badge")).toBeNull();
    expect(
      overview
        ?.querySelector(".presentation-overview-card.is-current")
        ?.getAttribute("aria-current"),
    ).toBe("true");
    expect(overview?.textContent).not.toContain("Speaker note");
    expect(
      overview?.querySelector(".presentation-overview-hint")?.textContent,
    ).toContain("Enter");
  });

  it("shows speaker notes without implementation copy or a duplicate Exit hint", () => {
    mount(
      '<p>one</p><div data-html-comment-block="">&lt;!-- Speaker note --&gt;</div><hr><p>two</p>',
    );
    start();
    press("p");
    const presenter = document.querySelector(".presentation-presenter");
    const notes = presenter?.querySelector(
      ".presentation-presenter-notes-card",
    );
    expect(notes?.textContent).toContain("Speaker note");
    expect(notes?.textContent).not.toContain("HTML comment");
    expect(
      presenter?.querySelector(".presentation-presenter-notes-source"),
    ).toBeNull();
    const hints = presenter?.querySelector(".presentation-presenter-hint");
    expect(hints?.textContent).not.toContain("Esc");
    expect(hints?.textContent).not.toContain("Exit");
  });

  it("presenter top bar exposes Swap screens, Overview and Exit", () => {
    start();
    press("p");
    const presenter = document.querySelector(".presentation-presenter");
    expect(
      presenter?.querySelector(".presentation-overlay-top"),
    ).not.toBeNull();
    const swap = presenter?.querySelector<HTMLButtonElement>(
      '.presentation-overlay-action[aria-pressed="false"]',
    );
    expect(swap?.textContent).toContain("Swap screens");
    act(() => swap?.click());
    expect(
      document
        .querySelector(".presentation-presenter")
        ?.classList.contains("is-swapped"),
    ).toBe(true);
    expect(
      presenter?.querySelector('button[aria-label="Overview"]') ??
        document.querySelector('button[aria-label="Overview"]'),
    ).not.toBeNull();
    expect(
      document.querySelector('button[aria-label="Exit presentation (Esc)"]'),
    ).not.toBeNull();
  });

  it("shows the presentation dock with Exit and compact select copy", () => {
    start();
    const dock = document.querySelector(".presentation-dock");
    expect(dock).not.toBeNull();
    expect(dock?.textContent).toContain("Exit");
    expect(dock?.querySelector("select")?.textContent).toContain(
      "Horizontal rule (---)",
    );
  });

  it("fades the controls after a pause and shows them again on mouse move", () => {
    jest.useFakeTimers();
    start();
    expect(controlsMount()?.dataset.visible).toBe("true");
    act(() => {
      jest.advanceTimersByTime(CONTROLS_HIDE_DELAY_MS - 1);
    });
    expect(controlsMount()?.dataset.visible).toBe("true");
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(controlsMount()?.dataset.visible).toBe("false");
    expect(document.body.classList.contains("presentation-idle")).toBe(true);

    act(() => {
      document.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    });
    expect(controlsMount()?.dataset.visible).toBe("true");
    expect(document.body.classList.contains("presentation-idle")).toBe(false);
    act(() => {
      jest.advanceTimersByTime(CONTROLS_HIDE_DELAY_MS);
    });
    expect(controlsMount()?.dataset.visible).toBe("false");
  });

  it("keeps the controls visible while the pointer is over them", () => {
    jest.useFakeTimers();
    start();
    const mountEl = controlsMount();
    act(() => {
      mountEl?.dispatchEvent(new MouseEvent("mouseenter"));
    });
    act(() => {
      jest.advanceTimersByTime(CONTROLS_HIDE_DELAY_MS * 3);
    });
    expect(mountEl?.dataset.visible).toBe("true");
    act(() => {
      mountEl?.dispatchEvent(new MouseEvent("mouseleave"));
      jest.advanceTimersByTime(CONTROLS_HIDE_DELAY_MS);
    });
    expect(mountEl?.dataset.visible).toBe("false");
  });
});

describe("presentation.css full-screen stage", () => {
  const css = fs.readFileSync(
    path.resolve(__dirname, "../../webview/features/presentation.css"),
    "utf8",
  );

  it.each([
    [".formatting-toolbar", "toolbar"],
    [".toc-pane", "Properties panel"],
    [".floating-formatting-bar", "selection bar"],
    [".editor-meta-bar", "meta bar"],
  ])("hides the %s (%s)", (selector) => {
    expect(css).toContain(`body.presentation-mode-active ${selector}`);
  });

  it("hides HTML comment speaker notes during presentation", () => {
    expect(css).toContain("body.presentation-mode-active .html-comment-node");
  });

  it("styles overview and presenter overlays", () => {
    expect(css).toContain(".presentation-overlay {");
    expect(css).toContain(".presentation-overview-grid {");
    expect(css).toContain(".presentation-presenter-body {");
  });
});
