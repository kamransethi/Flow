/**
 * @jest-environment jsdom
 */

import { MessageType } from "../../../shared/messageTypes";
import {
  InspectorStore,
  LINKS_REQUEST_TIMEOUT_MS,
  setCurrentInspectorStore,
  type NavigationReferenceItem,
  type TocPaneAnchor,
} from "../../../webview/features/inspector/inspectorStore";
import { mountLinksTab } from "../../../webview/features/inspector/linksTab";
import { mountOutlineTab } from "../../../webview/features/inspector/outlineTab";
import { mountHistoryView } from "../../../webview/features/inspector/historyView";
import { createInspectorGroup } from "../../../webview/features/inspector/inspectorGroup";
import { mountPropertiesTab } from "../../../webview/features/inspector/propertiesTab";

const GROUPS_KEY = "flow.inspector-collapsed-groups";

let postMessage: jest.Mock;
let onNavigate: jest.Mock;
let onGitHistoryRequest: jest.Mock;
let onSelectLink: jest.Mock;
let onGitDiffRequest: jest.Mock;
let onWorkingDiffRequest: jest.Mock;
let store: InspectorStore;
let container: HTMLElement;

function anchor(
  id: string,
  level: number,
  text: string,
  extra: Partial<TocPaneAnchor> = {},
): TocPaneAnchor {
  return {
    id,
    level,
    textContent: text,
    itemIndex: 0,
    pos: Number(id.replace(/\D/g, "")) * 10,
    isActive: false,
    ...extra,
  };
}

function reference(
  path: string,
  extra: Partial<NavigationReferenceItem> = {},
): NavigationReferenceItem {
  return {
    key: path,
    notePath: path,
    title: "",
    fragment: null,
    occurrenceCount: 1,
    broken: false,
    rawHref: path,
    linkType: "markdown",
    ...extra,
  };
}

beforeEach(() => {
  jest.useFakeTimers();
  document.body.innerHTML = "";
  localStorage.clear();
  postMessage = jest.fn();
  onNavigate = jest.fn();
  onGitHistoryRequest = jest.fn();
  onSelectLink = jest.fn();
  onGitDiffRequest = jest.fn();
  onWorkingDiffRequest = jest.fn();
  store = new InspectorStore({ postMessage } as never, {
    onNavigate,
    onSelectLink,
    onGitHistoryRequest,
    onGitDiffRequest,
    onWorkingDiffRequest,
  });
  setCurrentInspectorStore(store);
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(() => {
  store.dispose();
  setCurrentInspectorStore(null);
  jest.useRealTimers();
});

describe("InspectorStore", () => {
  it("notifies only the subscribers of the topic that changed", () => {
    const onAnchors = jest.fn();
    const onFrontmatter = jest.fn();
    store.subscribe("anchors", onAnchors);
    store.subscribe("frontmatter", onFrontmatter);
    store.setAnchors([]);
    expect(onAnchors).toHaveBeenCalledTimes(1);
    expect(onFrontmatter).not.toHaveBeenCalled();
  });

  it("stops notifying after unsubscribe", () => {
    const listener = jest.fn();
    const unsubscribe = store.subscribe("history", listener);
    unsubscribe();
    store.setHistory([]);
    expect(listener).not.toHaveBeenCalled();
  });

  it("asks for the git history only once", () => {
    store.requestHistory();
    store.requestHistory();
    expect(onGitHistoryRequest).toHaveBeenCalledTimes(1);
  });

  it("posts a links refresh and ignores a second request while waiting", () => {
    store.requestLinksRefresh();
    store.requestLinksRefresh();
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.REFRESH_DOCUMENT_LINKS,
    });
    expect(store.linksRefreshing).toBe(true);
  });

  it("settles a refresh when references arrive and cancels the timeout", () => {
    store.requestLinksRefresh();
    store.setReferences({ outgoing: [], backlinks: [] });
    jest.advanceTimersByTime(LINKS_REQUEST_TIMEOUT_MS * 2);
    expect(store.linksRefreshing).toBe(false);
    expect(store.linksStatus).toBe("ready");
  });

  it("fails a refresh that the host never answers", () => {
    store.requestLinksRefresh();
    jest.advanceTimersByTime(LINKS_REQUEST_TIMEOUT_MS);
    expect(store.linksRefreshing).toBe(false);
    expect(store.linksStatus).toBe("error");
  });

  it("opens a note through OPEN_FILE_LINK", () => {
    store.openNote("notes/a.md");
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.OPEN_FILE_LINK,
      path: "notes/a.md",
    });
  });

  it("throws a clear error when a tab mounts before the Inspector exists", () => {
    setCurrentInspectorStore(null);
    expect(() => mountOutlineTab(container)).toThrow(/not been created/);
  });
});

