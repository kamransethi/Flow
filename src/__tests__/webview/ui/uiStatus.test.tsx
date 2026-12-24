/** @jest-environment jsdom */

import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { InlineStatus } from "../../../webview/components/InlineStatus";
import { InlineProgress } from "../../../webview/components/InlineProgress";
import { InlineError } from "../../../webview/components/InlineError";
import { EmptyState } from "../../../webview/components/EmptyState";
import {
  PanelStatus,
  type PanelStatusState,
} from "../../../webview/components/PanelStatus";
import {
  createEmptyState,
  createInlineError,
  createInlineProgress,
  createInlineStatus,
  createPanelStatus,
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

/** Button ids/hints are generated per instance. */
function normalize(node: Element): string {
  return node.outerHTML
    .replace(/ id="[^"]*"/g, "")
    .replace(/ aria-describedby="[^"]*"/g, "");
}

beforeEach(() => {
  document.body.innerHTML = "";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));

describe("InlineStatus", () => {
  it("idle is an empty live region", () => {
    const el = render(<InlineStatus state="idle" />);
    expect(el.getAttribute("role")).toBe("status");
    expect(el.textContent).toBe("");
  });

  it.each([
    ["saving", "codicon-loading", "Saving\u2026", "status"],
    ["saved", "codicon-check", "Saved", "status"],
    ["error", "codicon-error", "Disk full", "alert"],
  ] as const)("%s", (state, iconClass, text, role) => {
    const el = render(
      <InlineStatus
        state={state}
        message={state === "error" ? "Disk full" : undefined}
      />,
    );
    expect(el.classList.contains(`ui-inline-status-${state}`)).toBe(true);
    expect(el.getAttribute("role")).toBe(role);
    expect(el.querySelector(`.${iconClass}`)).not.toBeNull();
    expect(el.textContent).toBe(text);
  });

  it("uses no glyph characters", () => {
    const el = render(<InlineStatus state="saved" />);
    expect(el.textContent).not.toMatch(/[\u21BB\u2713\u2717\u26A0]/);
  });

  it.each(["idle", "saving", "saved", "error"] as InlineStatusState[])(
    "parity: %s",
    (state) => {
      const react = render(<InlineStatus state={state} message="Oops" />);
      expect(createInlineStatus(state, "Oops").outerHTML).toBe(react.outerHTML);
    },
  );
});

describe("InlineProgress", () => {
  it("determinate exposes value", () => {
    const el = render(<InlineProgress label="Indexing" value={42} />);
    const bar = el.querySelector("[role=progressbar]")!;
    expect(bar.getAttribute("aria-valuenow")).toBe("42");
    expect(bar.getAttribute("aria-label")).toBe("Indexing");
    expect(el.classList.contains("ui-inline-progress-indeterminate")).toBe(
      false,
    );
  });

  it("indeterminate has no valuenow and clamps", () => {
    const el = render(<InlineProgress label="Working" />);
    expect(el.classList.contains("ui-inline-progress-indeterminate")).toBe(
      true,
    );
    expect(
      el.querySelector("[role=progressbar]")!.hasAttribute("aria-valuenow"),
    ).toBe(false);
    const clamped = render(<InlineProgress label="Working" value={250} />);
    expect(
      clamped
        .querySelector("[role=progressbar]")!
        .getAttribute("aria-valuenow"),
    ).toBe("100");
  });

  it("Stop button fires onStop (React and DOM)", () => {
    const onStop = jest.fn();
    const el = render(<InlineProgress label="Working" onStop={onStop} />);
    act(() => el.querySelector("button")!.click());
    const dom = createInlineProgress({ label: "Working", onStop });
    dom.querySelector("button")!.click();
    expect(onStop).toHaveBeenCalledTimes(2);
  });

  it.each([[undefined], [30]])("parity: value %s", (value) => {
    const react = render(
      <InlineProgress label="Work" value={value} onStop={() => {}} />,
    );
    expect(
      normalize(
        createInlineProgress({ label: "Work", value, onStop: () => {} }),
      ),
    ).toBe(normalize(react));
  });
});

describe("InlineError", () => {
  it("shows what, why, what to do with actions", () => {
    const onRetry = jest.fn();
    const onDismiss = jest.fn();
    const el = render(
      <InlineError
        message="Could not connect"
        reason="Server refused"
        hint="Check the URL"
        onRetry={onRetry}
        onDismiss={onDismiss}
      />,
    );
    expect(el.getAttribute("role")).toBe("alert");
    expect(el.querySelector(".ui-inline-error-reason")?.textContent).toBe(
      "Server refused",
    );
    expect(el.querySelector(".ui-inline-error-hint")?.textContent).toBe(
      "Check the URL",
    );
    const [retry, dismiss] = Array.from(el.querySelectorAll("button"));
    act(() => retry.click());
    act(() => dismiss.click());
    expect(onRetry).toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalled();
  });

  it("omits optional parts", () => {
    const el = render(<InlineError message="Failed" />);
    expect(el.querySelector("button")).toBeNull();
    expect(el.querySelector(".ui-inline-error-reason")).toBeNull();
  });

  it("renders explicit actions with loading and disabled states", () => {
    const install = jest.fn();
    const el = createInlineError({
      message: "Tool missing",
      actions: [
        {
          label: "Installing Tool\u2026",
          onClick: install,
          variant: "secondary",
          loading: true,
          disabled: true,
        },
        {
          label: "Open download page",
          onClick: install,
          variant: "ghost",
        },
      ],
    });
    const buttons = Array.from(
      el.querySelectorAll<HTMLButtonElement>("button"),
    );
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Installing Tool\u2026",
      "Open download page",
    ]);
    expect(buttons[0].disabled).toBe(true);
    expect(buttons[0].querySelector(".ui-spinner")).not.toBeNull();
    expect(buttons[1].disabled).toBe(false);
  });

  it("parity", () => {
    const props = {
      message: "Could not connect",
      reason: "Refused",
      hint: "Retry later",
      onRetry: () => {},
      onDismiss: () => {},
    };
    const react = render(<InlineError {...props} />);
    expect(normalize(createInlineError(props))).toBe(normalize(react));
  });

  it("renders inline progress and matches the DOM helper", () => {
    const props = {
      message: "Installing Tool\u2026",
      reason: "Downloading Tool \u2014 50%",
      progress: { label: "Downloading Tool \u2014 50%", value: 50 },
    };
    const react = render(<InlineError {...props} />);
    const bar = react.querySelector("[role=progressbar]")!;
    expect(bar.getAttribute("aria-valuenow")).toBe("50");
    expect(bar.getAttribute("aria-label")).toBe("Downloading Tool \u2014 50%");
    expect(normalize(createInlineError(props))).toBe(normalize(react));
  });

  it("actions parity", () => {
    const props = {
      message: "Tool missing",
      hint: "Install it",
      actions: [
        { label: "Install", onClick: () => {}, variant: "secondary" as const },
        { label: "Check again", onClick: () => {}, variant: "ghost" as const },
      ],
    };
    const react = render(<InlineError {...props} />);
    expect(normalize(createInlineError(props))).toBe(normalize(react));
  });
});

