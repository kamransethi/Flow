/** @jest-environment jsdom */

import { MessageType } from "../../../shared/messageTypes";
import type { HomeSetupModel } from "../../../shared/payloads/homePayloads";
import { SetupTab } from "../../../webview/home-panel/SetupTab";
import { makeSetup } from "./homeFixtures";
import { mount, type Harness } from "./homeHarness";

let h: Harness;
beforeEach(() => {
  h = mount();
});
afterEach(() => h.unmount());

function show(overrides: Partial<HomeSetupModel> = {}): void {
  h.render(
    <SetupTab
      setup={makeSetup(overrides)}
      settingsActionId="settings"
      showLogActionId="log"
    />,
  );
}
const ran = () => h.posted.map((m) => m.actionId);

describe("SetupTab", () => {
  it("shows the update banner with Release notes and Install", () => {
    show();
    expect(h.text()).toContain("Flow 1.43 is available");
    h.click("Release notes");
    h.click("Install");
    expect(ran()).toEqual(["update:notes", "update:install"]);
    show({ update: undefined });
    expect(h.text()).not.toContain("is available");
  });

  it("shows Get started progress, one action per undone step and Dismiss", () => {
    show();
    expect(
      h.container
        .querySelector('[role="progressbar"]')
        ?.getAttribute("aria-label"),
    ).toBe("0 of 2");
    expect(h.container.querySelectorAll(".home-step button").length).toBe(2);
    h.click("Open walkthrough");
    h.click("Add skills");
    h.click("Dismiss");
    expect(ran().slice(0, 2)).toEqual(["walkthrough", "skillsStep"]);
    expect(h.posted[2].type).toBe(MessageType.HOME_DISMISS_GET_STARTED);
  });

  it("hides Get started when absent", () => {
    show({ getStarted: undefined });
    expect(h.text()).not.toContain("Get started");
  });

  it("shows plugin command buttons, Update all and Refresh", () => {
    show();
    h.click("Convert Markdown Converter");
    h.click("Open Markdown Converter");
    h.click(/Update all/);
    h.click(/Refresh/);
    expect(ran()).toEqual([
      "plugin:convert",
      "plugin:open",
      "plugins:all",
      "plugins:refresh",
    ]);
  });

  it("shows the plugin folder hint when empty", () => {
    show({ plugins: [], pluginsEmpty: true });
    expect(h.text()).toContain("No plugins found");
  });

  it("renders the connections grid with tones and click ids", () => {
    show();
    const conns = h.container.querySelectorAll(".home-conn-grid .home-conn");
    expect(conns.length).toBe(1);
    expect(conns[0].textContent).toContain("Git");
    expect(conns[0].querySelector('[data-tone="muted"]')).not.toBeNull();
    h.click("Git: No repository");
    expect(ran()).toEqual(["conn:repo"]);
  });

  it("no longer shows Skills or Index sections", () => {
    show();
    expect(h.text()).not.toContain("Browse skills library");
    expect(h.text()).not.toContain("Quick scan");
  });

  it("has Settings and Show log", () => {
    show();
    h.click("Settings");
    h.click("Show log");
    expect(ran()).toEqual(["settings", "log"]);
  });
});