describe("Outline tab", () => {
  it("shows an empty state when there are no headings", () => {
    mountOutlineTab(container);
    expect(container.textContent).toContain("No headings yet");
    expect(container.querySelector(".inspector-outline-item")).toBeNull();
  });

  it("nests headings by level and tags each row", () => {
    store.setAnchors([
      anchor("h1", 1, "Title"),
      anchor("h2", 2, "Section"),
      anchor("h3", 3, "Detail"),
      anchor("h4", 2, "Other"),
    ]);
    mountOutlineTab(container);

    const rows = [
      ...container.querySelectorAll<HTMLElement>(".inspector-outline-item"),
    ];
    expect(rows.map((r) => r.textContent)).toEqual([
      "Title",
      "Section",
      "Detail",
      "Other",
    ]);
    expect(rows[1]!.dataset).toMatchObject({ id: "h2", level: "2" });
    const groups = container.querySelectorAll(".inspector-outline-children");
    expect(groups).toHaveLength(2);
    expect(
      container.querySelector(
        ".inspector-outline-children .inspector-outline-children",
      ),
    ).not.toBeNull();
  });

  it("names a heading without text", () => {
    store.setAnchors([anchor("h1", 1, "")]);
    mountOutlineTab(container);
    expect(
      container.querySelector(".inspector-outline-item")!.textContent,
    ).toBe("Untitled heading");
  });

  it("navigates to the heading that was clicked", () => {
    const target = anchor("h2", 2, "Section");
    store.setAnchors([anchor("h1", 1, "Title"), target]);
    mountOutlineTab(container);
    container
      .querySelector<HTMLElement>('.inspector-outline-item[data-id="h2"]')!
      .click();
    expect(onNavigate).toHaveBeenCalledWith(target);
  });

  it("marks the reading position without rebuilding the rows", () => {
    store.setAnchors([anchor("h1", 1, "Title"), anchor("h2", 2, "Section")]);
    mountOutlineTab(container);
    const before = container.querySelector(".inspector-outline-item");

    store.setAnchors([
      anchor("h1", 1, "Title"),
      anchor("h2", 2, "Section", { isActive: true }),
    ]);

    const active = container.querySelectorAll(
      ".inspector-outline-item.is-active",
    );
    expect(active).toHaveLength(1);
    expect((active[0] as HTMLElement).dataset.id).toBe("h2");
    expect(active[0]!.getAttribute("aria-current")).toBe("location");
    expect(container.querySelector(".inspector-outline-item")).toBe(before);
  });

  it("rebuilds when a heading is renamed and drops the old active mark", () => {
    store.setAnchors([anchor("h1", 1, "Title", { isActive: true })]);
    mountOutlineTab(container);
    store.setAnchors([anchor("h1", 1, "Renamed")]);
    const row = container.querySelector(".inspector-outline-item")!;
    expect(row.textContent).toBe("Renamed");
    expect(row.classList.contains("is-active")).toBe(false);
    expect(row.hasAttribute("aria-current")).toBe(false);
  });

  it("stops following the store after dispose", () => {
    const tab = mountOutlineTab(container);
    tab.dispose();
    store.setAnchors([anchor("h1", 1, "Title")]);
    expect(container.querySelector(".inspector-outline-item")).toBeNull();
  });
});

