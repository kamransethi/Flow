/** @jest-environment jsdom */

import { ShareCard } from "../../../webview/home-panel/ShareCard";
import { makeShare } from "./homeFixtures";
import { mount, type Harness } from "./homeHarness";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";

installDialogPolyfill();

let h: Harness;
beforeEach(() => {
  h = mount();
});
afterEach(() => {
  h.unmount();
  document.body.innerHTML = "";
});

const tick = () => new Promise((r) => setTimeout(r, 0));

function dialog(): HTMLElement {
  return document.querySelector(".ui-dialog") as HTMLElement;
}

function dialogButton(label: string): HTMLButtonElement {
  return Array.from(
    dialog().querySelectorAll<HTMLButtonElement>("button"),
  ).find((b) => b.textContent?.trim() === label)!;
}

describe("ShareCard", () => {
  it("shows the workspace, marked changed files and last shared footer", () => {
    h.render(<ShareCard share={makeShare()} />);
    const text = h.text();
    expect(text).toContain("Main workspace");
    expect(text).toContain("Website Redesign");
    expect(text).toContain("Edited");
    expect(text).toContain("Q1 Roadmap");
    expect(text).toContain("New");
    expect(text).toContain("Team Handbook");
    expect(text).toContain("Deleted");
    expect(text).toContain("Last shared by Alex · 2h ago");
    expect(text).toContain("History");
    expect(text).toContain("Save & share 3");
    h.click(/Website Redesign/);
    h.click("History");
    expect(h.posted.map((m) => m.actionId)).toEqual([
      "share:diff:Website Redesign.md",
      "share:history",
    ]);
  });

  it("disables Get latest when there are no updates waiting", () => {
    h.render(<ShareCard share={makeShare()} />);
    const get = h.button(/Get latest/)!;
    expect(get.disabled).toBe(true);
    expect(get.getAttribute("aria-describedby")).toBeTruthy();
  });

  it("posts Get latest when updates are waiting", () => {
    h.render(
      <ShareCard
        share={makeShare({
          kind: "both",
          tone: "warn",
          statusText: "3 to share + 2 updates waiting",
          updatesCount: 2,
          canGetLatest: true,
          getDisabledReason: undefined,
        })}
      />,
    );
    h.click(/Get latest/);
    expect(h.posted).toEqual([
      { type: "homeRunAction", actionId: "share:getLatest" },
    ]);
  });

  it("opens the existing dialog with the suggested message and posts the edited one", async () => {
    h.render(<ShareCard share={makeShare()} />);
    h.click(/Save & share 3/);
    expect(dialog()).not.toBeNull();
    expect(dialog().querySelector(".ui-dialog-title")?.textContent).toContain(
      "Save & share",
    );
    const input = dialog().querySelector<HTMLInputElement>(".ui-field input")!;
    expect(input.value).toBe(
      "Update Website Redesign, Q1 Roadmap, Team Handbook",
    );
    input.value = "Update launch notes";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    dialogButton("Save & share").click();
    await tick();
    expect(h.posted).toEqual([
      {
        type: "homeRunAction",
        actionId: "share:save",
        commitMessage: "Update launch notes",
      },
    ]);
    expect(dialog()).toBeNull();
  });

  it("lists what arrived with who brought it", () => {
    h.render(
      <ShareCard
        share={makeShare({
          arrivals: [
            { path: "Team Handbook.md", title: "Team Handbook", by: "Sam" },
          ],
        })}
      />,
    );
    expect(h.text()).toContain("Just arrived");
    expect(h.text()).toContain("Team Handbook");
    expect(h.text()).toContain("from Sam");
  });

  it("routes a conflict to the existing resolution flow", () => {
    h.render(
      <ShareCard
        share={makeShare({
          kind: "decision",
          tone: "danger",
          statusText: "Needs your decision",
          canShare: false,
          canGetLatest: false,
          saveActionId: "share:save",
          resolveActionId: "share:resolve",
          note: "Some changes need your choice before they can be shared.",
        })}
      />,
    );
    expect(h.button(/Save & share 3/)!.disabled).toBe(true);
    expect(h.button(/Get latest/)!.disabled).toBe(true);
    h.click("Resolve");
    expect(h.posted).toEqual([
      { type: "homeRunAction", actionId: "share:resolve" },
    ]);
  });

  it("shows a calm note and no actions when sharing is not set up", () => {
    h.render(
      <ShareCard
        share={makeShare({
          kind: "noRemote",
          tone: "muted",
          statusText: "Sharing not set up yet",
          workspaceLabel: "Main workspace",
          files: [],
          changesCount: 0,
          arrivals: [],
          lastShared: undefined,
          getLatestActionId: undefined,
          saveActionId: undefined,
          historyActionId: undefined,
          canGetLatest: false,
          canShare: false,
          note: "Sharing isn't set up for this workspace yet.",
        })}
      />,
    );
    expect(h.text()).toContain("Sharing isn't set up for this workspace yet.");
    expect(h.button(/Get latest/)).toBeUndefined();
    expect(h.button(/Save & share/)).toBeUndefined();
    expect(h.button("History")).toBeUndefined();
    expect(h.text()).not.toMatch(/\bgit\b/i);
  });
});

describe("ShareCard — recovery and undo last share", () => {
  it("shows a recovery plan with recommended, extra and escape buttons", () => {
    h.render(
      <ShareCard
        share={makeShare({
          recovery: {
            kind: "stash",
            title: "Some of your changes couldn't be put back yet.",
            safeText: "Your changes are still saved safely.",
            recommendedLabel: "Try putting them back",
            recommendedActionId: "recovery:retryStash",
            extraLabel: "Keep both copies",
            extraActionId: "recovery:keepBoth",
            escapeLabel: "Leave them saved for now",
            escapeActionId: "recovery:parkStash",
          },
        })}
      />,
    );
    const text = h.text();
    expect(text).toContain("Some of your changes couldn't be put back yet.");
    expect(text).toContain("Your changes are still saved safely.");
    h.click("Try putting them back");
    h.click("Keep both copies");
    h.click("Leave them saved for now");
    expect(h.posted).toEqual([
      { type: "homeRunAction", actionId: "recovery:retryStash" },
      { type: "homeRunAction", actionId: "recovery:keepBoth" },
      { type: "homeRunAction", actionId: "recovery:parkStash" },
    ]);
  });

  it("offers Undo last share when it is safe", () => {
    h.render(
      <ShareCard
        share={makeShare({
          undoLastShare: { canUndo: true, actionId: "share:undoLastShare" },
        })}
      />,
    );
    h.click("Undo last share");
    expect(h.posted).toEqual([
      { type: "homeRunAction", actionId: "share:undoLastShare" },
    ]);
    expect(h.text()).toContain("Undo last share");
  });

  it("explains plainly why undo is unavailable and offers restore", () => {
    h.render(
      <ShareCard
        share={makeShare({
          undoLastShare: {
            canUndo: false,
            reason: "New team changes arrived after your last share.",
            restoreActionId: "share:history",
          },
        })}
      />,
    );
    expect(h.text()).toContain(
      "New team changes arrived after your last share.",
    );
    expect(h.button(/Undo last share/)).toBeUndefined();
    h.click("Restore a past version");
    expect(h.posted).toEqual([
      { type: "homeRunAction", actionId: "share:history" },
    ]);
  });
});
