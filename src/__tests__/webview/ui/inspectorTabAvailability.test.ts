/**
 * @jest-environment jsdom
 */

/**
 * Inspector tabs with `isAvailable` (spec 124 FR-014): an unavailable tab is
 * not listed, and the panel shell adds or removes it live when told that
 * availability changed.
 */

import {
  createInspector,
  type InspectorController,
} from "../../../webview/features/inspector/inspectorFeature";
import {
  clearInspectorTabsForTest,
  listInspectorTabs,
  notifyInspectorTabsChanged,
  registerInspectorTab,
  type InspectorTab,
} from "../../../webview/core/inspectorTabs";

let available = false;
let controllers: InspectorController[] = [];

function fakeTab(
  id: InspectorTab["id"],
  order: number,
  isAvailable?: () => boolean,
): InspectorTab {
  return {
    id,
    label: id,
    icon: "circle-outline",
    order,
    isAvailable,
    mount: (container) => {
      container.textContent = `${id} content`;
      return { dispose: () => {} };
    },
  };
}

const tabIds = (mount: HTMLElement) =>
  Array.from(mount.querySelectorAll<HTMLElement>('[role="tab"]')).map(
    (el) => el.dataset.tab,
  );

beforeEach(() => {
  document.body.innerHTML = "";
  localStorage.clear();
  available = false;
  clearInspectorTabsForTest();
  registerInspectorTab(fakeTab("outline", 10));
  registerInspectorTab(fakeTab("ai", 50, () => available));
});

afterEach(() => {
  controllers.forEach((pane) => pane.destroy());
  controllers = [];
});

describe("listInspectorTabs with isAvailable", () => {
  it("skips a tab while it is unavailable", () => {
    expect(listInspectorTabs().map((t) => t.id)).toEqual(["outline"]);
    available = true;
    expect(listInspectorTabs().map((t) => t.id)).toEqual(["outline", "ai"]);
  });
});

describe("Inspector shell", () => {
  it("adds and removes a tab live when availability changes", () => {
    const mount = document.createElement("div");
    document.body.appendChild(mount);
    const pane = createInspector({ mount, onNavigate: jest.fn() });
    controllers.push(pane);

    expect(tabIds(mount)).toEqual(["outline"]);

    available = true;
    notifyInspectorTabsChanged();
    expect(tabIds(mount)).toEqual(["outline", "ai"]);

    available = false;
    notifyInspectorTabsChanged();
    expect(tabIds(mount)).toEqual(["outline"]);
  });
});
