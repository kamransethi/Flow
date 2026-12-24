/** @jest-environment jsdom */

import { act } from "react";
import { MessageType } from "../../../shared/messageTypes";
import { FlowHomeApp } from "../../../webview/home-panel/FlowHomeApp";
import { HomeFooter } from "../../../webview/home-panel/HomeFooter";
import { makeSnapshot } from "./homeFixtures";
import { mount, type Harness } from "./homeHarness";

let h: Harness;
beforeEach(() => {
  h = mount();
});
afterEach(() => h.unmount());

describe("HomeFooter", () => {
  it("shows healthy text and services with an ok dot", () => {
    h.render(
      <HomeFooter
        footer={{
          tone: "ok",
          text: "Flow ready · 158 notes",
          services: ["Environment"],
        }}
        onOpenSetup={() => undefined}
      />,
    );
    expect(h.text()).toBe("Flow ready · 158 notes · Environment");
    expect(h.container.querySelector('[data-tone="ok"]')).not.toBeNull();
  });

  it.each(["warn", "danger"] as const)("carries %s tone and text", (tone) => {
    h.render(
      <HomeFooter
        footer={{ tone, text: "Index failed", services: [] }}
        onOpenSetup={() => undefined}
      />,
    );
    expect(h.text()).toBe("Index failed");
    expect(
      h.container.querySelector(`button[data-tone="${tone}"]`),
    ).not.toBeNull();
  });

  it("opens the Setup tab on click", () => {
    const open = jest.fn();
    h.render(
      <HomeFooter
        footer={{ tone: "ok", text: "Flow ready", services: [] }}
        onOpenSetup={open}
      />,
    );
    h.click(/Flow ready/);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("selects Setup and posts HOME_SET_TAB from the app", () => {
    h.render(<FlowHomeApp />);
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: MessageType.HOME_SNAPSHOT, snapshot: makeSnapshot() },
        }),
      );
    });
    h.click(/Flow ready/);
    expect(h.posted).toContainEqual({
      type: MessageType.HOME_SET_TAB,
      tab: "setup",
    });
    expect(
      h.container.querySelector('[role="tab"][aria-selected="true"]')
        ?.textContent,
    ).toContain("Setup");
  });
});
