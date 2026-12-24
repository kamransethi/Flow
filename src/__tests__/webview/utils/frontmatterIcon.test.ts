/**
 * @jest-environment jsdom
 *
 * Frontmatter `icon:` button shared by the meta-bar chip and the properties
 * pane (spec 121, frontmatter icons): renders every icon set, opens the
 * multi-set picker in the "frontmatter" context, and turns Select / Remove
 * into property-change events that set or delete the YAML key.
 */

jest.mock("../../../webview/utils/iconPicker", () => {
  const actual = jest.requireActual("../../../webview/utils/iconPicker");
  return { ...actual, showIconPicker: jest.fn() };
});

import { ICON_SET_IDS } from "../../../shared/iconRef";
import { resetIconSetsForTests } from "../../../webview/core/iconSets";
import { onExtensionEvent } from "../../../webview/core/extensionEventBus";
import {
  applyFrontmatterPropertyChange,
  createFrontmatterService,
  type FrontmatterPropertyChange,
} from "../../../webview/core/frontmatterService";
import {
  showIconPicker,
  type IconPickerOptions,
} from "../../../webview/utils/iconPicker";
import {
  createFrontmatterIconButton,
  renderFrontmatterIcon,
} from "../../../webview/utils/frontmatterIcon";
import {
  flushPromises,
  installIconFetchMock,
} from "../../helpers/iconFixtures";

const showIconPickerMock = showIconPicker as jest.MockedFunction<
  typeof showIconPicker
>;

function lastPickerCall(): [HTMLElement, IconPickerOptions] {
  const call = showIconPickerMock.mock.calls.at(-1);
  if (!call) throw new Error("showIconPicker was not called");
  return call;
}

/** Collects property-change events dispatched on window. */
function captureChanges(): {
  events: FrontmatterPropertyChange[];
  stop(): void;
} {
  const events: FrontmatterPropertyChange[] = [];
  const stop = onExtensionEvent("flowPropertyChange", (change) => {
    events.push(change);
  });
  return { events, stop };
}

beforeEach(() => {
  showIconPickerMock.mockClear();
  resetIconSetsForTests();
  installIconFetchMock();
  document.body.innerHTML = "";
});

describe("renderFrontmatterIcon", () => {
  it("renders a bare id as a codicon", () => {
    const el = renderFrontmatterIcon("rocket", "meta-fm-icon");
    expect(el.tagName).toBe("I");
    expect(el.className).toBe("codicon codicon-rocket meta-fm-icon");
  });

  it("renders a Phosphor id as an inline svg", async () => {
    const el = renderFrontmatterIcon("ph:rocket", "meta-fm-icon");
    await flushPromises();
    expect(el.classList.contains("meta-fm-icon")).toBe(true);
    expect(el.querySelector("svg")).not.toBeNull();
  });

  it("renders an unknown icon id as the missing-icon glyph", async () => {
    const el = renderFrontmatterIcon("ph:no-such-icon");
    await flushPromises();
    expect(el.classList.contains("icon-missing")).toBe(true);
    expect(el.title).toBe("ph:no-such-icon");
  });

  it("keeps a legacy emoji icon as plain text", () => {
    const el = renderFrontmatterIcon("🚀", "meta-fm-icon");
    expect(el.textContent).toBe("🚀");
    expect(el.classList.contains("icon-missing")).toBe(false);
  });
});

describe("createFrontmatterIconButton", () => {
  it("opens the picker with every set, the frontmatter context, the current id and Remove", () => {
    const btn = createFrontmatterIconButton("ph:rocket", {
      className: "prop-icon-btn",
    });
    document.body.appendChild(btn);
    btn.click();

    const [anchor, options] = lastPickerCall();
    expect(anchor).toBe(btn);
    expect(options).toMatchObject({
      sets: ICON_SET_IDS,
      context: "frontmatter",
      current: "ph:rocket",
      allowRemove: true,
    });
  });

  it("passes no current icon and offers no Remove when the field is empty", () => {
    const btn = createFrontmatterIconButton("", {
      className: "prop-icon-btn",
      placeholder: "\u2026",
    });
    expect(btn.textContent).toBe("\u2026");
    btn.click();
    expect(lastPickerCall()[1]).toMatchObject({
      current: null,
      allowRemove: false,
    });
  });

  it("dispatches a property change with the picked id and shows it", async () => {
    const capture = captureChanges();
    const btn = createFrontmatterIconButton("rocket", {
      className: "prop-icon-btn",
    });
    btn.click();
    lastPickerCall()[1].onSelect("ph:rocket");
    await flushPromises();
    capture.stop();

    expect(capture.events).toEqual([{ key: "icon", value: "ph:rocket" }]);
    expect(btn.querySelector("svg")).not.toBeNull();
  });

  it("dispatches a remove request and resets to the placeholder", () => {
    const capture = captureChanges();
    const btn = createFrontmatterIconButton("rocket", {
      className: "prop-icon-btn",
      placeholder: "\u2026",
    });
    btn.click();
    lastPickerCall()[1].onRemove?.();
    capture.stop();

    expect(capture.events).toEqual([{ key: "icon", remove: true }]);
    expect(btn.textContent).toBe("\u2026");
    expect(btn.querySelector(".codicon")).toBeNull();
  });

  it("Remove deletes the icon key from the frontmatter YAML", () => {
    const svc = createFrontmatterService();
    svc.loadFromDocument("---\ntitle: Doc\nicon: rocket\n---\nbody");
    const stop = onExtensionEvent("flowPropertyChange", (change) =>
      applyFrontmatterPropertyChange(svc, change),
    );
    try {
      const btn = createFrontmatterIconButton("rocket", {
        className: "meta-fm-icon-btn",
      });
      btn.click();
      lastPickerCall()[1].onRemove?.();
    } finally {
      stop();
    }
    expect(svc.getRawYaml()).toBe("title: Doc");
  });

  it("applies the icon class and an accessible label", () => {
    const btn = createFrontmatterIconButton("rocket", {
      className: "meta-fm-icon-btn",
      iconClassName: "meta-fm-icon",
    });
    expect(btn.type).toBe("button");
    expect(btn.className).toBe("meta-fm-icon-btn");
    expect(btn.getAttribute("aria-label")).toBe("Change icon");
    expect(btn.querySelector("i.codicon-rocket.meta-fm-icon")).not.toBeNull();
  });
});