describe("Links tab", () => {
  it("shows a loading state until the first reply", () => {
    mountLinksTab(container);
    expect(container.querySelector(".inspector-loading")).not.toBeNull();
    expect(container.textContent).toContain("Loading links");
  });

  it("shows one empty state when there are no links at all", () => {
    store.setReferences({ outgoing: [], backlinks: [] });
    mountLinksTab(container);
    expect(container.textContent).toContain("No links yet");
    expect(container.querySelector(".inspector-group")).toBeNull();
  });

  it("groups backlinks and outgoing links with counts", () => {
    store.setReferences({
      backlinks: [reference("a.md"), reference("b.md")],
      outgoing: [reference("c.md")],
    });
    mountLinksTab(container);

    const titles = [
      ...container.querySelectorAll(".inspector-group-title"),
    ].map((t) => t.textContent);
    expect(titles).toEqual(["Backlinks", "Outgoing links"]);
    const backlinks = container.querySelector('[data-group="backlinks"]')!;
    expect(backlinks.querySelectorAll(".inspector-link")).toHaveLength(2);
    expect(backlinks.querySelector(".ui-badge")!.textContent).toBe("2");
    const outgoing = container.querySelector('[data-group="outgoing-links"]')!;
    expect(outgoing.querySelectorAll(".inspector-link")).toHaveLength(1);
  });

  it("explains an empty group while the other one has links", () => {
    store.setReferences({ backlinks: [], outgoing: [reference("c.md")] });
    mountLinksTab(container);
    const backlinks = container.querySelector('[data-group="backlinks"]')!;
    expect(backlinks.textContent).toContain("No backlinks yet");
    const outgoing = container.querySelector('[data-group="outgoing-links"]')!;
    expect(outgoing.textContent).not.toContain("No outgoing links yet");
  });

  it("names a link by title, then by file name without the extension", () => {
    store.setReferences({
      backlinks: [
        reference("notes/plan.md"),
        reference("notes/other.md", { title: "Other plan" }),
      ],
      outgoing: [],
    });
    mountLinksTab(container);
    const names = [
      ...container.querySelectorAll(".inspector-link .inspector-row-title"),
    ].map((n) => n.textContent);
    expect(names).toEqual(["plan", "Other plan"]);
    expect(
      container.querySelector(".inspector-link .inspector-row-meta")!
        .textContent,
    ).toBe("notes/plan.md");
  });

  it("flags a broken link with a danger badge and shows repeat counts", () => {
    store.setReferences({
      backlinks: [],
      outgoing: [
        reference("gone.md", { broken: true, occurrenceCount: 3 }),
        reference("here.md", { fragment: "Intro" }),
      ],
    });
    mountLinksTab(container);
    const rows = container.querySelectorAll<HTMLElement>(".inspector-link");
    expect(rows[0]!.classList.contains("is-broken")).toBe(true);
    const badges = [...rows[0]!.querySelectorAll(".ui-badge")];
    expect(badges.map((b) => b.textContent)).toEqual(["Broken", "x3"]);
    expect(badges[0]!.className).toContain("danger");
    expect(rows[1]!.classList.contains("is-broken")).toBe(false);
    expect(rows[1]!.querySelector(".ui-badge")).toBeNull();
    expect(rows[1]!.querySelector(".inspector-link-context")!.textContent).toBe(
      "#Intro",
    );
  });

  it("opens the note that was clicked", () => {
    store.setReferences({
      backlinks: [reference("notes/a.md")],
      outgoing: [],
    });
    mountLinksTab(container);
    container.querySelector<HTMLElement>(".inspector-link")!.click();
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.OPEN_FILE_LINK,
      path: "notes/a.md",
    });
  });

  it("selects the link in the editor when a broken outgoing link is clicked", () => {
    const broken = reference("gone.md", { broken: true });
    store.setReferences({ backlinks: [], outgoing: [broken] });
    mountLinksTab(container);
    container.querySelector<HTMLElement>(".inspector-link")!.click();
    expect(onSelectLink).toHaveBeenCalledWith(broken);
    expect(postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: MessageType.OPEN_FILE_LINK }),
    );
  });

  it("still opens a working outgoing link", () => {
    store.setReferences({ backlinks: [], outgoing: [reference("here.md")] });
    mountLinksTab(container);
    container.querySelector<HTMLElement>(".inspector-link")!.click();
    expect(onSelectLink).not.toHaveBeenCalled();
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.OPEN_FILE_LINK,
      path: "here.md",
    });
  });

  it("refreshes through the toolbar button and disables it while waiting", () => {
    store.setReferences({ backlinks: [reference("a.md")], outgoing: [] });
    mountLinksTab(container);
    const refresh =
      container.querySelector<HTMLButtonElement>(".inspector-refresh")!;
    expect(refresh.getAttribute("aria-label")).toBe("Refresh links");

    refresh.click();

    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.REFRESH_DOCUMENT_LINKS,
    });
    expect(refresh.disabled).toBe(true);
    expect(refresh.classList.contains("is-refreshing")).toBe(true);
    expect(refresh.getAttribute("aria-busy")).toBe("true");
    expect(refresh.querySelector(".ui-spinner")).not.toBeNull();
    // The previous links stay visible while the refresh runs.
    expect(container.querySelectorAll(".inspector-link")).toHaveLength(1);

    store.setReferences({ backlinks: [], outgoing: [reference("b.md")] });

    expect(refresh.disabled).toBe(false);
    expect(refresh.classList.contains("is-refreshing")).toBe(false);
    expect(refresh.querySelector(".ui-spinner")).toBeNull();
    expect(
      container.querySelector('[data-group="backlinks"]')!.textContent,
    ).toContain("No backlinks yet");
  });

  it("shows an error with Retry when the refresh is never answered", () => {
    mountLinksTab(container);
    store.requestLinksRefresh();
    jest.advanceTimersByTime(LINKS_REQUEST_TIMEOUT_MS);

    expect(container.textContent).toContain("Could not load links");
    expect(container.querySelector(".inspector-loading")).toBeNull();
    const retry = [...container.querySelectorAll("button")].find(
      (b) => b.textContent === "Retry",
    )!;
    expect(retry).toBeDefined();

    postMessage.mockClear();
    retry.click();
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.REFRESH_DOCUMENT_LINKS,
    });
    expect(container.textContent).not.toContain("Could not load links");
  });

  it("keeps showing the links when a later refresh fails", () => {
    store.setReferences({ backlinks: [reference("a.md")], outgoing: [] });
    mountLinksTab(container);
    store.requestLinksRefresh();
    jest.advanceTimersByTime(LINKS_REQUEST_TIMEOUT_MS);
    expect(container.textContent).toContain("Could not load links");
    expect(container.querySelectorAll(".inspector-link")).toHaveLength(1);
  });

  it("stops following the store after dispose", () => {
    const tab = mountLinksTab(container);
    tab.dispose();
    store.setReferences({ backlinks: [reference("a.md")], outgoing: [] });
    expect(container.querySelector(".inspector-link")).toBeNull();
  });
});

