/** @jest-environment jsdom */

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { NumberInput } from "../../../webview/components/Field";
import {
  numberInputAttrs,
  parseNumberText,
  validateNumberText,
} from "../../../webview/core/numberField";
import {
  createNumberInput,
  readNumberInput,
} from "../../../webview/core/uiDomFields";
import { DialogSystem } from "../../../webview/core/dialogSystem";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";

installDialogPolyfill();
(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("numberField helpers", () => {
  it("parses to null instead of NaN", () => {
    expect(parseNumberText("")).toBeNull();
    expect(parseNumberText("  ")).toBeNull();
    expect(parseNumberText("abc")).toBeNull();
    expect(parseNumberText("Infinity")).toBeNull();
    expect(parseNumberText(" 12 ")).toBe(12);
    expect(parseNumberText("-1.5")).toBe(-1.5);
  });

  it("validates range and whole numbers", () => {
    const rules = { min: 1, max: 50 };
    expect(validateNumberText("", rules)).toBeUndefined();
    expect(validateNumberText("10", rules)).toBeUndefined();
    expect(validateNumberText("51", rules)).toBe(
      "Enter a number between 1 and 50",
    );
    expect(validateNumberText("0", rules)).toBe(
      "Enter a number between 1 and 50",
    );
    expect(validateNumberText("2.5", { ...rules, integer: true })).toBe(
      "Enter a whole number between 1 and 50",
    );
    expect(validateNumberText("x", { min: 3 })).toBe(
      "Enter a number of 3 or more",
    );
    expect(validateNumberText("9", { max: 3 })).toBe(
      "Enter a number of 3 or less",
    );
  });

  it("picks the keyboard and step", () => {
    expect(numberInputAttrs({ integer: true })).toMatchObject({
      inputMode: "numeric",
      step: 1,
    });
    expect(numberInputAttrs({})).toMatchObject({
      inputMode: "decimal",
      step: "any",
    });
  });
});

describe("createNumberInput", () => {
  it("sets type, inputmode and bounds; empty reads as null", () => {
    const input = createNumberInput({
      min: 1,
      max: 9,
      integer: true,
      value: 3,
    });
    expect(input.type).toBe("number");
    expect(input.inputMode).toBe("numeric");
    expect(input.min).toBe("1");
    expect(input.max).toBe("9");
    expect(input.step).toBe("1");
    expect(readNumberInput(input)).toBe(3);
    input.value = "";
    expect(readNumberInput(input)).toBeNull();
    expect(createNumberInput({ value: null }).value).toBe("");
  });
});

describe("NumberInput (React)", () => {
  let container: HTMLElement;
  let root: Root;
  beforeEach(() => {
    document.body.innerHTML = "";
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => act(() => root.unmount()));

  function setValue(input: HTMLInputElement, v: string) {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    act(() => {
      setter.call(input, v);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  it("reports null for empty text, keeps the draft while focused, reverts on blur", () => {
    const seen: Array<number | null> = [];
    function Harness() {
      const [v, setV] = useState<number | null>(5);
      return (
        <NumberInput
          value={v}
          min={1}
          max={9}
          integer
          onValueChange={(n) => {
            seen.push(n);
            if (n !== null) setV(n);
          }}
        />
      );
    }
    act(() => root.render(<Harness />));
    const input = container.querySelector("input")!;
    expect(input.inputMode).toBe("numeric");
    setValue(input, "");
    expect(seen).toEqual([null]);
    expect(input.value).toBe("");
    setValue(input, "7");
    expect(seen).toEqual([null, 7]);
    setValue(input, "");
    act(() => {
      input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    expect(input.value).toBe("7");
  });
});

describe("DialogSystem.openForm number field", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  function open() {
    return DialogSystem.openForm({
      title: "Size",
      primary: "Apply",
      fields: [
        {
          name: "n",
          label: "Count",
          type: "number",
          integer: true,
          min: 1,
          max: 50,
          value: "5",
          hint: "1 to 50",
        },
      ],
    });
  }
  const input = () =>
    document.querySelector<HTMLInputElement>(".ui-dialog input")!;
  const primary = () =>
    document.querySelector<HTMLButtonElement>(".ui-button-primary")!;
  const type = (v: string) => {
    input().value = v;
    input().dispatchEvent(new Event("input", { bubbles: true }));
  };

  it("renders a number input with bounds and a numeric keyboard", () => {
    open();
    expect(input().type).toBe("number");
    expect(input().min).toBe("1");
    expect(input().max).toBe("50");
    expect(input().inputMode).toBe("numeric");
  });

  it("blocks out-of-range and fractional values with a message", () => {
    open();
    type("51");
    expect(primary().disabled).toBe(true);
    expect(document.querySelector(".ui-dialog-hint")?.textContent).toContain(
      "Enter a whole number between 1 and 50",
    );
    type("2.5");
    expect(primary().disabled).toBe(true);
    type("20");
    expect(primary().disabled).toBe(false);
  });

  it("an empty optional number is valid", () => {
    DialogSystem.openForm({
      title: "Size",
      fields: [{ name: "n", label: "Count", type: "number", min: 1 }],
    });
    expect(primary().disabled).toBe(false);
  });
});
