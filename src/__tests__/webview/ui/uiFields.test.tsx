/** @jest-environment jsdom */

import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  Field,
  Input,
  Select,
  Textarea,
} from "../../../webview/components/Field";
import {
  createField,
  createInput,
  createSelect,
  createTextarea,
  setFieldError,
} from "../../../webview/core/uiDomFields";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLElement;
let root: Root;

function render(ui: ReactElement): HTMLElement {
  act(() => root.render(ui));
  return container;
}

/** Ids differ between React (useId) and DOM builders; attribute order is irrelevant. */
function normalize(node: Element): string {
  const clone = node.cloneNode(true) as Element;
  for (const el of [clone, ...Array.from(clone.querySelectorAll("*"))]) {
    for (const name of el.getAttributeNames().sort()) {
      const value = el.getAttribute(name)!;
      el.removeAttribute(name);
      const isRef = [
        "id",
        "for",
        "aria-describedby",
        "data-control-id",
      ].includes(name);
      if (name !== "data-control-id")
        el.setAttribute(name, isRef ? "X" : value);
    }
  }
  return clone.outerHTML;
}

beforeEach(() => {
  document.body.innerHTML = "";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));

describe("controls (React)", () => {
  it.each([
    ["sm", "ui-input ui-input-sm"],
    ["md", "ui-input ui-input-md"],
    ["lg", "ui-input ui-input-lg"],
  ] as const)("Input size %s", (size, cls) => {
    render(<Input size={size} />);
    expect(container.querySelector("input")?.className).toBe(cls);
  });

  it("Input defaults to md and marks invalid", () => {
    render(<Input invalid />);
    const input = container.querySelector("input")!;
    expect(input.className).toBe("ui-input ui-input-md ui-input-invalid");
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("disabledReason disables and sets the tooltip", () => {
    render(<Input disabledReason="Sign in first" />);
    const input = container.querySelector("input")!;
    expect(input.disabled).toBe(true);
    expect(input.title).toBe("Sign in first");
  });

  it("Select renders options; Textarea has no size modifier", () => {
    render(
      <>
        <Select
          options={[
            { value: "a", label: "A" },
            { value: "b", label: "B" },
          ]}
        />
        <Textarea />
      </>,
    );
    expect(container.querySelectorAll("option")).toHaveLength(2);
    expect(container.querySelector("select")?.className).toBe(
      "ui-select ui-select-md",
    );
    expect(container.querySelector("textarea")?.className).toBe("ui-textarea");
  });
});

describe("Field (React)", () => {
  it("wires label, description and error to the control", () => {
    render(
      <Field
        label="Name"
        description="Shown in the list"
        error="Required"
        required
      >
        <Input />
      </Field>,
    );
    const input = container.querySelector("input")!;
    const label = container.querySelector("label")!;
    expect(label.htmlFor).toBe(input.id);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-required")).toBe("true");
    const desc = container.querySelector(".ui-field-description")!;
    const err = container.querySelector(".ui-field-error")!;
    expect(input.getAttribute("aria-describedby")).toBe(`${desc.id} ${err.id}`);
    expect(err.getAttribute("role")).toBe("alert");
    expect(container.querySelector(".ui-field-invalid")).not.toBeNull();
  });

  it("has no error or aria-invalid when valid", () => {
    render(
      <Field label="Name">
        <Input />
      </Field>,
    );
    const input = container.querySelector("input")!;
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    expect(input.hasAttribute("aria-describedby")).toBe(false);
    expect(container.querySelector(".ui-field-error")).toBeNull();
  });
});

describe("DOM builders", () => {
  it("createInput honours size, invalid and disabledReason", () => {
    const input = createInput({
      size: "lg",
      invalid: true,
      disabledReason: "No",
    });
    expect(input.className).toBe("ui-input ui-input-lg ui-input-invalid");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.disabled).toBe(true);
    expect(input.title).toBe("No");
  });

  it("createField wires label, description and error", () => {
    const control = createInput();
    const field = createField({
      label: "Name",
      control,
      description: "Hint",
      error: "Bad",
      required: true,
    });
    const label = field.querySelector("label")!;
    expect(label.htmlFor).toBe(control.id);
    expect(control.getAttribute("aria-describedby")).toBe(
      `${control.id}-desc ${control.id}-err`,
    );
    expect(control.getAttribute("aria-invalid")).toBe("true");
    expect(field.querySelector(".ui-field-error")?.getAttribute("role")).toBe(
      "alert",
    );
  });

  it("setFieldError sets and clears the error", () => {
    const control = createInput();
    const field = createField({ label: "Name", control, description: "Hint" });
    setFieldError(field, "Too long");
    expect(field.classList.contains("ui-field-invalid")).toBe(true);
    expect(control.classList.contains("ui-input-invalid")).toBe(true);
    expect(field.querySelector(".ui-field-error")?.textContent).toBe(
      "Too long",
    );
    setFieldError(field, "Still bad");
    expect(field.querySelectorAll(".ui-field-error")).toHaveLength(1);
    setFieldError(field);
    expect(field.querySelector(".ui-field-error")).toBeNull();
    expect(control.hasAttribute("aria-invalid")).toBe(false);
    expect(control.getAttribute("aria-describedby")).toBe(`${control.id}-desc`);
  });
});

describe("React / DOM parity", () => {
  it("Input, Select and Textarea", () => {
    const opts = [{ value: "a", label: "A" }];
    render(
      <>
        <Input size="sm" invalid disabledReason="No" />
        <Select options={opts} size="lg" />
        <Textarea invalid rows={5} />
      </>,
    );
    const dom = [
      createInput({ size: "sm", invalid: true, disabledReason: "No" }),
      createSelect({ options: opts, size: "lg" }),
      createTextarea({ invalid: true, rows: 5 }),
    ];
    const react = Array.from(container.children);
    react.forEach((r, i) => {
      expect(r.className).toBe(dom[i].className);
      expect(r.getAttributeNames().sort()).toEqual(
        dom[i].getAttributeNames().sort(),
      );
    });
    expect(react[1].innerHTML).toBe(dom[1].innerHTML);
  });

  it("Field with description and error", () => {
    render(
      <Field label="Name" description="Hint" error="Bad" required>
        <Input />
      </Field>,
    );
    const dom = createField({
      label: "Name",
      description: "Hint",
      error: "Bad",
      required: true,
      control: createInput(),
    });
    expect(normalize(dom)).toBe(normalize(container.firstElementChild!));
  });
});