describe("EmptyState", () => {
  it("renders icon, title, description and action", () => {
    const onClick = jest.fn();
    const el = render(
      <EmptyState
        icon="search"
        title="No results"
        description="Try again"
        action={{ label: "Clear", onClick }}
      />,
    );
    expect(el.querySelector(".codicon-search")).not.toBeNull();
    expect(el.querySelector(".ui-empty-state-title")?.textContent).toBe(
      "No results",
    );
    act(() => el.querySelector("button")!.click());
    expect(onClick).toHaveBeenCalled();
  });

  it("parity, with and without optional parts", () => {
    const full = {
      icon: "search",
      title: "T",
      description: "D",
      action: { label: "Go", onClick: () => {} },
    };
    expect(normalize(createEmptyState(full))).toBe(
      normalize(render(<EmptyState {...full} />)),
    );
    expect(createEmptyState({ title: "T" }).outerHTML).toBe(
      render(<EmptyState title="T" />).outerHTML,
    );
  });
});

describe("PanelStatus", () => {
  it.each([
    ["loading", "status", "Loading\u2026", "codicon-loading"],
    ["empty", "status", "Nothing here yet", "codicon-inbox"],
    ["error", "alert", "Something went wrong", "codicon-error"],
    [
      "partial",
      "status",
      "Some content could not be loaded",
      "codicon-warning",
    ],
  ] as const)("%s", (state, role, title, iconClass) => {
    const el = render(<PanelStatus state={state} />);
    expect(el.getAttribute("role")).toBe(role);
    expect(el.classList.contains(`ui-panel-status-${state}`)).toBe(true);
    expect(el.querySelector(".ui-panel-status-title")?.textContent).toBe(title);
    expect(el.querySelector(`.${iconClass}`)).not.toBeNull();
  });

  it.each(["loading", "empty", "error", "partial"] as PanelStatusState[])(
    "parity: %s",
    (state) => {
      const props = {
        state,
        title: "Custom",
        description: "Desc",
        action: { label: "Retry", onClick: () => {} },
      };
      expect(normalize(createPanelStatus(props))).toBe(
        normalize(render(<PanelStatus {...props} />)),
      );
    },
  );
});
