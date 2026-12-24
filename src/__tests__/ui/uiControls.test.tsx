/** @jest-environment jsdom */

import { act, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot, type Root } from "react-dom/client";
import { Checkbox } from "../../webview/components/Checkbox";
import { RadioGroup } from "../../webview/components/Radio";
import { SegmentedControl } from "../../webview/components/SegmentedControl";
import { Slider } from "../../webview/components/Slider";
import { Switch } from "../../webview/components/Switch";
import { Tabs } from "../../webview/components/Tabs";
import {
  createCheckbox,
  createRadio,
  createRadioGroup,
  createSegmentedControl,
  createSlider,
  createSwitch,
  createTabs,
  toggleInput,
} from "../../webview/core/uiDomControls";
import {
  nextControlIndex,
  rovingIndex,
  sliderPercent,
} from "../../webview/core/uiControlModel";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const OPTS = [
  { value: "a", label: "Alpha", hint: "first" },
  { value: "b", label: "Beta", disabled: true },
  { value: "c", label: "Gamma" },
];

const key = (el: Element, k: string) =>
  el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));

describe("uiControlModel", () => {
  it("moves with arrows, skips disabled items and wraps", () => {
    const off = [false, true, false];
    expect(nextControlIndex("ArrowRight", 0, off)).toBe(2);
    expect(nextControlIndex("ArrowRight", 2, off)).toBe(0);
    expect(nextControlIndex("ArrowLeft", 0, off)).toBe(2);
    expect(nextControlIndex("Home", 2, off)).toBe(0);
    expect(nextControlIndex("End", 0, off)).toBe(2);
    expect(nextControlIndex("a", 0, off)).toBeNull();
    expect(nextControlIndex("ArrowDown", 0, off, "horizontal")).toBeNull();
    expect(nextControlIndex("ArrowRight", 0, off, "vertical")).toBeNull();
  });

  it("keeps the tab stop on an enabled item", () => {
    expect(rovingIndex(1, [false, true])).toBe(0);
    expect(rovingIndex(-1, [true, false])).toBe(1);
  });

  it("clamps slider percent", () => {
    expect(sliderPercent(5, 0, 10)).toBe(50);
    expect(sliderPercent(20, 0, 10)).toBe(100);
    expect(sliderPercent(1, 5, 5)).toBe(0);
  });
});

describe("React markup", () => {
  it("Checkbox: label, hint, size, indeterminate", () => {
    const html = renderToStaticMarkup(
      <Checkbox label="Remember" hint="Per folder" indeterminate size="sm" />,
    );
    expect(html).toContain("ui-toggle ui-checkbox ui-toggle-sm");
    expect(html).toContain("Remember");
    expect(html).toContain("Per folder");
    expect(html).toContain('data-indeterminate="true"');
    expect(html).toContain('aria-checked="mixed"');
  });

  it("Checkbox/Switch: disabledReason adds title and description", () => {
    for (const el of [
      <Checkbox key="c" label="X" disabled disabledReason="Sign in first" />,
      <Switch key="s" label="X" disabled disabledReason="Sign in first" />,
    ]) {
      const html = renderToStaticMarkup(el);
      expect(html).toContain('title="Sign in first"');
      expect(html).toContain("aria-describedby=");
      expect(html).toContain("ui-toggle-disabled");
      expect(html).toContain("hidden");
    }
  });

  it("Checkbox: reason is ignored while enabled", () => {
    const html = renderToStaticMarkup(
      <Checkbox label="X" disabledReason="nope" />,
    );
    expect(html).not.toContain("nope");
  });

  it("Switch: role=switch with track", () => {
    const html = renderToStaticMarkup(<Switch label="Auto" checked readOnly />);
    expect(html).toContain('role="switch"');
    expect(html).toContain("ui-switch-track");
    expect(html).toContain("checked");
  });

  it("Slider: readout, formatValue and hidden readout", () => {
    const base = { value: 5, min: 0, max: 10, onChange: () => {} };
    expect(renderToStaticMarkup(<Slider {...base} />)).toContain(">5</output>");
    expect(
      renderToStaticMarkup(<Slider {...base} formatValue={(v) => `${v}px`} />),
    ).toContain(">5px</output>");
    const hidden = renderToStaticMarkup(
      <Slider {...base} formatValue={null} />,
    );
    expect(hidden).not.toContain("<output");
    expect(hidden).toContain("--ui-slider-fill:50%");
    expect(hidden).toContain('type="range"');
  });

  it("RadioGroup: legend, orientation, checked and per-option disabled", () => {
    const html = renderToStaticMarkup(
      <RadioGroup
        legend="Mode"
        options={OPTS}
        value="c"
        onChange={() => {}}
        orientation="horizontal"
      />,
    );
    expect(html).toContain("<legend");
    expect(html).toContain("ui-radio-group-horizontal");
    expect(html).toMatch(/value="c"[^>]*checked|checked[^>]*value="c"/);
    expect(html).toContain("first");
    expect(html).toMatch(
      /<input[^>]*disabled[^>]*value="b"|value="b"[^>]*disabled/,
    );
  });

  it("SegmentedControl: radiogroup semantics, roving tabindex", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="View"
        options={[
          { value: "a", label: "A", icon: "list-unordered" },
          { value: "b", label: "B" },
        ]}
        value="b"
        onChange={() => {}}
      />,
    );
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-label="View"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain("ui-segmented-item-selected");
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
  });

  it("SegmentedControl: icon-only items keep an accessible name", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="View"
        iconOnly
        options={[{ value: "a", label: "List", icon: "list-unordered" }]}
        value="a"
        onChange={() => {}}
      />,
    );
    expect(html).toContain('aria-label="List"');
    expect(html).not.toContain("ui-segmented-label");
  });

  it("Tabs: tablist, selected tab, wired panel only when children given", () => {
    const tabs = [
      { value: "a", label: "A" },
      { value: "b", label: "B" },
    ];
    const withPanel = renderToStaticMarkup(
      <Tabs label="Sections" tabs={tabs} value="b" onChange={() => {}}>
        <p>Body</p>
      </Tabs>,
    );
    expect(withPanel).toContain('role="tablist"');
    expect(withPanel).toContain('aria-selected="true"');
    expect(withPanel).toContain('role="tabpanel"');
    expect(withPanel).toContain("aria-labelledby=");
    const bare = renderToStaticMarkup(
      <Tabs label="Sections" tabs={tabs} value="a" onChange={() => {}} />,
    );
    expect(bare).not.toContain("tabpanel");
  });
});

