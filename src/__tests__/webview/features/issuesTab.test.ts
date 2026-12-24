/** @jest-environment jsdom */
import {
  clearIssuesSectionsForTest,
  listIssuesSections,
  registerIssuesSection,
  type IssuesSectionContext,
} from "../../../webview/core/issuesSections";
import { listInspectorTabs } from "../../../webview/core/inspectorTabs";
import { mountIssuesTab } from "../../../webview/features/issuesTab";

jest.mock("../../../webview/core/inspectorHost", () => ({
  openInspector: jest.fn(),
}));

interface FakeSection {
  ctx?: IssuesSectionContext;
  recheck: jest.Mock;
  refresh: jest.Mock;
  dispose: jest.Mock;
}

function registerFake(id: string, title: string, order: number): FakeSection {
  const fake: FakeSection = {
    recheck: jest.fn(),
    refresh: jest.fn(),
    dispose: jest.fn(),
  };
  registerIssuesSection({
    id,
    title,
    order,
    mount(container, ctx) {
      fake.ctx = ctx;
      container.textContent = `${title} content`;
      return fake;
    },
  });
  return fake;
}

describe("Issues tab", () => {
  const originalSections = listIssuesSections();
  let container: HTMLElement;

  beforeEach(() => {
    clearIssuesSectionsForTest();
    container = document.createElement("div");
    document.body.replaceChildren(container);
  });

  afterAll(() => {
    clearIssuesSectionsForTest();
    originalSections.forEach(registerIssuesSection);
  });

  it("registers itself as the Issues tab with the warning icon at order 40", () => {
    const tab = listInspectorTabs().find((t) => t.id === "issues");

    expect(tab).toMatchObject({ label: "Issues", icon: "warning", order: 40 });
  });

  it("lays sections out in order with a title each", () => {
    registerFake("b", "Second", 20);
    registerFake("a", "First", 10);

    mountIssuesTab(container, () => null);

    expect(
      Array.from(container.querySelectorAll(".ui-issues-section h3")).map(
        (h) => h.textContent,
      ),
    ).toEqual(["First", "Second"]);
  });

  it("shows a count badge only for sections with findings", () => {
    const first = registerFake("a", "First", 10);
    const second = registerFake("b", "Second", 20);
    mountIssuesTab(container, () => null);

    first.ctx!.setCount(3);
    second.ctx!.setCount(0);

    const badges = container.querySelectorAll<HTMLElement>(
      ".ui-issues-section .ui-badge",
    );
    expect(badges[0].hidden).toBe(false);
    expect(badges[0].textContent).toBe("3");
    expect(badges[1].hidden).toBe(true);
  });

  it("says No issues found once every section reports zero", () => {
    const first = registerFake("a", "First", 10);
    const second = registerFake("b", "Second", 20);
    mountIssuesTab(container, () => null);
    const empty = container.querySelector<HTMLElement>(".ui-empty-state")!;
    const body = container.querySelector<HTMLElement>(".ui-issues-body")!;
    expect(empty.hidden).toBe(true);

    first.ctx!.setCount(0);
    expect(empty.hidden).toBe(true);
    second.ctx!.setCount(0);

    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toContain("No issues found");
    expect(body.hidden).toBe(true);

    second.ctx!.setCount(2);
    expect(empty.hidden).toBe(true);
    expect(body.hidden).toBe(false);
  });

  it("never claims there are no issues while a section is unknown", () => {
    const first = registerFake("a", "First", 10);
    registerFake("b", "Second", 20);
    mountIssuesTab(container, () => null);

    first.ctx!.setCount(0);

    expect(
      container.querySelector<HTMLElement>(".ui-empty-state")!.hidden,
    ).toBe(true);
  });

  it("Check again re-checks every section, falling back to refresh", () => {
    const first = registerFake("a", "First", 10);
    const second = registerFake("b", "Second", 20);
    second.recheck = undefined as unknown as jest.Mock;
    mountIssuesTab(container, () => null);

    container
      .querySelector<HTMLButtonElement>(".ui-issues-toolbar button")!
      .click();

    expect(first.recheck).toHaveBeenCalledTimes(1);
    expect(second.refresh).toHaveBeenCalledTimes(1);
  });

  it("forwards refresh and disposes every section", () => {
    const first = registerFake("a", "First", 10);
    const tab = mountIssuesTab(container, () => null);

    tab.refresh();
    tab.dispose();

    expect(first.refresh).toHaveBeenCalledTimes(1);
    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(container.children).toHaveLength(0);
  });

  it("hands each section the editor getter", () => {
    const first = registerFake("a", "First", 10);
    const editor = {} as never;
    mountIssuesTab(container, () => editor);

    expect(first.ctx!.getEditor()).toBe(editor);
  });
});
