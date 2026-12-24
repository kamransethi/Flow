/** @jest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MessageType } from "../../../shared/messageTypes";
import { NoteTab } from "../../../webview/home-panel/NoteTab";
import type { HomeNoteModel } from "../../../shared/payloads/homePayloads";
import { makeNote, neighbour, ref } from "./homeFixtures";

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
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(note: HomeNoteModel): void {
  act(() => root.render(<NoteTab note={note} recent={[ref("Recent1")]} />));
}

function find(label: string): HTMLElement {
  const all = Array.from(
    container.querySelectorAll<HTMLElement>(
      "button, [role=radio], [role=button]",
    ),
  );
  const hit = all.find(
    (b) =>
      b.textContent?.trim() === label || b.getAttribute("aria-label") === label,
  );
  if (!hit) throw new Error(`No control "${label}"`);
  return hit;
}

function click(label: string): void {
  const el = find(label);
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

function lastPost(): Posted {
  return posted[posted.length - 1];
}

describe("NoteTab", () => {
  it("shows the card facts", () => {
    render(makeNote());
    const text = container.textContent ?? "";
    expect(text).toContain("BRDTemplate.md");
    expect(text).toContain("Materials/templates");
    expect(text).toContain("brd");
    expect(text).toContain("template");
    expect(text).toContain("30 selected of 1,240");
    expect(text).toContain("6 min");
  });

  it("opens Stats through its action id", () => {
    render(makeNote());
    click("Stats");
    expect(lastPost()).toEqual({
      type: MessageType.HOME_RUN_ACTION,
      actionId: "stats",
    });
  });

  it("switches between Linked from, Links to and Related", () => {
    render(makeNote());
    expect(container.textContent).toContain("Index");
    click("Links to 2");
    click("Charter");
    expect(lastPost()).toEqual({
      type: MessageType.HOME_RUN_ACTION,
      actionId: "open:Charter",
    });
    click("Related 1");
    click("Link Risks");
    expect(lastPost()).toEqual({
      type: MessageType.HOME_LINK_RELATED,
      workspacePath: "/ws",
      path: "Risks.md",
    });
  });

  it("collapses long lists behind Show all", () => {
    const many = Array.from({ length: 10 }, (_, i) => ref(`N${i}`));
    render(makeNote({ linkedFrom: many }));
    expect(container.textContent).not.toContain("N9");
    click("Show all 10");
    expect(container.textContent).toContain("N9");
  });

  it("posts Fix and Repair all ids", () => {
    render(makeNote());
    click("Fix Glossary");
    expect(lastPost()).toEqual({
      type: MessageType.HOME_RUN_ACTION,
      actionId: "fix:p1",
    });
    click("Repair all");
    expect(lastPost()).toEqual({
      type: MessageType.HOME_RUN_ACTION,
      actionId: "repairAll",
    });
  });

  it("keeps placeholders out of the problems", () => {
    render(makeNote());
    expect(container.textContent).toContain("3 placeholders · ignored");
    expect(container.textContent).toContain("1 broken link");
    const row = find("3 placeholders · ignored");
    expect(row.getAttribute("aria-expanded")).toBe("false");
    act(() => row.click());
    expect(row.getAttribute("aria-expanded")).toBe("true");
    expect(container.textContent).toContain("line 8");
  });

  it("renders toggle state text", () => {
    render(makeNote());
    const text = container.textContent ?? "";
    expect(text).toContain("Spell check");
    expect(text).toContain("en-US");
    expect(text).toContain("12 words");
    click("Spell check en-US");
    expect(lastPost()).toEqual({
      type: MessageType.HOME_RUN_ACTION,
      actionId: "toggle:spell",
    });
  });

  it("shows no Ask agent chips", () => {
    render(makeNote());
    expect(container.textContent).not.toContain("Ask agent");
    expect(container.textContent).not.toContain("Summarise links");
    expect(container.textContent).not.toContain("Fill this template");
  });

  it("posts the graph action ids", () => {
    render(makeNote());
    click("Show in graph");
    expect(lastPost()).toMatchObject({ actionId: "showInGraph" });
    click("Open full graph");
    expect(lastPost()).toMatchObject({ actionId: "openGraph" });
  });

  it("shows the none state with Recent", () => {
    render(makeNote({ kind: "none", title: undefined, graph: undefined }));
    expect(container.textContent).toContain("No note open");
    click("Recent1");
    expect(lastPost()).toMatchObject({ actionId: "open:Recent1" });
  });

  it("shows the outside and noFolder states", () => {
    render(makeNote({ kind: "outside" }));
    expect(container.textContent).toContain("outside");
    render(makeNote({ kind: "noFolder" }));
    expect(container.textContent).toContain("Open a folder");
  });

  it("explains an index that is off or an ignored note", () => {
    render(makeNote({ graph: { kind: "off", neighbours: [], total: 0 } }));
    expect(container.textContent).toContain("Link index is off");
    render(
      makeNote({
        ignored: true,
        graph: { kind: "ok", neighbours: [], total: 0 },
      }),
    );
    expect(container.textContent).toContain("ignored by the link index");
  });

  it("marks broken neighbours in the graph text alternative", () => {
    render(
      makeNote({
        graph: {
          kind: "ok",
          centre: ref("A"),
          neighbours: [neighbour("B", { broken: true })],
          total: 1,
        },
      }),
    );
    expect(
      container.querySelector(".home-graph svg")?.getAttribute("aria-label"),
    ).toContain("B (broken)");
  });
});
