/** @jest-environment jsdom */

import { act } from "react";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

interface PanelProps {
  target?: { page?: string; anchor?: string };
  openId?: number;
  isOpen?: boolean;
  onClose: () => void;
}

const renders: PanelProps[] = [];

jest.mock("../../webview/chrome/settings/SettingsPanel", () => ({
  SettingsPanel: (props: PanelProps) => {
    renders.push(props);
    return <div data-testid="stub-panel" />;
  },
}));
jest.mock("../../webview/settingsOverlay.css", () => ({}), { virtual: true });

import {
  closeSettingsOverlay,
  isSettingsOverlayOpen,
  openSettingsOverlay,
} from "../../webview/settingsOverlay";

const last = () => renders[renders.length - 1];

afterEach(async () => {
  await act(async () => closeSettingsOverlay());
  renders.length = 0;
});

describe("openSettingsOverlay", () => {
  it("opens with no target so the panel restores the last visited page", async () => {
    await act(async () => openSettingsOverlay());
    expect(isSettingsOverlayOpen()).toBe(true);
    expect(last().target).toBeUndefined();
    expect(last().isOpen).toBe(true);
  });

  it("passes a page and anchor to the panel", async () => {
    await act(async () =>
      openSettingsOverlay({ page: "indexer", anchor: "indexer.enabled" }),
    );
    expect(last().target).toEqual({
      page: "indexer",
      anchor: "indexer.enabled",
    });
  });

  it("gives every open a new id so the panel refreshes", async () => {
    await act(async () => openSettingsOverlay());
    const first = last().openId;
    await act(async () => closeSettingsOverlay());
    await act(async () => openSettingsOverlay());
    expect(last().openId).not.toBe(first);
  });

  it("marks the panel closed when the overlay closes", async () => {
    await act(async () => openSettingsOverlay());
    await act(async () => closeSettingsOverlay());
    expect(isSettingsOverlayOpen()).toBe(false);
    expect(last().isOpen).toBe(false);
  });
});