describe("React behaviour", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("Checkbox and Switch fire onChange", () => {
    const onCheck = jest.fn();
    const onSwitch = jest.fn();
    act(() =>
      root.render(
        <>
          <Checkbox label="C" onChange={(e) => onCheck(e.target.checked)} />
          <Switch label="S" onChange={(e) => onSwitch(e.target.checked)} />
        </>,
      ),
    );
    act(() =>
      container
        .querySelector<HTMLInputElement>("input[type=checkbox]:not([role])")!
        .click(),
    );
    act(() =>
      container.querySelector<HTMLInputElement>("[role=switch]")!.click(),
    );
    expect(onCheck).toHaveBeenCalledWith(true);
    expect(onSwitch).toHaveBeenCalledWith(true);
  });

  it("Checkbox sets the indeterminate property", () => {
    act(() => root.render(<Checkbox label="C" indeterminate readOnly />));
    expect(container.querySelector("input")!.indeterminate).toBe(true);
  });

  it("Slider reports numeric values", () => {
    const onChange = jest.fn();
    act(() =>
      root.render(<Slider value={2} min={0} max={10} onChange={onChange} />),
    );
    const input = container.querySelector("input")!;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    act(() => {
      setter.call(input, "7");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith(7);
  });

  function Controlled({ log }: { log: string[] }) {
    const [v, setV] = useState("a");
    const set = (next: string) => {
      log.push(next);
      setV(next);
    };
    return (
      <>
        <RadioGroup legend="R" options={OPTS} value={v} onChange={set} />
        <SegmentedControl label="S" options={OPTS} value={v} onChange={set} />
        <Tabs label="T" tabs={OPTS} value={v} onChange={set} />
      </>
    );
  }

  it("arrow keys move selection and skip disabled options", () => {
    const log: string[] = [];
    act(() => root.render(<Controlled log={log} />));

    const radio = container.querySelector("input[type=radio]")!;
    act(() => key(radio, "ArrowDown"));
    expect(log.pop()).toBe("c");

    const seg = container.querySelector("[role=radio]")!;
    act(() => key(seg, "ArrowRight"));
    expect(log.pop()).toBe("c");

    const tab = container.querySelector("[role=tab][aria-selected=true]")!;
    act(() => key(tab, "End"));
    expect(log.pop()).toBe("c");
  });

  it("clicking a segment or tab selects it", () => {
    const log: string[] = [];
    act(() => root.render(<Controlled log={log} />));
    act(() =>
      container.querySelectorAll<HTMLElement>("[role=radio]")[2].click(),
    );
    act(() => container.querySelectorAll<HTMLElement>("[role=tab]")[0].click());
    expect(log).toEqual(["c", "a"]);
  });
});

describe("DOM builders", () => {
  it("createCheckbox mirrors the React markup and reports changes", () => {
    const onChange = jest.fn();
    const root = createCheckbox({
      label: "Remember",
      hint: "Per folder",
      id: "cb",
      size: "sm",
      onChange,
    });
    expect(root.className).toBe("ui-toggle ui-checkbox ui-toggle-sm");
    expect(root.textContent).toContain("Per folder");
    document.body.appendChild(root);
    const input = toggleInput(root);
    expect(input.id).toBe("cb");
    expect(input.getAttribute("aria-describedby")).toBeTruthy();
    input.click();
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("createCheckbox indeterminate clears on change", () => {
    const root = createCheckbox({ label: "x", indeterminate: true });
    document.body.appendChild(root);
    const input = toggleInput(root);
    expect(input.indeterminate).toBe(true);
    expect(input.getAttribute("aria-checked")).toBe("mixed");
    input.click();
    expect(input.indeterminate).toBe(false);
    expect(input.getAttribute("aria-checked")).toBeNull();
  });

  it("disabledReason disables and explains", () => {
    for (const root of [
      createCheckbox({ label: "x", disabledReason: "Why not" }),
      createSwitch({ label: "x", disabledReason: "Why not" }),
      createRadio({ label: "x", value: "v", disabledReason: "Why not" }),
    ]) {
      expect(toggleInput(root).disabled).toBe(true);
      expect(root.title).toBe("Why not");
      const id = toggleInput(root).getAttribute("aria-describedby")!;
      expect(root.querySelector(`#${id}`)!.textContent).toBe("Why not");
      expect(root.className).toContain("ui-toggle-disabled");
    }
  });

  it("createSwitch uses role=switch", () => {
    const onChange = jest.fn();
    const root = createSwitch({ label: "Auto", checked: true, onChange });
    document.body.appendChild(root);
    const input = toggleInput(root);
    expect(input.getAttribute("role")).toBe("switch");
    expect(input.checked).toBe(true);
    input.click();
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it("createSlider shows the formatted value and reports numbers", () => {
    const onChange = jest.fn();
    const root = createSlider({
      value: 4,
      min: 0,
      max: 8,
      formatValue: (v) => `${v}x`,
      onChange,
    });
    expect(root.querySelector("output")!.textContent).toBe("4x");
    expect(root.style.getPropertyValue("--ui-slider-fill")).toBe("50%");
    const input = root.querySelector("input")!;
    input.value = "6";
    input.dispatchEvent(new Event("input"));
    expect(onChange).toHaveBeenCalledWith(6);
    expect(root.querySelector("output")!.textContent).toBe("6x");
    expect(
      createSlider({
        value: 1,
        min: 0,
        max: 2,
        formatValue: null,
      }).querySelector("output"),
    ).toBeNull();
  });

  it("createRadioGroup: arrow keys skip disabled options and report", () => {
    const onChange = jest.fn();
    const root = createRadioGroup({
      legend: "Mode",
      options: OPTS,
      value: "a",
      onChange,
    });
    document.body.appendChild(root);
    const inputs = root.querySelectorAll("input");
    expect(root.querySelector("legend")!.textContent).toBe("Mode");
    key(inputs[0], "ArrowDown");
    expect(onChange).toHaveBeenCalledWith("c");
    expect(inputs[2].checked).toBe(true);
    expect(document.activeElement).toBe(inputs[2]);
    root.remove();
  });

  it("createSegmentedControl: semantics, keys, click", () => {
    const onChange = jest.fn();
    const root = createSegmentedControl({
      label: "View",
      options: OPTS,
      value: "a",
      onChange,
    });
    document.body.appendChild(root);
    const items = root.querySelectorAll<HTMLButtonElement>("[role=radio]");
    expect(root.getAttribute("role")).toBe("radiogroup");
    expect(items[0].getAttribute("aria-checked")).toBe("true");
    expect(items[0].tabIndex).toBe(0);
    expect(items[2].tabIndex).toBe(-1);
    key(items[0], "ArrowRight");
    expect(onChange).toHaveBeenLastCalledWith("c");
    expect(items[2].getAttribute("aria-checked")).toBe("true");
    expect(items[2].tabIndex).toBe(0);
    expect(items[0].tabIndex).toBe(-1);
    items[0].click();
    expect(onChange).toHaveBeenLastCalledWith("a");
    root.remove();
  });

  it("createTabs: tablist, panels show for the selected tab only", () => {
    const onChange = jest.fn();
    const pa = document.createElement("div");
    const pc = document.createElement("div");
    const root = createTabs({
      label: "Sections",
      tabs: OPTS,
      value: "a",
      panels: { a: pa, c: pc },
      onChange,
    });
    document.body.appendChild(root);
    const tabs = root.querySelectorAll<HTMLButtonElement>("[role=tab]");
    expect(root.querySelector("[role=tablist]")).not.toBeNull();
    expect(pa.hidden).toBe(false);
    expect(pc.hidden).toBe(true);
    expect(tabs[0].getAttribute("aria-controls")).toBe(pa.id);
    expect(pa.getAttribute("aria-labelledby")).toBe(tabs[0].id);
    key(tabs[0], "ArrowRight");
    expect(onChange).toHaveBeenCalledWith("c");
    expect(pa.hidden).toBe(true);
    expect(pc.hidden).toBe(false);
    expect(tabs[2].getAttribute("aria-selected")).toBe("true");
    key(tabs[2], "ArrowDown");
    expect(onChange).toHaveBeenCalledTimes(1);
    root.remove();
  });
});
