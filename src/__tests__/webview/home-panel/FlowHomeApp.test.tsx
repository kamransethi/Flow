/** @jest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MessageType } from "../../../shared/messageTypes";
import type { HomeSnapshot } from "../../../shared/payloads/homePayloads";
import { FlowHomeApp } from "../../../webview/home-panel/FlowHomeApp";
import { makeLeft, makeNote, makeSnapshot } from "./homeFixtures";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type Posted = { type: string; [key: string]: unknown };
let posted: Posted[] = [];
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  posted = [];
  (window as unknown as { vscode: unknown }).vscode = {
    postMessage: (m: Posted) => posted.push(m),
  };
  container = document.createElement("div");
  document.body.appendChild(container);
  act(() => {
    root = createRoot(container);
    root.render(<FlowHomeApp />);
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function host(type: string, payload: object): void {
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", { data: { type, ...payload } }),
    );
  });
}

function snapshot(overrides: Partial<HomeSnapshot> = {}): void {
  host(MessageType.HOME_SNAPSHOT, { snapshot: makeSnapshot(overrides) });
}

const click = (el: Element | null | undefined): void => {
  act(() => {
    (el as HTMLElement | null)?.click();
  });
};

const button = (name: string): HTMLButtonElement | undefined =>
  Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
    (b) =>
      b.getAttribute("aria-label") === name || b.textContent?.trim() === name,
  );

describe("FlowHomeApp one-column panel", () => {
  it("renders the header with Flow, New note and overflow actions, with no search or gear", () => {
    snapshot();
    expect(container.querySelector(".home-brand")?.textContent).toBe("Flow");
    expect(container.querySelector(".home-search")).toBeNull();
    expect(button("Flow settings")).toBeUndefined();
    click(button("New note"));
    expect(posted.pop()).toMatchObject({
      type: MessageType.HOME_RUN_ACTION,
      actionId: "newNote",
    });
    click(button("More actions"));
    const labels = Array.from(
      container.querySelectorAll('[role="menuitem"]'),
    ).map((e) => e.textContent);
    expect(labels).toEqual([
      "Skills library",
      "Get started",
      "Settings",
      "Show log",
    ]);
    click(
      container.querySelector('[role="menuitem"][data-id]') ??
        container.querySelector('[role="menuitem"]'),
    );
    expect(posted.pop()).toMatchObject({
      type: MessageType.HOME_RUN_ACTION,
      actionId: "skillsLibrary",
    });
  });

  it("orders sections in one scrolling column and has no tabs", () => {
    snapshot();
    expect(container.querySelector("[role=tablist]")).toBeNull();
    const text = container.textContent ?? "";
    const at = (s: string) => text.indexOf(s);
    expect(at("Main workspace")).toBeGreaterThanOrEqual(0);
    expect(at("Main workspace")).toBeLessThan(at("Needs attention"));
    expect(at("Needs attention")).toBeLessThan(at("Continue"));
    expect(at("Continue")).toBeLessThan(at("This note"));
    expect(at("This note")).toBeLessThan(at("Create"));
    expect(at("Create")).toBeLessThan(at("Workspace health"));
    const details = container.querySelector("details.home-health");
    expect(details?.hasAttribute("open")).toBe(false);
  });

  it("puts the self-deleting Get started checklist above Continue", () => {
    snapshot();
    const text = container.textContent ?? "";
    expect(text.indexOf("Get started")).toBeLessThan(text.indexOf("Continue"));
    expect(text).toContain("Open walkthrough");
    snapshot({ left: makeLeft({ getStarted: undefined }) });
    expect(container.textContent).not.toContain("Get started");
  });

  it("shows at most 3 attention items, then View all; hides the section at 0", () => {
    const items = Array.from({ length: 4 }, (_, i) => ({
      id: `p${i}`,
      problem: `Problem ${i}`,
      actionLabel: "Open note",
      actionId: `open:${i}`,
    }));
    snapshot({
      left: makeLeft({ attention: items, attentionTotal: items.length }),
    });
    expect(container.textContent).toContain("Problem 0");
    expect(container.textContent).not.toContain("Problem 3");
    click(button("View all 4"));
    expect(container.textContent).toContain("Problem 3");
    snapshot({ left: makeLeft({ attention: [], attentionTotal: 0 }) });
    expect(container.textContent).not.toContain("Needs attention");
  });

  it("shows Continue max 5 recent notes", () => {
    snapshot();
    const heading = Array.from(container.querySelectorAll("h3")).find(
      (h) => h.textContent === "Continue",
    );
    const section = heading?.closest("section");
    expect(section?.querySelectorAll("li")).toHaveLength(5);
  });

  it("shows This note only for an open note, with 5 each, more, and graph actions", () => {
    snapshot();
    const noteSection = container.querySelector("#section-note");
    expect(noteSection?.textContent).toContain("BRD Template");
    expect(noteSection?.querySelectorAll("li")).toHaveLength(10);
    expect(noteSection?.textContent).toContain("Show all 7");
    expect(noteSection?.textContent).not.toContain("Spell check");
    expect(noteSection?.textContent).not.toContain("words");
    click(button("Show in graph"));
    expect(posted.pop()).toMatchObject({ actionId: "showInGraph" });
    click(button("Open full graph"));
    expect(posted.pop()).toMatchObject({ actionId: "openGraph" });
    snapshot({
      note: makeNote({ kind: "none" }),
      left: makeLeft({ thisNote: undefined }),
    });
    expect(container.querySelector("#section-note")).toBeNull();
  });

  it("offers New note and From template in Create", () => {
    snapshot();
    const create = container.querySelector("#section-create");
    const buttons = Array.from(create?.querySelectorAll("button") ?? []);
    expect(buttons).toHaveLength(2);
    expect(buttons[0].textContent).toContain("New note");
    expect(buttons[1].textContent).toContain("From template");
    click(buttons[1]);
    expect(posted.pop()).toMatchObject({ actionId: "fromTemplate" });
  });

  it("opens Workspace health to show totals, index state, Quick scan and Rebuild", () => {
    snapshot();
    const details = container.querySelector("details.home-health");
    act(() => {
      (details as HTMLDetailsElement).open = true;
    });
    expect(container.textContent).toContain("158");
    expect(container.textContent).toContain("412");
    expect(container.textContent).toContain("158 notes");
    click(button("Quick scan"));
    expect(posted.pop()).toMatchObject({ actionId: "quick" });
    click(button("Rebuild"));
    expect(posted.pop()).toMatchObject({ actionId: "rebuild" });
  });

  it("renders each designed state as one calm line with at most one action", () => {
    const states = [
      { kind: "noFolder" as const, text: "Open a folder to see your notes." },
      { kind: "emptyFolder" as const, text: "No Markdown notes here yet." },
      { kind: "restricted" as const, text: "Restricted mode is on." },
      {
        kind: "outside" as const,
        text: "This note is outside your workspace.",
      },
      { kind: "indexing" as const, text: "Indexing your notes…" },
      { kind: "indexError" as const, text: "The link index couldn't finish." },
    ];
    for (const state of states) {
      snapshot({
        left: makeLeft({
          state: {
            ...state,
            actionLabel: state.kind === "outside" ? undefined : "Open",
            actionId: state.kind === "outside" ? undefined : "act",
          },
        }),
      });
      const el = container.querySelector(".home-state");
      expect(el?.textContent).toContain(state.text);
      expect(el?.querySelectorAll("button").length ?? 0).toBeLessThanOrEqual(1);
    }
  });

  it("scrolls to a section on HOME_FOCUS_SECTION and applies initial focus", () => {
    const scroll = jest.fn();
    Element.prototype.scrollIntoView = scroll;
    window.FLOW_HOME_INIT = { section: "attention" };
    snapshot();
    expect(scroll).toHaveBeenCalled();
    window.FLOW_HOME_INIT = undefined;
    scroll.mockClear();
    host(MessageType.HOME_FOCUS_SECTION, { section: "health" });
    expect(scroll).toHaveBeenCalled();
    expect(
      (container.querySelector("details.home-health") as HTMLDetailsElement)
        .open,
    ).toBe(true);
  });

  it("keeps the share strip and Share card and scrolls to share on strip click", () => {
    snapshot();
    const strip =
      container.querySelector<HTMLButtonElement>(".home-share-strip");
    expect(strip?.textContent).toContain("3 changes not shared");
    click(strip);
    expect(container.querySelector("#section-share")?.textContent).toContain(
      "Main workspace",
    );
    expect(container.querySelector("#section-share")?.textContent).toContain(
      "Save & share 3",
    );
  });
});
