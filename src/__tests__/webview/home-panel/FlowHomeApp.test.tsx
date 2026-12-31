/** @jest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MessageType } from "../../../shared/messageTypes";
import type { HomeSnapshot } from "../../../shared/payloads/homePayloads";
import { FlowHomeApp } from "../../../webview/home-panel/FlowHomeApp";
import {
  makeLeft,
  makeNote,
  makePipeline,
  makeShare,
  makeSnapshot,
  makeZeroFrontmatterPipeline,
} from "./homeFixtures";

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

const buttonContaining = (text: string): HTMLButtonElement | undefined =>
  Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
    (b) => b.textContent?.includes(text),
  );

describe("FlowHomeApp stewardship cockpit", () => {
  it("renders the header with Flow, New note and overflow without Get started", () => {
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
    expect(labels).toEqual(["Settings", "Show log"]);
    click(
      container.querySelector('[role="menuitem"][data-id]') ??
        container.querySelector('[role="menuitem"]'),
    );
    expect(posted.pop()).toMatchObject({
      type: MessageType.HOME_RUN_ACTION,
      actionId: "settings",
    });
  });

  it("removes Get started, Create and Workspace health and orders Inbox above Pipeline", () => {
    snapshot();
    expect(container.querySelector("[role=tablist]")).toBeNull();
    expect(container.querySelector(".home-share-strip")).toBeNull();
    expect(container.querySelector("#section-share")).toBeNull();
    const text = container.textContent ?? "";
    const at = (s: string) => text.indexOf(s);
    expect(at("Inbox")).toBeGreaterThanOrEqual(0);
    expect(at("Inbox")).toBeLessThan(at("Pipeline"));
    expect(at("Pipeline")).toBeLessThan(at("Docs"));
    expect(at("Docs")).toBeLessThan(at("Continue"));
    expect(at("Continue")).toBeLessThan(at("This note"));
    for (const gone of ["Get started", "Create", "Workspace health"]) {
      expect(text).not.toContain(gone);
    }
    expect(container.querySelector("#section-get-started")).toBeNull();
    expect(container.querySelector("#section-create")).toBeNull();
    expect(container.querySelector("#section-health")).toBeNull();
    expect(container.querySelector("#section-attention")).toBeNull();
  });

  it("shows at most 3 Inbox items with View all and hides the section at 0", () => {
    const items = Array.from({ length: 4 }, (_, i) => ({
      id: `p${i}`,
      kind: "comment" as const,
      problem: `Problem ${i}`,
      actionLabel: "Open note",
      actionId: `open:${i}`,
    }));
    snapshot({ left: makeLeft({ inbox: items, inboxTotal: items.length }) });
    expect(container.textContent).toContain("Problem 0");
    expect(container.textContent).not.toContain("Problem 3");
    click(button("View all 4"));
    expect(container.textContent).toContain("Problem 3");
    snapshot({ left: makeLeft({ inbox: [], inboxTotal: 0 }) });
    expect(container.querySelector("#section-inbox")).toBeNull();
  });

  it("renders the Docs mini sheet with cap 8, Title/Status/Owner and no Date", () => {
    snapshot();
    const docs = container.querySelector("#section-docs");
    expect(docs?.querySelectorAll("tbody tr")).toHaveLength(8);
    const headers = Array.from(docs?.querySelectorAll("th") ?? []).map((th) =>
      th.textContent?.trim(),
    );
    expect(headers).toEqual(["Title", "Status", "Owner"]);
    expect(headers).not.toContain("Date");
    expect(docs?.querySelector("tbody .home-docs-owner")?.textContent).toBe(
      "Alex",
    );
    click(button("Open full sheet"));
    expect(posted.pop()).toMatchObject({
      type: MessageType.HOME_RUN_ACTION,
      actionId: "openSheets",
    });
  });

  it("filters Docs by Pipeline status chips with aria-pressed and No status", () => {
    snapshot();
    const group = container.querySelector('[role="group"]');
    expect(group?.getAttribute("aria-label")).toBe("Filter docs by status");
    const all = button("All10");
    expect(all?.getAttribute("aria-pressed")).toBe("true");
    click(buttonContaining("In progress2"));
    const rows = Array.from(
      container.querySelectorAll("#section-docs tbody tr"),
    );
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.textContent?.includes("In progress"))).toBe(
      true,
    );
    expect(buttonContaining("In progress2")?.getAttribute("aria-pressed")).toBe(
      "true",
    );
    click(buttonContaining("No status2"));
    const missing = Array.from(
      container.querySelectorAll("#section-docs tbody tr"),
    );
    expect(missing).toHaveLength(2);
    expect(missing[0]?.textContent).toContain("No status");
    expect(missing[1]?.textContent).toContain("No frontmatter");
  });

  it("shows zero-frontmatter guidance and No status pills", () => {
    snapshot({
      left: makeLeft({ pipeline: makeZeroFrontmatterPipeline() }),
    });
    const pipeline = container.querySelector("#section-pipeline");
    expect(pipeline?.textContent).toContain("No frontmatter yet");
    expect(container.querySelector('[role="group"]')).toBeNull();
    const pills = Array.from(
      container.querySelectorAll("#section-docs .home-status-pill"),
    );
    expect(pills).toHaveLength(3);
    expect(pills.every((p) => p.textContent === "No frontmatter")).toBe(true);
  });

  it("opens a status pill menu, writes via HOME_SET_STATUS and returns focus", () => {
    snapshot();
    const pill = button("Status for Alpha Plan: In progress");
    expect(pill?.getAttribute("aria-haspopup")).toBe("menu");
    expect(pill?.getAttribute("aria-expanded")).toBe("false");
    click(pill);
    expect(pill?.getAttribute("aria-expanded")).toBe("true");
    const menu = container.querySelector('[role="menu"]');
    expect(menu).not.toBeNull();
    const done = Array.from(
      menu?.querySelectorAll('[role="menuitem"]') ?? [],
    ).find((el) => el.textContent === "Done");
    click(done);
    expect(posted.pop()).toMatchObject({
      type: MessageType.HOME_SET_STATUS,
      workspacePath: "/ws",
      notePath: "Alpha Plan.md",
      value: "Done",
      expectedMtime: 1_700_000_000_000,
    });
    expect(container.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(pill);
  });

  it("shows conflict/undo status feedback and posts HOME_UNDO_STATUS", () => {
    snapshot();
    host(MessageType.HOME_STATUS_RESULT, {
      ok: false,
      kind: "conflict",
      message:
        "This note changed on disk after the sheet loaded. Nothing was written; reload the sheet and try again.",
      canUndo: true,
      notePath: "Alpha Plan.md",
    });
    const notice = container.querySelector(".home-status-notice");
    expect(notice?.getAttribute("role")).toBe("status");
    expect(notice?.textContent).toContain("changed on disk");
    click(button("Undo"));
    expect(posted.pop()).toEqual({
      type: MessageType.HOME_UNDO_STATUS,
      workspacePath: "/ws",
    });
  });

  it("shows Continue max 5 recent notes and This note only for an open note", () => {
    snapshot();
    const heading = Array.from(container.querySelectorAll("h3")).find(
      (h) => h.textContent === "Continue",
    );
    const section = heading?.closest("section");
    expect(section?.querySelectorAll("li")).toHaveLength(5);
    const noteSection = container.querySelector("#section-note");
    expect(noteSection?.textContent).toContain("BRD Template");
    expect(noteSection?.querySelectorAll("li")).toHaveLength(10);
    expect(noteSection?.textContent).toContain("Show all 7");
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
    window.FLOW_HOME_INIT = { section: "inbox" };
    snapshot();
    expect(scroll).toHaveBeenCalled();
    window.FLOW_HOME_INIT = undefined;
    scroll.mockClear();
    host(MessageType.HOME_FOCUS_SECTION, { section: "docs" });
    expect(scroll).toHaveBeenCalled();
  });

  it("keeps the share strip and Share card and scrolls to share on strip click", () => {
    snapshot({ share: makeShare() });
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

  it("handles an empty pipeline as a calm empty state", () => {
    snapshot({
      left: makeLeft({
        pipeline: makePipeline({
          statuses: [],
          missingCount: 0,
          totalDocs: 0,
          docs: [],
          emptyKind: "noDocs",
        }),
      }),
    });
    expect(container.querySelector("#section-pipeline")?.textContent).toContain(
      "No docs yet.",
    );
    expect(container.querySelector("#section-docs")?.textContent).toContain(
      "No docs match this status.",
    );
  });
});
