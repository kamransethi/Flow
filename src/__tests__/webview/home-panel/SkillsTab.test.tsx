/** @jest-environment jsdom */

import type { HomeSkillsModel } from "../../../shared/payloads/homePayloads";
import { SkillsTab } from "../../../webview/home-panel/SkillsTab";
import { makeSkills } from "./homeFixtures";
import { mount, type Harness } from "./homeHarness";

let h: Harness;
beforeEach(() => {
  h = mount();
});
afterEach(() => h.unmount());

function show(overrides: Partial<HomeSkillsModel> = {}): void {
  h.render(<SkillsTab skills={makeSkills(overrides)} />);
}
const ran = () => h.posted.map((m) => m.actionId);

describe("SkillsTab", () => {
  it("says workspace sources are off only in Restricted Mode", () => {
    const line = "Workspace sources are off in Restricted Mode";
    show({ restricted: false });
    expect(h.text()).not.toContain(line);
    show({ restricted: true });
    expect(h.text()).toContain(line);
  });

  it("shows the Flow skills section with its subtitle", () => {
    show();
    expect(h.text()).toContain("Flow skills");
    expect(h.text()).toContain("Teach your agent Flow's Markdown and decks");
  });

  it("shows skill states, row actions and Browse skills library", () => {
    show({
      skills: [
        { id: "markdown", label: "Markdown skill", state: "current" },
        {
          id: "presentation",
          label: "Presentation skill",
          state: "outdated",
          action: { actionId: "skill:up", label: "Update" },
        },
      ],
    });
    expect(h.text()).toContain("Up to date");
    expect(h.text()).toContain("Outdated");
    h.click("Update Presentation skill");
    h.click("Browse skills library");
    expect(ran()).toEqual(["skill:up", "library"]);
  });

  it("offers Add for a missing skill", () => {
    show();
    h.click("Add Presentation skill");
    expect(ran()).toEqual(["skill:add"]);
  });

  it("shows the installed counts, update line and unmanaged note", () => {
    show();
    const text = h.text();
    expect(text).toContain("Installed · 3");
    expect(text).toContain(".opencode/skills");
    expect(text).toContain("2 updates: demo 1.4.0, example 2.1");
    expect(text).toContain("1 not managed by Flow");
    h.click(/^This workspace/);
    h.click(/2 updates: demo/);
    h.click("Update all · 2");
    expect(ran()).toEqual(["inst:ws", "inst:up", "updateAll"]);
  });

  it("says it is checking for updates before the first fetch", () => {
    show({
      fetchedAt: null,
      installed: {
        ...makeSkills().installed,
        updateLine: null,
        updateCount: 0,
        checking: true,
      },
    });
    expect(h.text()).toContain("Checking for updates…");
    expect(h.text()).not.toContain("Update all");
  });

  it("shows the empty state when nothing is installed", () => {
    show({
      installed: {
        ...makeSkills().installed,
        total: 0,
        updateLine: null,
        updateCount: 0,
        unmanaged: 0,
      },
    });
    expect(h.text()).toContain(
      "No skills installed yet. Browse the library to add one.",
    );
  });

  it("lists sources with state, second line and row actions", () => {
    show();
    const text = h.text();
    expect(text).toContain("Sources · 3");
    expect(text).toContain("Best Skills");
    expect(text).toContain("42 skills");
    expect(text).toContain("ghe.example.com · workspace settings");
    expect(text).toContain("Updated 3 min ago");
    h.click("Request access example/skills");
    h.click("Add source");
    h.click("Refresh");
    expect(ran()).toEqual(["src:request", "addSource", "refresh"]);
  });

  it("renders Remove as a danger button", () => {
    show();
    h.click("Remove acme/agent-skills");
    expect(ran()).toEqual(["src:remove"]);
    const button = h.container.querySelector<HTMLButtonElement>(
      "button.ui-button-danger",
    );
    expect(button?.textContent).toContain("Remove");
  });

  it("shows Not available when the skill folders are empty", () => {
    show({
      skills: [{ id: "markdown", label: "Markdown skill", state: "n/a" }],
    });
    expect(h.text()).toContain("Not available");
  });
});
