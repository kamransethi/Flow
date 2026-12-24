/**
 * Spec 121 C4 — codiconPicker.ts keeps its public API on top of the new
 * multi-set picker.
 */
import {
  isCodiconName,
  renderCodiconIcon,
  showCodiconPickerWithCallback,
} from "../../../webview/utils/codiconPicker";
import * as iconPicker from "../../../webview/utils/iconPicker";
import { closeIconPicker } from "../../../webview/utils/iconPicker";
import { resetIconSetsForTests } from "../../../webview/core/iconSets";
import {
  ICON_BASE,
  flushPromises,
  installIconFetchMock,
} from "../../helpers/iconFixtures";

describe("isCodiconName", () => {
  it("accepts codicon names, including one-letter names like x", () => {
    // Bug: the old regex required 2+ chars, so the `x` codicon was
    // treated as an emoji/plain text.
    expect(isCodiconName("x")).toBe(true);
    expect(isCodiconName("check")).toBe(true);
    expect(isCodiconName("debug-alt")).toBe(true);
  });

  it("rejects emoji, qualified ids and malformed names", () => {
    expect(isCodiconName("🚀")).toBe(false);
    expect(isCodiconName("ph:rocket")).toBe(false);
    expect(isCodiconName("codicon:check")).toBe(false);
    expect(isCodiconName("Check")).toBe(false);
    expect(isCodiconName("")).toBe(false);
  });
});

describe("renderCodiconIcon", () => {
  it("renders codicons as <i> and anything else as text", () => {
    expect(renderCodiconIcon("x", "a").className).toBe("codicon codicon-x a");
    const emoji = renderCodiconIcon("🚀", "a");
    expect(emoji.tagName).toBe("SPAN");
    expect(emoji.textContent).toBe("🚀");
  });
});

describe("showCodiconPickerWithCallback", () => {
  afterEach(() => closeIconPicker());

  it("opens the shared picker with codicons only", async () => {
    resetIconSetsForTests();
    const mock = installIconFetchMock();
    const anchor = document.createElement("button");
    document.body.appendChild(anchor);
    const onSelect = jest.fn();
    showCodiconPickerWithCallback(anchor, onSelect);
    await flushPromises();
    expect(mock.urls).toEqual([`${ICON_BASE}/index.json`]);
    const cell = document.querySelector<HTMLElement>(".icon-picker-cell")!;
    cell.click();
    expect(onSelect).toHaveBeenCalledWith("rocket");
    expect(document.querySelector(".icon-picker")).toBeNull();
  });

  it("passes the caller context through (default when omitted)", () => {
    const spy = jest.spyOn(iconPicker, "showIconPicker");
    const anchor = document.createElement("button");
    showCodiconPickerWithCallback(anchor, jest.fn(), "quickPrompts");
    expect(spy).toHaveBeenLastCalledWith(
      anchor,
      expect.objectContaining({ sets: ["codicon"], context: "quickPrompts" }),
    );
    closeIconPicker();
    const other = document.createElement("button");
    showCodiconPickerWithCallback(other, jest.fn());
    expect(spy.mock.calls.at(-1)?.[1].context).toBeUndefined();
    spy.mockRestore();
  });
});
