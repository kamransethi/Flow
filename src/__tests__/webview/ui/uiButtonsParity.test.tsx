/** @jest-environment jsdom */
import {
  PHOSPHOR_CHROME_ICONS,
  PHOSPHOR_VIEWBOX,
} from "../../../webview/icons/phosphorIcons";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "../../../webview/components/Button";
import { IconButton } from "../../../webview/components/IconButton";
import { Icon } from "../../../webview/components/Icon";
import { Badge, Chip } from "../../../webview/components/Badge";
import { Spinner } from "../../../webview/components/Spinner";
import {
  createBadge,
  createButton,
  createChip,
  createIcon,
  createIconButton,
  createSpinner,
} from "../../../webview/core/uiDomButtons";
import { GAP_ICONS } from "../../../webview/icons/gapIcons";
import type {
  BadgeVariant,
  ButtonVariant,
  ControlSize,
} from "../../../webview/core/uiButtonModel";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function renderReact(el: ReactElement): Element {
  const host = document.createElement("div");
  document.body.appendChild(host);
  act(() => createRoot(host).render(el));
  return host.firstElementChild as Element;
}

/** Order-independent structural description (tag, sorted attrs, children). */
function shape(node: Node): unknown {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  const el = node as Element;
  const attrs = Array.from(el.attributes)
    .map((a) => [
      a.name,
      a.name === "class" ? a.value.split(/\s+/).sort().join(" ") : a.value,
    ])
    .sort(([a], [b]) => String(a).localeCompare(String(b)));
  return {
    tag: el.tagName.toLowerCase(),
    attrs,
    children: Array.from(el.childNodes).map(shape),
  };
}