describe("Inspector group", () => {
  it("starts open and collapses on click", () => {
    const group = createInspectorGroup({ id: "g1", title: "Things" });
    document.body.append(group.el);
    expect(group.el.open).toBe(true);
    group.el.querySelector<HTMLElement>("summary")!.click();
    expect(group.el.open).toBe(false);
    group.el.querySelector<HTMLElement>("summary")!.click();
    expect(group.el.open).toBe(true);
  });

  it("remembers the collapsed state per id", () => {
    const first = createInspectorGroup({ id: "g1", title: "Things" });
    first.el.querySelector<HTMLElement>("summary")!.click();
    expect(JSON.parse(localStorage.getItem(GROUPS_KEY)!)).toEqual(["g1"]);

    expect(createInspectorGroup({ id: "g1", title: "Things" }).el.open).toBe(
      false,
    );
    expect(createInspectorGroup({ id: "g2", title: "Other" }).el.open).toBe(
      true,
    );

    first.el.querySelector<HTMLElement>("summary")!.click();
    expect(JSON.parse(localStorage.getItem(GROUPS_KEY)!)).toEqual([]);
  });

  it("ignores unreadable stored state", () => {
    localStorage.setItem(GROUPS_KEY, "{not json");
    expect(createInspectorGroup({ id: "g1", title: "Things" }).el.open).toBe(
      true,
    );
  });

  it("shows, updates and removes the count badge", () => {
    const group = createInspectorGroup({ id: "g1", title: "Things", count: 4 });
    expect(group.el.querySelector(".ui-badge")!.textContent).toBe("4");
    group.setCount(0);
    expect(group.el.querySelector(".ui-badge")!.textContent).toBe("0");
    group.setCount(null);
    expect(group.el.querySelector(".ui-badge")).toBeNull();
  });
});

