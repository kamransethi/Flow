/** @jest-environment jsdom */

import { MessageType } from "../../../shared/messageTypes";
import type { HomeWorkspaceModel } from "../../../shared/payloads/homePayloads";
import { WorkspaceTab } from "../../../webview/home-panel/WorkspaceTab";
import type { HomeShareModel } from "../../../shared/payloads/homePayloads";
import { makeShare, makeWorkspace } from "./homeFixtures";
import { mount, type Harness } from "./homeHarness";

let h: Harness;
beforeEach(() => {
  h = mount();
});
afterEach(() => h.unmount());

function show(
  overrides: Partial<HomeWorkspaceModel> = {},
  share: HomeShareModel | null = makeShare(),
): void {
  h.render(
    <WorkspaceTab
      workspace={makeWorkspace(overrides)}
      share={share}
      openGraphActionId="openGraph"
    />,
  );
}

const openHealth = (): void => {
  const summary = h.container.querySelector("summary");
  if (summary) summary.click();
};
const ran = () => h.posted.map((m) => m.actionId);

describe("WorkspaceTab", () => {
  it("shows the Share card first, then Needs attention, Recent, Create, and closed Workspace health last", () => {
    show();
    const text = h.text();
    const at = (s: string) => text.indexOf(s);
    expect(at("Main workspace")).toBeGreaterThanOrEqual(0);
    expect(at("Main workspace")).toBeLessThan(at("Needs attention"));
    expect(at("Needs attention")).toBeLessThan(at("Recent"));
    expect(at("Recent")).toBeLessThan(at("Create"));
    expect(at("Create")).toBeLessThan(at("Workspace health"));
    const details = h.container.querySelector("details.home-health");
    expect(details?.hasAttribute("open")).toBe(false);
  });

  it("shows totals and opens the full graph inside Workspace health", () => {
    show();
    openHealth();
    expect(h.text()).toContain("158");
    expect(h.text()).toContain("412");
    h.click("Open full graph");
    expect(ran()).toEqual(["openGraph"]);
  });

  it("shows index rows with Quick scan and Rebuild inside Workspace health", () => {
    show();
    openHealth();
    expect(h.text()).toContain("158 notes");
    h.click("Quick scan");
    h.click("Rebuild");
    expect(ran()).toEqual(["quick", "rebuild"]);
  });

  it("orders groups broken, ambiguous, orphan, placeholder", () => {
    show();
    const t = h.text();
    const at = (s: string) => t.indexOf(s);
    expect(at("2 broken links")).toBeLessThan(at("1 ambiguous link"));
    expect(at("1 ambiguous link")).toBeLessThan(at("7 orphan notes"));
    expect(at("7 orphan notes")).toBeLessThan(at("41 placeholders"));
  });

  it("keeps broken rows in host order and Fix posts the row action", () => {
    show();
    const rows = Array.from(h.container.querySelectorAll(".home-li-title"))
      .map((e) => e.textContent)
      .slice(0, 2);
    expect(rows).toEqual(["Hub.md", "Leaf.md"]);
    h.click("Fix T-b1 in Hub.md");
    expect(ran()).toEqual(["fix:b1"]);
  });

  it("posts HOME_FIX_ALL with the group", () => {
    show();
    h.click("Fix all 2 broken links");
    h.click("Fix all 1 ambiguous links");
    expect(h.posted.map((m) => [m.type, m.group])).toEqual([
      [MessageType.HOME_FIX_ALL, "broken"],
      [MessageType.HOME_FIX_ALL, "ambiguous"],
    ]);
  });

  it("Review expands orphans", () => {
    show();
    expect(h.text()).not.toContain("Lonely");
    h.click(/Review 7 orphan notes/);
    expect(h.text()).toContain("Lonely");
  });

  it("shows placeholders as one dimmed ignored row, expandable", () => {
    show();
    expect(
      h.container.querySelector('[data-dim="true"]')?.textContent,
    ).toContain("41 placeholders · ignored");
    expect(h.text()).not.toContain("Phnote");
    h.click(/Show 41 placeholders/);
    expect(h.text()).toContain("Phnote");
  });

  it("posts scope pick and Re-scan", () => {
    show();
    h.click(/Scope: All folders/);
    h.click("Re-scan links");
    expect(h.posted.map((m) => m.type)).toEqual([
      MessageType.HOME_PICK_SCOPE,
      MessageType.HOME_RUN_ACTION,
    ]);
    expect(ran()[1]).toBe("rescan");
  });

  it("shows no Ask agent action", () => {
    show();
    expect(h.button("Ask agent to resolve the rest")).toBeUndefined();
  });

  it("limits Recent to 8", () => {
    show();
    const recent = h.container.querySelector('[aria-label="Recent"]');
    expect(recent?.querySelectorAll("li").length).toBe(8);
  });

  it("New note from template posts its id and hides when absent", () => {
    show();
    h.click("New note from template…");
    expect(ran()).toEqual(["newTemplate"]);
    show({ newFromTemplateActionId: undefined });
    expect(h.button("New note from template…")).toBeUndefined();
  });

  it("shows an empty state when nothing needs attention", () => {
    show({ groups: [], attentionCount: 0 });
    expect(h.text()).toContain("No link problems");
  });

  it("shows Open a folder without a workspace model", () => {
    h.render(
      <WorkspaceTab
        workspace={null}
        share={makeShare()}
        openGraphActionId="g"
      />,
    );
    expect(h.text()).toContain("Open a folder");
  });
});
