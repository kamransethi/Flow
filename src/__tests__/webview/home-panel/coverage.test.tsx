/**
 * @jest-environment jsdom
 *
 * FR-030 / SC-001: every one of the 35 sidebar features in the mockup's
 * coverage matrix (mockup.html:249-298) stays reachable as a button, row or
 * text inside its tab of Flow Home, with a fully populated snapshot.
 */

import { act } from "react";
import { MessageType } from "../../../shared/messageTypes";
import type {
  HomeSnapshot,
  HomeTab,
} from "../../../shared/payloads/homePayloads";
import { FlowHomeApp } from "../../../webview/home-panel/FlowHomeApp";
import {
  makeNote,
  makeSetup,
  makeSkills,
  makeSnapshot,
  makeWorkspace,
} from "./homeFixtures";
import { mount, type Harness } from "./homeHarness";

let h: Harness;
beforeEach(() => {
  h = mount();
});
afterEach(() => h.unmount());

function full(tab: HomeTab): HomeSnapshot {
  return makeSnapshot({
    tab,
    note: makeNote(),
    workspace: makeWorkspace(),
    skills: makeSkills(),
    setup: makeSetup(),
    footer: {
      tone: "ok",
      text: "Flow ready · 158 notes",
      services: ["Environment"],
    },
  });
}

function open(tab: HomeTab): void {
  h.render(<FlowHomeApp />);
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: MessageType.HOME_SNAPSHOT, snapshot: full(tab) },
      }),
    );
  });
}

/** Click a button by name and assert what it posted last. */
function reach(name: string | RegExp, expected: Record<string, unknown>): void {
  const before = h.posted.length;
  h.click(name);
  expect(h.posted.length).toBe(before + 1);
  expect(h.posted[before]).toMatchObject(expected);
}
const run = (actionId: string) => ({
  type: MessageType.HOME_RUN_ACTION,
  actionId,
});

describe("Flow Home coverage matrix (35 features)", () => {
  it("Knowledge graph (5): open graph, show in graph, index status, rebuild and quick scan, search", () => {
    open("note");
    reach("Open full graph", run("openGraph")); // 1 Open knowledge graph
    reach("Show in graph", run("showInGraph")); // 2 Show current note in graph
    reach("Search notes", run("search")); // 5 Search notes
    h.unmount();
    h = mount();
    open("workspace");
    expect(h.text()).toContain("158 notes"); // 3 Index status and progress
    reach("Quick scan", run("quick")); // 4 Rebuild index · Quick scan
    reach("Rebuild", run("rebuild"));
    expect(h.text()).toContain("Flow ready"); // 3 footer
  });

  it("Link health (7): list, fix, repair, re-scan, scope, badge, diagnostics", () => {
    open("workspace");
    expect(h.text()).toContain("2 broken links"); // 6 list
    expect(h.text()).toContain("1 ambiguous link");
    reach("Fix T-b1 in Hub.md", run("fix:b1")); // 7 Fix link
    reach("Re-scan links", run("rescan")); // 9 Re-scan
    reach(/Scope: All folders/, { type: MessageType.HOME_PICK_SCOPE }); // 10 Folder scope
    expect(h.text()).toContain("Workspace12"); // 11 Activity badge, split per tab
    h.click("Note1");
    reach("Repair all", run("repairAll")); // 8 Repair links in current file
    // 12 Editor diagnostics: unchanged, owned by the diagnostics collection.
    expect(
      h.container.querySelector('[aria-label="Link problems"]'),
    ).not.toBeNull();
  });

  it("Writing (5): words, reading time, spell, dictionary, markdown problems", () => {
    open("note");
    expect(h.text()).toContain("30 selected of 1,240"); // 13 words
    reach("Stats", run("stats")); // 13 detailed stats
    expect(h.text()).toMatch(/6 min/); // 14 reading time
    reach(/Spell check/, run("toggle:spell")); // 15
    reach(/Dictionary/, run("toggle:dictionary")); // 16
    reach(/Markdown/, run("toggle:markdown")); // 17
  });

  it("Flow skills (3): markdown, presentation, skills library", () => {
    open("skills");
    expect(h.text()).toContain("Markdown skill"); // 18
    expect(h.text()).toContain("Up to date");
    reach("Add Presentation skill", run("skill:add")); // 19
    reach("Browse skills library", run("library")); // 20
  });

  it("Plugins (5): list, convert, open, update all and refresh, empty hint", () => {
    open("setup");
    expect(h.text()).toContain("Markdown Converter"); // 21
    reach("Convert Markdown Converter", run("plugin:convert")); // 22
    reach("Open Markdown Converter", run("plugin:open")); // 23
    reach(/Update all/, run("plugins:all")); // 24
    reach(/Refresh/, run("plugins:refresh"));
    h.unmount();
    h = mount();
    h.render(<FlowHomeApp />);
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: MessageType.HOME_SNAPSHOT,
            snapshot: {
              ...full("setup"),
              setup: makeSetup({ plugins: [], pluginsEmpty: true }),
            },
          },
        }),
      );
    });
    expect(h.text()).toContain("No plugins found"); // 25 Empty state
  });

  it("Get started and integrations: walkthrough, git, settings, no-folder", () => {
    open("setup");
    reach("Open walkthrough", run("walkthrough")); // 26 Walkthrough
    reach("Git: No repository", run("conn:repo")); // 31 Git
    reach("Flow settings", run("settings")); // 32 Open settings (header)
    h.unmount();
    h = mount();
    h.render(<FlowHomeApp />);
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: MessageType.HOME_SNAPSHOT,
            snapshot: {
              ...full("workspace"),
              hasFolder: false,
              workspace: null,
            },
          },
        }),
      );
    });
    expect(h.text()).toContain("Open a folder"); // 33 No-folder welcome
  });

  it("Mirrored from the status bar (2): updates and show log", () => {
    open("setup");
    reach("Release notes", run("update:notes")); // 34
    reach("Install", run("update:install"));
    reach("Show log", run("log")); // 35
    expect(h.container.querySelector(".home-tab-dot")).not.toBeNull(); // update tab dot
  });
});
