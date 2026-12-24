/** @jest-environment jsdom */
import {
  renderBrokenLinks,
  setBrokenLinksReport,
} from "../../../webview/features/brokenLinksSection";
import type { BrokenLinkEntry } from "../../../shared/payloads/linkHealthPayloads";
import { listIssuesSections } from "../../../webview/core/issuesSections";
import { MessageType } from "../../../shared/messageTypes";

const entry = (
  sourcePath: string,
  rawTarget: string,
  lineNumber: number,
  reason?: BrokenLinkEntry["reason"],
): BrokenLinkEntry => ({
  sourcePath,
  rawTarget,
  lineNumber,
  context: "",
  reason,
});

describe("renderBrokenLinks", () => {
  let container: HTMLElement;
  beforeEach(() => {
    container = document.createElement("div");
  });

  it("says the links are not checked yet before the first report", () => {
    const count = renderBrokenLinks(container, null, jest.fn());

    expect(count).toBeNull();
    expect(container.querySelector(".ui-empty-state-title")?.textContent).toBe(
      "Links not checked yet",
    );
  });

  it("uses the shared empty state when this note has no link problems", () => {
    const count = renderBrokenLinks(
      container,
      { entries: [], ambiguous: [] },
      jest.fn(),
    );

    expect(count).toBe(0);
    expect(container.querySelector(".ui-empty-state-title")?.textContent).toBe(
      "No broken links in this note",
    );
  });

  it("offers Open Link health as a secondary action that asks the host to show it", () => {
    const postMessage = jest.fn();
    Object.defineProperty(window, "vscode", {
      value: { postMessage },
      writable: true,
      configurable: true,
    });
    renderBrokenLinks(container, { entries: [], ambiguous: [] }, jest.fn());

    const button = container.querySelector<HTMLButtonElement>(
      ".ui-empty-state-action button",
    );
    expect(button?.textContent).toBe("Open Link health");
    expect(button?.className).toContain("ui-button-secondary");
    button?.click();
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.RUN_HOST_COMMAND,
      command: "flow.fixBrokenLinks",
    });
  });

  it("has no Open Link health action before the first report", () => {
    renderBrokenLinks(container, null, jest.fn());
    expect(container.querySelector(".ui-empty-state-action")).toBeNull();
  });

  it("groups entries by source file into collapsible groups with counts", () => {
    const count = renderBrokenLinks(
      container,
      {
        entries: [
          entry("docs/a.md", "./missing1.md", 12),
          entry("docs/a.md", "./missing2.md", 5),
          entry("docs/b.md", "./missing3.pdf", 3),
        ],
        ambiguous: [],
      },
      jest.fn(),
    );

    expect(count).toBe(3);
    expect(
      Array.from(container.querySelectorAll(".ui-issues-group-file")).map(
        (el) => el.textContent,
      ),
    ).toEqual(["docs/a.md", "docs/b.md"]);
    expect(
      Array.from(
        container.querySelectorAll(".ui-issues-group-summary .ui-badge"),
      ).map((el) => el.textContent),
    ).toEqual(["2", "1"]);
    // Within a file, rows follow line order.
    expect(
      Array.from(
        container.querySelectorAll(
          ".ui-issues-group:first-child .ui-list-row-meta",
        ),
      ).map((el) => el.textContent),
    ).toEqual(["L5", "L12"]);
  });

  it("opens the only group, and collapses groups when there are several", () => {
    renderBrokenLinks(
      container,
      { entries: [entry("a.md", "x.md", 1)], ambiguous: [] },
      jest.fn(),
    );
    expect(
      container.querySelector<HTMLDetailsElement>(".ui-issues-group")!.open,
    ).toBe(true);

    renderBrokenLinks(
      container,
      {
        entries: [entry("a.md", "x.md", 1), entry("b.md", "y.md", 1)],
        ambiguous: [],
      },
      jest.fn(),
    );
    expect(
      Array.from(
        container.querySelectorAll<HTMLDetailsElement>(".ui-issues-group"),
      ).every((group) => !group.open),
    ).toBe(true);
  });

  it("jumps to the source file and line when a row is selected", () => {
    const onJump = jest.fn();
    renderBrokenLinks(
      container,
      { entries: [entry("docs/a.md", "./missing.md", 9)], ambiguous: [] },
      onJump,
    );

    container.querySelector<HTMLButtonElement>(".ui-list-row")!.click();

    expect(onJump).toHaveBeenCalledWith("docs/a.md", 9);
  });

  it("says why each link is broken", () => {
    renderBrokenLinks(
      container,
      {
        entries: [
          entry("a.md", "img/gone.png", 1, "missing-file"),
          entry("a.md", "guide.md#nope", 2, "missing-heading"),
          entry("a.md", "nowhere", 3, "unresolved-wikilink"),
        ],
        ambiguous: [],
      },
      jest.fn(),
    );

    expect(
      Array.from(container.querySelectorAll(".ui-list-row-secondary")).map(
        (el) => el.textContent,
      ),
    ).toEqual(["File not found", "Heading not found", "No such note"]);
  });

  it("lists ambiguous wikilinks as warnings with their candidates", () => {
    const onJump = jest.fn();
    const count = renderBrokenLinks(
      container,
      {
        entries: [],
        ambiguous: [
          {
            sourcePath: "docs/guide.md",
            rawTarget: "readme",
            lineNumber: 4,
            candidates: ["api/readme.md", "docs/readme.md"],
          },
        ],
      },
      onJump,
    );

    expect(count).toBe(1);
    const warning = container.querySelector(".ui-issues-ambiguous")!;
    expect(warning.textContent).toContain("[[readme]]");
    expect(warning.textContent).toContain("api/readme.md, docs/readme.md");
    expect(warning.querySelector(".ui-badge-warning")).not.toBeNull();
    warning.querySelector<HTMLButtonElement>(".ui-list-row")!.click();
    expect(onJump).toHaveBeenCalledWith("docs/guide.md", 4);
  });
});

describe("broken links section", () => {
  it("registers once as the first Issues section", () => {
    const section = listIssuesSections().find((s) => s.id === "broken-links");

    expect(section).toMatchObject({
      title: "Broken links in this note",
      order: 10,
    });
  });

  it("redraws and reports its count when a new report arrives", () => {
    const section = listIssuesSections().find((s) => s.id === "broken-links")!;
    const container = document.createElement("div");
    const counts: Array<number | null> = [];
    const onJump = jest.fn();

    const instance = section.mount(container, {
      getEditor: () => null,
      setCount: (n) => counts.push(n),
    });
    setBrokenLinksReport(
      { entries: [entry("a.md", "x.md", 2)], ambiguous: [] },
      onJump,
    );
    container.querySelector<HTMLButtonElement>(".ui-list-row")!.click();
    instance.dispose();
    setBrokenLinksReport({ entries: [], ambiguous: [] }, onJump);

    expect(counts[counts.length - 1]).toBe(1);
    expect(onJump).toHaveBeenCalledWith("a.md", 2);
    // A disposed section no longer redraws.
    expect(container.children).toHaveLength(0);
  });
});