describe("History view", () => {
  const nowSeconds = (): number => Math.floor(Date.now() / 1000);

  it("shows a spinner until the first reply", () => {
    mountHistoryView(container, store);
    expect(container.querySelector(".ui-spinner")).not.toBeNull();
    expect(container.textContent).toContain("Loading history");
    expect(container.querySelector(".inspector-commit")).toBeNull();
  });

  it("offers current changes and an empty state when there are no commits", () => {
    store.setHistory([]);
    mountHistoryView(container, store);
    const rows = container.querySelectorAll(".inspector-commit");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.classList.contains("inspector-commit-working")).toBe(true);
    expect(rows[0]!.textContent).toContain("Current changes");
    expect(container.textContent).toContain("No git history found");
  });

  it("lists commits with hash, message and age, newest as given", () => {
    store.setHistory([
      {
        hash: "abc1234567",
        shortHash: "abc1234",
        message: "Fix typo",
        date: nowSeconds() - 7200,
        author: "Ada",
      },
      {
        hash: "def7654321",
        shortHash: "def7654",
        message: "Add intro",
        date: nowSeconds() - 86400 * 3,
      },
    ]);
    mountHistoryView(container, store);
    const commits = container.querySelectorAll(
      ".inspector-commit:not(.inspector-commit-working)",
    );
    expect(commits).toHaveLength(2);
    expect(
      commits[0]!.querySelector(".inspector-commit-hash")!.textContent,
    ).toBe("abc1234");
    expect(commits[0]!.querySelector(".inspector-row-meta")!.textContent).toBe(
      "2h ago \u00b7 Ada",
    );
    expect(commits[1]!.querySelector(".inspector-row-meta")!.textContent).toBe(
      "3d ago",
    );
    expect(container.textContent).not.toContain("No git history found");
  });

  it("requests the diff of a commit and of the working tree", () => {
    store.setHistory([
      {
        hash: "abc1234567",
        shortHash: "abc1234",
        message: "Fix typo",
        date: nowSeconds(),
      },
    ]);
    mountHistoryView(container, store);
    container
      .querySelector<HTMLElement>(
        ".inspector-commit:not(.inspector-commit-working)",
      )!
      .click();
    expect(onGitDiffRequest).toHaveBeenCalledWith("abc1234567");
    container.querySelector<HTMLElement>(".inspector-commit-working")!.click();
    expect(onWorkingDiffRequest).toHaveBeenCalledTimes(1);
  });

  it("re-renders when the history changes", () => {
    mountHistoryView(container, store);
    expect(container.querySelector(".ui-spinner")).not.toBeNull();
    store.setHistory([]);
    expect(container.querySelector(".ui-spinner")).toBeNull();
    expect(container.textContent).toContain("No git history found");
  });
});

describe("Properties tab", () => {
  it("shows front matter and history groups in sentence case", () => {
    mountPropertiesTab(container);
    const titles = [
      ...container.querySelectorAll(".inspector-group-title"),
    ].map((t) => t.textContent);
    expect(titles).toEqual(["Front matter", "History"]);
  });

  it("requests the git history when it is shown", () => {
    const tab = mountPropertiesTab(container);
    tab.refresh?.();
    expect(onGitHistoryRequest).toHaveBeenCalledTimes(1);
  });

  it("offers empty fields to fill in when the note has no front matter", () => {
    store.setFrontmatter(null);
    mountPropertiesTab(container);
    const labels = [...container.querySelectorAll(".inspector-prop-label")].map(
      (l) => l.textContent,
    );
    expect(labels).toEqual(expect.arrayContaining(["Status", "Title"]));
    expect(container.querySelector(".ui-inline-error")).toBeNull();
  });

  it("shows an error instead of fields when the YAML is invalid", () => {
    store.setFrontmatter("title: [unclosed");
    mountPropertiesTab(container);
    expect(container.querySelector(".ui-inline-error")).not.toBeNull();
    expect(container.querySelector(".inspector-prop-row")).toBeNull();
  });

  it("opens the status menu as radio items and emits the chosen value", () => {
    store.setFrontmatter("status: draft\n");
    mountPropertiesTab(container);
    const spy = jest.fn();
    window.addEventListener("flowPropertyChange", spy);

    container.querySelector<HTMLElement>(".inspector-pill")!.click();

    const items = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]'),
    ];
    expect(items.length).toBeGreaterThan(1);
    const next = items.find((i) => i.getAttribute("aria-checked") !== "true")!;
    next.click();
    window.removeEventListener("flowPropertyChange", spy);
    expect(spy).toHaveBeenCalledTimes(1);
    expect((spy.mock.calls[0][0] as CustomEvent).detail).toMatchObject({
      key: "Status",
    });
  });
});
