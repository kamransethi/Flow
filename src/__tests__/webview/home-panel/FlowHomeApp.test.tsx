/** @jest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MessageType } from "../../../shared/messageTypes";
import type { HomeSnapshot } from "../../../shared/payloads/homePayloads";
import { FlowHomeApp } from "../../../webview/home-panel/FlowHomeApp";
import { makeNote, makeSnapshot, neighbour, ref } from "./homeFixtures";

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

function tabs(): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>("[role=tab]"));
}

function selectedTab(): string {
  return (
    tabs()
      .find((t) => t.getAttribute("aria-selected") === "true")
      ?.querySelector(".ui-tab-label")?.textContent ?? ""
  );
}

describe("FlowHomeApp", () => {
  it("renders four tabs in a tablist", () => {
    snapshot();
    expect(container.querySelector("[role=tablist]")).not.toBeNull();
    expect(
      tabs().map((t) => t.querySelector(".ui-tab-label")?.textContent),
    ).toEqual(["Note", "Workspace", "Skills", "Setup"]);
    expect(selectedTab()).toBe("Note");
  });

  it("moves with arrows, Home and End and posts HOME_SET_TAB", () => {
    snapshot();
    const key = (k: string) =>
      act(() => {
        tabs()
          .find((t) => t.getAttribute("aria-selected") === "true")
          ?.dispatchEvent(
            new KeyboardEvent("keydown", { key: k, bubbles: true }),
          );
      });
    key("ArrowRight");
    expect(selectedTab()).toBe("Workspace");
    expect(posted.pop()).toEqual({
      type: MessageType.HOME_SET_TAB,
      tab: "workspace",
    });
    key("End");
    expect(selectedTab()).toBe("Setup");
    key("Home");
    expect(selectedTab()).toBe("Note");
  });

  it("switches when the host selects a tab", () => {
    snapshot();
    host(MessageType.HOME_SELECT_TAB, { tab: "setup" });
    expect(selectedTab()).toBe("Setup");
  });

  it("hides zero badges and shows the Setup dot", () => {
    snapshot({
      badges: { note: 0, workspace: 0, skillsDot: false, setupDot: false },
    });
    expect(container.querySelectorAll(".home-tab-badge")).toHaveLength(0);
    expect(container.querySelector(".home-tab-dot")).toBeNull();
    snapshot({
      badges: { note: 1, workspace: 12, skillsDot: true, setupDot: true },
    });
    expect(container.querySelectorAll(".home-tab-badge")).toHaveLength(2);
    expect(container.querySelector(".home-tab-dot")).not.toBeNull();
  });

  it("posts the search and settings actions", () => {
    snapshot();
    const press = (label: string) =>
      act(() =>
        container
          .querySelector<HTMLElement>(`[aria-label="${label}"]`)
          ?.click(),
      );
    press("Search notes");
    expect(posted.pop()).toEqual({
      type: MessageType.HOME_RUN_ACTION,
      actionId: "search",
    });
    press("Flow settings");
    expect(posted.pop()).toEqual({
      type: MessageType.HOME_RUN_ACTION,
      actionId: "settings",
    });
  });

  it("gives the graph a text alternative listing neighbours", () => {
    snapshot({
      note: makeNote({
        graph: {
          kind: "ok",
          centre: ref("Hub"),
          neighbours: [neighbour("Alpha"), neighbour("Beta")],
          total: 2,
        },
      }),
    });
    const label =
      container.querySelector(".home-graph svg")?.getAttribute("aria-label") ??
      "";
    expect(label).toContain("Hub");
    expect(label).toContain("Alpha");
    expect(label).toContain("Beta");
  });

  it("renders a stub for the other tabs until Leg 5", () => {
    snapshot({ tab: "workspace" });
    expect(selectedTab()).toBe("Workspace");
    expect(container.querySelector("[role=tabpanel]")).not.toBeNull();
  });

  it("shows the Share status strip on every tab and click opens Workspace", () => {
    snapshot({ tab: "note" });
    const strip =
      container.querySelector<HTMLButtonElement>(".home-share-strip");
    expect(strip?.textContent).toContain("3 changes not shared");
    act(() => strip?.click());
    expect(selectedTab()).toBe("Workspace");
    expect(posted.pop()).toEqual({
      type: MessageType.HOME_SET_TAB,
      tab: "workspace",
    });
    host(MessageType.HOME_SELECT_TAB, { tab: "skills" });
    expect(container.querySelector(".home-share-strip")?.textContent).toContain(
      "3 changes not shared",
    );
  });

  it("hides the status strip without a workspace share model", () => {
    snapshot({ share: null });
    expect(container.querySelector(".home-share-strip")).toBeNull();
  });
});
