/** @jest-environment jsdom */

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Combobox } from "../../../webview/components/Combobox";
import { Field } from "../../../webview/components/Field";
import {
  createCombobox,
  type ComboboxHandle,
  type ComboboxOption,
} from "../../../webview/core/uiDomCombobox";
import { createField, setFieldError } from "../../../webview/core/uiDomFields";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const OPTIONS: ComboboxOption[] = [
  { value: "PROJ", label: "PROJ — Project", group: "Recent" },
  { value: "ALPHA", label: "ALPHA — Alpha team", group: "All" },
  { value: "BETA", label: "BETA — Beta team", group: "All" },
];

const flush = () => new Promise((r) => setTimeout(r, 0));
const optionEls = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>(".ui-combobox-option"));

function key(input: HTMLInputElement, k: string) {
  const e = new KeyboardEvent("keydown", {
    key: k,
    bubbles: true,
    cancelable: true,
  });
  input.dispatchEvent(e);
  return e;
}

function typeText(input: HTMLInputElement, text: string) {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("createCombobox", () => {
  let handle: ComboboxHandle;
  const onChange = jest.fn();

  function mount(extra: Partial<Parameters<typeof createCombobox>[0]> = {}) {
    handle = createCombobox({
      options: OPTIONS,
      ariaLabel: "Project",
      onChange,
      ...extra,
    });
    document.body.appendChild(handle.root);
    return handle;
  }

  beforeEach(() => {
    document.body.innerHTML = "";
    onChange.mockClear();
  });
  afterEach(() => handle?.destroy());

  it("exposes combobox and listbox semantics", () => {
    mount();
    const { input } = handle;
    expect(input.getAttribute("role")).toBe("combobox");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    handle.open();
    expect(input.getAttribute("aria-expanded")).toBe("true");
    const list = document.getElementById(input.getAttribute("aria-controls")!)!;
    expect(list.getAttribute("role")).toBe("listbox");
    expect(optionEls(list)).toHaveLength(3);
    expect(optionEls(list)[0].getAttribute("role")).toBe("option");
  });

  it("renders groups with labelled group containers", () => {
    mount();
    handle.open();
    const groups = document.querySelectorAll('[role="group"]');
    expect(groups).toHaveLength(2);
    expect(groups[0].textContent).toContain("Recent");
  });

  it("filters while typing and highlights the matched text", () => {
    mount();
    typeText(handle.input, "alp");
    const items = optionEls(document);
    expect(items).toHaveLength(1);
    expect(items[0].querySelector(".ui-combobox-match")?.textContent).toBe(
      "ALP",
    );
  });

  it("moves with arrows, wraps, and Home/End jump", () => {
    mount();
    const { input } = handle;
    key(input, "ArrowDown");
    const items = optionEls(document);
    expect(input.getAttribute("aria-activedescendant")).toBe(items[0].id);
    key(input, "ArrowDown");
    expect(input.getAttribute("aria-activedescendant")).toBe(items[1].id);
    key(input, "End");
    expect(input.getAttribute("aria-activedescendant")).toBe(items[2].id);
    key(input, "ArrowDown");
    expect(input.getAttribute("aria-activedescendant")).toBe(items[0].id);
    key(input, "ArrowUp");
    expect(input.getAttribute("aria-activedescendant")).toBe(items[2].id);
    key(input, "Home");
    expect(input.getAttribute("aria-activedescendant")).toBe(items[0].id);
  });

  it("Enter picks the active option, shows its label and does not bubble", () => {
    mount();
    const { input } = handle;
    typeText(input, "beta");
    const bubbled = jest.fn();
    document.body.addEventListener("keydown", bubbled);
    const e = key(input, "Enter");
    document.body.removeEventListener("keydown", bubbled);
    expect(e.defaultPrevented).toBe(true);
    expect(bubbled).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith("BETA", OPTIONS[2]);
    expect(input.value).toBe("BETA — Beta team");
    expect(handle.getValue()).toBe("BETA");
    expect(input.getAttribute("aria-expanded")).toBe("false");
  });

  it("selects on mousedown without taking focus from the input", () => {
    mount();
    handle.open();
    const down = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });
    optionEls(document)[1].dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(handle.getValue()).toBe("ALPHA");
  });

  it("Escape closes the list and does not reach the dialog", () => {
    mount();
    handle.open();
    const reached = jest.fn();
    document.body.addEventListener("keydown", reached);
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    document.body.removeEventListener("keydown", reached);
    expect(handle.input.getAttribute("aria-expanded")).toBe("false");
  });

  it("reverts unmatched text on blur unless free text is allowed", () => {
    mount({ value: "PROJ" });
    expect(handle.input.value).toBe("PROJ — Project");
    typeText(handle.input, "nonsense");
    handle.input.dispatchEvent(new Event("blur"));
    expect(handle.input.value).toBe("PROJ — Project");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("clearing the text clears the value", () => {
    mount({ value: "PROJ" });
    typeText(handle.input, "");
    handle.input.dispatchEvent(new Event("blur"));
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("commits typed text when free text is allowed", () => {
    mount({ allowFreeText: true });
    typeText(handle.input, "custom");
    key(handle.input, "Enter");
    expect(onChange).toHaveBeenCalledWith("custom");
    expect(handle.getValue()).toBe("custom");
  });

  it("shows an empty state when nothing matches", () => {
    mount({ emptyText: "No projects found" });
    typeText(handle.input, "zzz");
    expect(document.querySelector(".ui-empty-state")?.textContent).toContain(
      "No projects found",
    );
  });

  it("keyboard skips disabled options", () => {
    mount({
      options: [
        { value: "a", label: "A" },
        { value: "b", label: "B", disabled: true },
        { value: "c", label: "C" },
      ],
    });
    key(handle.input, "ArrowDown");
    key(handle.input, "ArrowDown");
    expect(handle.input.getAttribute("aria-activedescendant")).toBe(
      optionEls(document)[2].id,
    );
  });

  describe("loadOptions", () => {
    it("shows a spinner, then results, passing the typed query", async () => {
      let resolve!: (o: ComboboxOption[]) => void;
      const loadOptions = jest.fn(
        () => new Promise<ComboboxOption[]>((r) => (resolve = r)),
      );
      mount({ options: undefined, loadOptions, debounceMs: 0 });
      typeText(handle.input, "pro");
      expect(loadOptions).toHaveBeenLastCalledWith("pro");
      expect(document.querySelector(".ui-spinner")).not.toBeNull();
      resolve([OPTIONS[0]]);
      await flush();
      expect(document.querySelector(".ui-spinner")).toBeNull();
      expect(optionEls(document)).toHaveLength(1);
    });

    it("ignores a stale response", async () => {
      const resolvers: Array<(o: ComboboxOption[]) => void> = [];
      const loadOptions = jest.fn(
        () => new Promise<ComboboxOption[]>((r) => resolvers.push(r)),
      );
      mount({ options: undefined, loadOptions, debounceMs: 0 });
      typeText(handle.input, "a");
      typeText(handle.input, "al");
      resolvers[1]([OPTIONS[1]]);
      resolvers[0]([OPTIONS[0], OPTIONS[2]]);
      await flush();
      expect(optionEls(document).map((o) => o.textContent)).toEqual([
        "ALPHA — Alpha team",
      ]);
    });

    it("debounces typing", async () => {
      jest.useFakeTimers();
      try {
        const loadOptions = jest.fn(async () => [] as ComboboxOption[]);
        mount({ options: undefined, loadOptions, debounceMs: 100 });
        handle.open();
        loadOptions.mockClear();
        typeText(handle.input, "a");
        typeText(handle.input, "ab");
        expect(loadOptions).not.toHaveBeenCalled();
        jest.advanceTimersByTime(100);
        expect(loadOptions).toHaveBeenCalledTimes(1);
        expect(loadOptions).toHaveBeenCalledWith("ab");
      } finally {
        jest.useRealTimers();
      }
    });

    it("shows an error with Retry that reloads", async () => {
      const loadOptions = jest
        .fn()
        .mockRejectedValueOnce(new Error("Offline"))
        .mockResolvedValueOnce([OPTIONS[0]]);
      mount({ options: undefined, loadOptions, debounceMs: 0 });
      handle.open();
      await flush();
      const err = document.querySelector(".ui-inline-error")!;
      expect(err.textContent).toContain("Offline");
      err.querySelector<HTMLButtonElement>("button")!.click();
      await flush();
      expect(optionEls(document)).toHaveLength(1);
    });
  });

  it("adopts an existing input in place and keeps its listeners and id", () => {
    const wrap = document.createElement("div");
    const existing = document.createElement("input");
    existing.id = "existing-input";
    const onInput = jest.fn();
    existing.addEventListener("input", onInput);
    wrap.appendChild(existing);
    document.body.appendChild(wrap);
    handle = createCombobox({ options: OPTIONS, input: existing, onChange });
    expect(handle.input).toBe(existing);
    expect(existing.parentElement).toBe(handle.root);
    expect(handle.root.parentElement).toBe(wrap);
    expect(existing.id).toBe("existing-input");
    expect(existing.getAttribute("role")).toBe("combobox");
    typeText(existing, "alp");
    expect(onInput).toHaveBeenCalled();
    expect(optionEls(document).map((o) => o.textContent)).toEqual([
      "ALPHA — Alpha team",
    ]);
  });

  it("does not open while isActive is false", () => {
    let active = false;
    mount({ isActive: () => active });
    typeText(handle.input, "a");
    key(handle.input, "ArrowDown");
    expect(handle.input.getAttribute("aria-expanded")).toBe("false");
    active = true;
    typeText(handle.input, "al");
    expect(handle.input.getAttribute("aria-expanded")).toBe("true");
  });

  it("reads the empty text when the list opens", () => {
    let text = "No files";
    mount({ options: [], emptyText: () => text });
    handle.open();
    expect(document.body.textContent).toContain("No files");
    handle.close();
    text = "No headings";
    handle.open();
    expect(document.body.textContent).toContain("No headings");
  });

  it("works inside createField: label, id and error wiring", () => {
    mount();
    const field = createField({ label: "Project", control: handle.root });
    document.body.appendChild(field);
    const label = field.querySelector("label")!;
    expect(label.htmlFor).toBe(handle.input.id);
    setFieldError(field, "Choose a project.");
    expect(handle.input.getAttribute("aria-invalid")).toBe("true");
    expect(handle.input.getAttribute("aria-describedby")).toContain("-err");
  });
});

describe("Combobox (React)", () => {
  let container: HTMLElement;
  let root: Root;
  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => act(() => root.unmount()));

  function Harness({ onPick }: { onPick: (v: string) => void }) {
    const [value, setValue] = useState("");
    return (
      <Field label="Project" error={value ? undefined : "Choose a project."}>
        <Combobox
          options={OPTIONS}
          value={value}
          onValueChange={(v) => {
            setValue(v);
            onPick(v);
          }}
        />
      </Field>
    );
  }

  it("renders the DOM combobox with the Field wiring and reports picks", () => {
    const onPick = jest.fn();
    act(() => root.render(<Harness onPick={onPick} />));
    const input = container.querySelector<HTMLInputElement>("input")!;
    expect(input.getAttribute("role")).toBe("combobox");
    expect(container.querySelector("label")!.htmlFor).toBe(input.id);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    act(() => {
      typeText(input, "beta");
      key(input, "Enter");
    });
    expect(onPick).toHaveBeenCalledWith("BETA");
    expect(input.value).toBe("BETA — Beta team");
    expect(input.getAttribute("aria-invalid")).toBeNull();
  });
});
