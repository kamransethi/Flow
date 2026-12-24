/**
 * @jest-environment jsdom
 */
import {
  isLinkPopoverOpen,
  markdownFromWikilink,
  removeLinkPopover,
  showLinkPopover,
  wikilinkFromMarkdown,
} from "../../../webview/features/linkPopover";

jest.mock("../../../webview/core/linkDialog", () => ({
  showLinkDialog: jest.fn(),
}));

const open = (onEdit: (() => void) | null = () => {}) => {
  const anchor = document.createElement("a");
  document.body.appendChild(anchor);
  const onNavigate = jest.fn();
  showLinkPopover({
    label: "Example",
    onNavigate,
    onEdit,
    copyText: "https://example.com",
    anchorEl: anchor,
  });
  return { anchor, onNavigate };
};

afterEach(() => {
  removeLinkPopover();
  document.body.innerHTML = "";
});

describe("showLinkPopover", () => {
  it("renders Open, Edit and Copy as ghost buttons (spec 139)", () => {
    open();
    const pop = document.getElementById("link-popover")!;
    expect(pop.classList.contains("ui-popover")).toBe(true);
    expect(pop.querySelectorAll(".ui-button-primary")).toHaveLength(0);
    const labels = Array.from(pop.querySelectorAll("button")).map(
      (b) => b.textContent,
    );
    expect(labels).toEqual(["Open", "Edit", "Copy"]);
  });

  it("omits Edit when there is no edit action", () => {
    open(null);
    const labels = Array.from(
      document.querySelectorAll("#link-popover button"),
    ).map((b) => b.textContent);
    expect(labels).toEqual(["Open", "Copy"]);
  });

  it("closes on Escape", () => {
    open();
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(isLinkPopoverOpen()).toBe(false);
  });

  it("closes on a press outside, not on a press inside", () => {
    open();
    document
      .getElementById("link-popover")!
      .dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    expect(isLinkPopoverOpen()).toBe(true);
    document.body.dispatchEvent(
      new MouseEvent("pointerdown", { bubbles: true }),
    );
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(isLinkPopoverOpen()).toBe(false);
  });

  it("runs onNavigate and closes when Open is clicked", () => {
    const { onNavigate } = open();
    (
      document.querySelector("#link-popover button") as HTMLButtonElement
    ).click();
    expect(onNavigate).toHaveBeenCalled();
    expect(isLinkPopoverOpen()).toBe(false);
  });

  it("converts between Markdown links and wikilinks preserving labels and fragments", () => {
    expect(
      wikilinkFromMarkdown("./notes/Guide.md#Install", "the guide"),
    ).toEqual({
      identifier: "notes/Guide#Install",
      alias: "the guide",
    });
    expect(wikilinkFromMarkdown("https://example.com/a.md", "x")).toBeNull();
    expect(markdownFromWikilink("notes/Guide#Install", "the guide")).toEqual({
      href: "notes/Guide.md#Install",
      text: "the guide",
    });
  });
});