const VARIANTS: ButtonVariant[] = ["primary", "secondary", "ghost", "danger"];
const SIZES: ControlSize[] = ["sm", "md", "lg"];
const BADGES: BadgeVariant[] = [
  "neutral",
  "accent",
  "success",
  "warning",
  "danger",
];

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("Button parity", () => {
  it.each(VARIANTS.flatMap((v) => SIZES.map((s) => [v, s] as const)))(
    "%s/%s matches between React and DOM",
    (variant, size) => {
      const react = renderReact(
        <Button
          variant={variant}
          size={size}
          iconStart="add"
          iconEnd="chevron-down"
        >
          Save
        </Button>,
      );
      const dom = createButton({
        label: "Save",
        variant,
        size,
        iconStart: "add",
        iconEnd: "chevron-down",
      });
      expect(shape(dom)).toEqual(shape(react));
      expect(dom.className).toContain(`ui-button-${variant}`);
      expect(dom.className).toContain(`ui-button-${size}`);
      expect(dom.type).toBe("button");
    },
  );

  it("defaults to a secondary, md, type=button", () => {
    const dom = createButton({ label: "x" });
    expect(dom.className).toBe("ui-button ui-button-secondary ui-button-md");
    expect(dom.getAttribute("type")).toBe("button");
  });

  it("loading shows a spinner, disables and sets aria-busy, same in both", () => {
    const react = renderReact(
      <Button loading iconStart="add">
        Go
      </Button>,
    );
    const dom = createButton({ label: "Go", loading: true, iconStart: "add" });
    expect(shape(dom)).toEqual(shape(react));
    expect(dom.disabled).toBe(true);
    expect(dom.getAttribute("aria-busy")).toBe("true");
    expect(dom.querySelector(".ui-spinner")).not.toBeNull();
    expect(dom.querySelector(".codicon-add")).toBeNull();
  });

  it("disabledReason becomes title plus an aria-describedby hint", () => {
    const react = renderReact(
      <Button disabled disabledReason="Pick a file first">
        Open
      </Button>,
    );
    const dom = createButton({
      label: "Open",
      disabled: true,
      disabledReason: "Pick a file first",
    });
    for (const el of [react, dom]) {
      expect(el.getAttribute("title")).toBe("Pick a file first");
      const id = el.getAttribute("aria-describedby") as string;
      const hint = el.querySelector(`[id="${id}"]`);
      expect(hint?.textContent).toBe("Pick a file first");
      expect(hint?.hasAttribute("hidden")).toBe(true);
      expect((el as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it("ignores disabledReason when the button is enabled", () => {
    const dom = createButton({ label: "Open", disabledReason: "nope" });
    expect(dom.hasAttribute("title")).toBe(false);
    expect(dom.hasAttribute("aria-describedby")).toBe(false);
  });

  it("solid red exists only as an explicit danger modifier", () => {
    expect(
      createButton({ label: "Delete", variant: "danger" }).className,
    ).not.toContain("danger-solid");
    expect(
      createButton({ label: "Delete", variant: "danger", solid: true })
        .className,
    ).toContain("ui-button-danger-solid");
    expect(
      createButton({ label: "Go", variant: "primary", solid: true }).className,
    ).not.toContain("danger-solid");
    const react = renderReact(
      <Button variant="danger" solid>
        Delete
      </Button>,
    );
    expect(react.className).toContain("ui-button-danger-solid");
    expect(
      renderReact(
        <Button variant="primary" solid>
          Go
        </Button>,
      ).className,
    ).not.toContain("danger-solid");
  });

  it("fires onClick in DOM and React", () => {
    const onClick = jest.fn();
    const react = renderReact(<Button onClick={onClick}>x</Button>);
    const dom = createButton({ label: "x", onClick });
    (react as HTMLElement).click();
    dom.click();
    expect(onClick).toHaveBeenCalledTimes(2);
  });
});

describe("IconButton parity", () => {
  it.each(SIZES)("size %s, plain and danger", (size) => {
    for (const danger of [false, true]) {
      const react = renderReact(
        <IconButton icon="trash" label="Delete" size={size} danger={danger} />,
      );
      const dom = createIconButton({
        icon: "trash",
        label: "Delete",
        size,
        danger,
      });
      expect(shape(dom)).toEqual(shape(react));
      expect(dom.getAttribute("aria-label")).toBe("Delete");
      expect(dom.title).toBe("Delete");
      expect(dom.classList.contains("ui-icon-button-danger")).toBe(danger);
    }
  });

  it("toggle state reflects in aria-pressed and class", () => {
    for (const pressed of [true, false]) {
      const react = renderReact(
        <IconButton icon="bold" label="Bold" pressed={pressed} />,
      );
      const dom = createIconButton({ icon: "bold", label: "Bold", pressed });
      expect(shape(dom)).toEqual(shape(react));
      expect(dom.getAttribute("aria-pressed")).toBe(String(pressed));
      expect(dom.classList.contains("ui-icon-button-pressed")).toBe(pressed);
    }
    expect(
      createIconButton({ icon: "bold", label: "Bold" }).hasAttribute(
        "aria-pressed",
      ),
    ).toBe(false);
  });

  it("disabledReason wiring matches", () => {
    const react = renderReact(
      <IconButton
        icon="trash"
        label="Delete"
        disabled
        disabledReason="Read only"
      />,
    );
    const dom = createIconButton({
      icon: "trash",
      label: "Delete",
      disabled: true,
      disabledReason: "Read only",
    });
    expect(dom.title).toBe("Read only");
    expect(react.getAttribute("title")).toBe("Read only");
    expect(dom.getAttribute("aria-describedby")).toBeTruthy();
    expect(react.getAttribute("aria-describedby")).toBeTruthy();
  });
});

describe("Icon", () => {
  it.each([12, 14, 16, 20] as const)("codicon at %ipx", (size) => {
    const react = renderReact(<Icon name="search" size={size} />);
    const dom = createIcon("search", size);
    expect(shape(dom)).toEqual(shape(react));
    expect(dom.getAttribute("class")).toContain("codicon codicon-search");
    expect(dom.getAttribute("class")).toContain(`ui-icon-${size}`);
  });

  it.each(Object.keys(GAP_ICONS))(
    "gap icon %s renders as SVG in both",
    (name) => {
      const react = renderReact(<Icon name={name} size={16} />);
      const dom = createIcon(name, 16);
      expect(dom.tagName.toLowerCase()).toBe("svg");
      expect(dom.getAttribute("viewBox")).toBe(
        PHOSPHOR_CHROME_ICONS[name]
          ? PHOSPHOR_VIEWBOX
          : GAP_ICONS[name].viewBox,
      );
      expect(dom.getAttribute("aria-hidden")).toBe("true");
      expect(dom.innerHTML.length).toBeGreaterThan(0);
      expect(shape(dom)).toEqual(shape(react));
    },
  );

  it("documents the gap set", () => {
    expect(Object.keys(GAP_ICONS)).toEqual(
      expect.arrayContaining([
        "underline",
        "heading",
        "emoji",
        "plain-text",
        "table",
        "table-row-insert",
        "table-row-delete",
        "table-column-insert",
        "table-column-delete",
        "sort-az",
        "sort-za",
        "flow-logo",
        "git-branch",
      ]),
    );
  });
});

describe("Badge, Chip, Spinner parity", () => {
  it.each(BADGES)("badge %s", (variant) => {
    for (const size of ["sm", "md"] as const) {
      const react = renderReact(
        <Badge variant={variant} size={size}>
          New
        </Badge>,
      );
      const dom = createBadge("New", { variant, size });
      expect(shape(dom)).toEqual(shape(react));
      expect(dom.className).toContain(`ui-badge-${variant}`);
    }
  });

  it.each(BADGES)("chip %s, plain and removable", (variant) => {
    const react = renderReact(<Chip label="tag" variant={variant} />);
    expect(shape(createChip({ label: "tag", variant }))).toEqual(shape(react));

    const onRemove = jest.fn();
    const reactR = renderReact(
      <Chip label="tag" variant={variant} onRemove={onRemove} />,
    );
    const domR = createChip({ label: "tag", variant, onRemove });
    expect(shape(domR)).toEqual(shape(reactR));
    const btn = domR.querySelector("button") as HTMLButtonElement;
    expect(btn.getAttribute("aria-label")).toBe("Remove tag");
    expect(btn.querySelector(".codicon-close")).not.toBeNull();
    btn.click();
    (reactR.querySelector("button") as HTMLButtonElement).click();
    expect(onRemove).toHaveBeenCalledTimes(2);
  });

  it.each(SIZES)("spinner %s", (size) => {
    const react = renderReact(<Spinner size={size} />);
    const dom = createSpinner({ size });
    expect(shape(dom)).toEqual(shape(react));
    expect(dom.getAttribute("role")).toBe("status");
    expect(dom.getAttribute("aria-label")).toBe("Loading");
  });
});
