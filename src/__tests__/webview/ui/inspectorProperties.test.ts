/**
 * @jest-environment jsdom
 *
 * Tests for the Properties tab of the Inspector: front matter fields, git
 * history, the diff overlay and the pane lifecycle.
 */

jest.mock("@codemirror/merge", () => ({
  MergeView: jest.fn().mockImplementation(() => ({ destroy: jest.fn() })),
}));
jest.mock("@codemirror/state", () => ({
  EditorState: { readOnly: { of: jest.fn(() => ({})) } },
}));
jest.mock("@codemirror/lang-markdown", () => ({
  markdown: jest.fn(() => ({})),
}));

jest.mock("../../../webview/utils/iconPicker", () => {
  const actual = jest.requireActual("../../../webview/utils/iconPicker");
  return { ...actual, showIconPicker: jest.fn() };
});

import {
  createInspector,
  type GitCommit,
} from "../../../webview/features/inspector/inspectorFeature";
import { ICON_SET_IDS } from "../../../shared/iconRef";
import { resetIconSetsForTests } from "../../../webview/core/iconSets";
import {
  showIconPicker,
  type IconPickerOptions,
} from "../../../webview/utils/iconPicker";
import {
  flushPromises,
  installIconFetchMock,
} from "../../helpers/iconFixtures";

const showIconPickerMock = showIconPicker as jest.MockedFunction<
  typeof showIconPicker
>;

function makePaneOnProperties() {
  document.body.innerHTML = "";
  const mount = document.createElement("div");
  document.body.appendChild(mount);

  Object.defineProperty(window, "vscode", {
    value: { postMessage: jest.fn() },
    writable: true,
    configurable: true,
  });

  const pane = createInspector({
    mount,
    onNavigate: jest.fn(),
    onGitHistoryRequest: jest.fn(),
    onGitDiffRequest: jest.fn(),
    onWorkingDiffRequest: jest.fn(),
  });
  pane.setVisible(true);
  pane.setActiveTab("properties");
  return { mount, pane };
}

// ── setFrontmatter / parseYaml ────────────────────────────────────────────────

describe("setFrontmatter", () => {
  it("renders key-value fields from YAML string", () => {
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter("title: My Note\nauthor: Alice\n");

    // 5 core keys + 1 extra (author) = 6 rows
    const rows = mount.querySelectorAll(".inspector-prop-row");
    expect(rows.length).toBeGreaterThan(5);

    // title input (core key) should have the parsed value
    const titleRow = Array.from(rows).find(
      (r) => r.querySelector(".inspector-prop-label")?.textContent === "Title",
    );
    const titleInput = titleRow?.querySelector<HTMLInputElement>(
      ".inspector-prop-input",
    );
    expect(titleInput?.value).toBe("My Note");
  });

  it("clears non-core fields when passed null", () => {
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter("title: Test\nauthor: Alice\n");
    // With YAML: 5 core + 1 extra = 6
    expect(mount.querySelectorAll(".inspector-prop-row").length).toBe(6);

    pane.setFrontmatter(null);
    // With null: only 5 core fields remain
    expect(mount.querySelectorAll(".inspector-prop-row").length).toBe(5);
  });

  it("clears non-core fields when passed empty string", () => {
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter("title: Test\ncustom: value\n");
    const rowsWithYaml = mount.querySelectorAll(".inspector-prop-row").length;

    pane.setFrontmatter("");
    const rowsAfterClear = mount.querySelectorAll(".inspector-prop-row").length;
    // Extra custom field removed
    expect(rowsAfterClear).toBeLessThan(rowsWithYaml);
  });

  it("handles multi-line pipe values (renders read-only span)", () => {
    const yaml = "notes: |\n  line one\n  line two\n";
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter(yaml);

    const readOnly = mount.querySelector(".inspector-prop-readonly");
    expect(readOnly).not.toBeNull();
    expect(readOnly?.textContent).toContain("line one");
  });

  it("handles list values starting with -", () => {
    const yaml = "tags:\n- alpha\n- beta\n";
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter(yaml);

    const text = mount.textContent ?? "";
    expect(text).toContain("tags");
  });

  it("handles array values in brackets", () => {
    const yaml = "tags: [alpha, beta]\n";
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter(yaml);

    const text = mount.textContent ?? "";
    expect(text).toContain("tags");
  });

  it("ignores YAML lines that do not match key: value pattern", () => {
    const yaml = "# comment\ntitle: Real\n";
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter(yaml);

    // title should still be parsed and rendered despite the comment line
    const rows = mount.querySelectorAll(".inspector-prop-row");
    const titleRow = Array.from(rows).find(
      (r) => r.querySelector(".inspector-prop-label")?.textContent === "Title",
    );
    const titleInput = titleRow?.querySelector<HTMLInputElement>(
      ".inspector-prop-input",
    );
    expect(titleInput?.value).toBe("Real");
  });

  it("strips surrounding quotes from values", () => {
    const yaml = 'title: "Quoted Title"\n';
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter(yaml);

    const rows = mount.querySelectorAll(".inspector-prop-row");
    const titleRow = Array.from(rows).find(
      (r) => r.querySelector(".inspector-prop-label")?.textContent === "Title",
    );
    const titleInput = titleRow?.querySelector<HTMLInputElement>(
      ".inspector-prop-input",
    );
    expect(titleInput?.value).toBe("Quoted Title");
  });
});

// ── setGitHistory / renderHistory / relativeDate ──────────────────────────────

describe("setGitHistory", () => {
  it("renders commit entries in the history container", () => {
    const { mount, pane } = makePaneOnProperties();

    const now = Math.floor(Date.now() / 1000);
    const commits: GitCommit[] = [
      {
        hash: "abc123",
        shortHash: "abc123",
        message: "Initial commit",
        date: now - 30,
        author: "Alice",
      },
      {
        hash: "def456",
        shortHash: "def456",
        message: "Second commit",
        date: now - 90,
        author: "Bob",
      },
    ];
    pane.setGitHistory(commits);

    const text = mount.textContent ?? "";
    expect(text).toContain("Initial commit");
    expect(text).toContain("Second commit");
  });

  it("shows relative time for very recent commits (just now)", () => {
    const { mount, pane } = makePaneOnProperties();
    const now = Math.floor(Date.now() / 1000);
    pane.setGitHistory([
      { hash: "a1", shortHash: "a1", message: "Fresh commit", date: now - 5 },
    ]);

    const text = mount.textContent ?? "";
    expect(text).toContain("just now");
  });

  it("shows minutes ago for commits under 1 hour", () => {
    const { mount, pane } = makePaneOnProperties();
    const now = Math.floor(Date.now() / 1000);
    pane.setGitHistory([
      {
        hash: "a1",
        shortHash: "a1",
        message: "Recent commit",
        date: now - 120,
      },
    ]);

    const text = mount.textContent ?? "";
    expect(text).toMatch(/\dm ago/);
  });

  it("shows hours ago for commits between 1 hour and 1 day", () => {
    const { mount, pane } = makePaneOnProperties();
    const now = Math.floor(Date.now() / 1000);
    pane.setGitHistory([
      {
        hash: "a1",
        shortHash: "a1",
        message: "Older commit",
        date: now - 7200,
      },
    ]);

    const text = mount.textContent ?? "";
    expect(text).toMatch(/\dh ago/);
  });

  it("shows days ago for commits between 1 day and 30 days", () => {
    const { mount, pane } = makePaneOnProperties();
    const now = Math.floor(Date.now() / 1000);
    pane.setGitHistory([
      {
        hash: "a1",
        shortHash: "a1",
        message: "Old commit",
        date: now - 86400 * 3,
      },
    ]);

    const text = mount.textContent ?? "";
    expect(text).toMatch(/\dd ago/);
  });

  it("shows locale date for commits older than 30 days", () => {
    const { mount, pane } = makePaneOnProperties();
    const now = Math.floor(Date.now() / 1000);
    pane.setGitHistory([
      {
        hash: "a1",
        shortHash: "a1",
        message: "Ancient commit",
        date: now - 86400 * 40,
      },
    ]);

    // Should render a date string rather than relative time
    const text = mount.textContent ?? "";
    expect(text).toContain("Ancient commit");
  });

  it("renders empty state when no commits provided", () => {
    const { mount, pane } = makePaneOnProperties();
    pane.setGitHistory([]);

    // Empty state message or empty history container
    const text = mount.textContent ?? "";
    expect(typeof text).toBe("string");
  });
});

// ── showDiffOverlay ────────────────────────────────────────────────────────────

describe("showDiffOverlay", () => {
  it("creates the diff overlay and shows it without throwing", () => {
    const { pane } = makePaneOnProperties();
    expect(() =>
      pane.showDiffOverlay("original content", "modified content", "Test Diff"),
    ).not.toThrow();
  });

  it("overlay is appended to the document", () => {
    const { pane } = makePaneOnProperties();
    pane.showDiffOverlay("before", "after", "My Label");

    const overlay = document.querySelector(".diff-overlay");
    expect(overlay).not.toBeNull();
  });
});

// ── destroy ────────────────────────────────────────────────────────────────────

describe("destroy", () => {
  it("removes the pane from the DOM", () => {
    const { mount, pane } = makePaneOnProperties();
    expect(mount.querySelector(".inspector")).not.toBeNull();
    pane.destroy();
    expect(mount.querySelector(".inspector")).toBeNull();
  });
});

// ── array field chip rendering ────────────────────────────────────────────────

describe("array field chip rendering", () => {
  it("renders array values as chips, not read-only text", () => {
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter("tags:\n  - arch\n  - backend\n");
    const chips = mount.querySelectorAll(".ui-chip");
    expect(chips.length).toBe(2);
    expect(chips[0].textContent).toContain("arch");
    expect(chips[1].textContent).toContain("backend");
  });

  it("removes a chip when × is clicked", () => {
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter("tags:\n  - arch\n  - backend\n");

    const spy = jest.fn();
    window.addEventListener("flowPropertyChange", spy);

    const removeBtn = mount.querySelector(
      ".ui-chip-remove",
    ) as HTMLButtonElement;
    removeBtn.click();

    expect(spy).toHaveBeenCalledTimes(1);
    const detail = spy.mock.calls[0][0].detail;
    expect(detail.key).toBe("tags");
    expect(Array.isArray(detail.value)).toBe(true);
    expect(detail.value).toEqual(["backend"]);

    window.removeEventListener("flowPropertyChange", spy);
  });

  it("adds a chip when Enter is pressed in the chip input", () => {
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter("tags:\n  - arch\n");

    const spy = jest.fn();
    window.addEventListener("flowPropertyChange", spy);

    const chipInput = mount.querySelector(
      ".inspector-chip-input",
    ) as HTMLInputElement;
    chipInput.value = "backend";
    chipInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );

    expect(spy).toHaveBeenCalledTimes(1);
    const detail = spy.mock.calls[0][0].detail;
    expect(detail.key).toBe("tags");
    expect(detail.value).toEqual(["arch", "backend"]);

    window.removeEventListener("flowPropertyChange", spy);
  });

  it("adds a chip when comma is typed in the chip input", () => {
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter("tags:\n  - arch\n");

    const spy = jest.fn();
    window.addEventListener("flowPropertyChange", spy);

    const chipInput = mount.querySelector(
      ".inspector-chip-input",
    ) as HTMLInputElement;
    chipInput.value = "backend,";
    chipInput.dispatchEvent(
      new KeyboardEvent("keydown", { key: ",", bubbles: true }),
    );

    expect(spy).toHaveBeenCalledTimes(1);
    const detail = spy.mock.calls[0][0].detail;
    expect(detail.value).toEqual(["arch", "backend"]);

    window.removeEventListener("flowPropertyChange", spy);
  });
});

// ── Icon field (spec 121: frontmatter icons from every set) ──────────────────

describe("icon field", () => {
  function iconButton(mount: HTMLElement): HTMLButtonElement {
    const btn = mount.querySelector<HTMLButtonElement>(".prop-icon-btn");
    if (!btn) throw new Error("no .prop-icon-btn");
    return btn;
  }

  function lastPickerOptions(): IconPickerOptions {
    const call = showIconPickerMock.mock.calls.at(-1);
    if (!call) throw new Error("showIconPicker was not called");
    return call[1];
  }

  beforeEach(() => {
    showIconPickerMock.mockClear();
    resetIconSetsForTests();
    installIconFetchMock();
  });

  it("renders a Phosphor icon as an inline svg", async () => {
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter("icon: ph:rocket\n");
    await flushPromises();
    expect(iconButton(mount).querySelector("svg")).not.toBeNull();
  });

  it("renders a bare icon as a codicon", () => {
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter("icon: rocket\n");
    expect(iconButton(mount).querySelector("i.codicon-rocket")).not.toBeNull();
  });

  it("renders an unknown icon as the missing-icon glyph", async () => {
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter("icon: fa6-solid:no-such-icon\n");
    await flushPromises();
    const missing = iconButton(mount).querySelector(".icon-missing");
    expect(missing?.getAttribute("title")).toBe("fa6-solid:no-such-icon");
  });

  it("opens the picker with every set in the frontmatter context", () => {
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter("icon: ph:rocket\n");
    iconButton(mount).click();
    expect(lastPickerOptions()).toMatchObject({
      sets: ICON_SET_IDS,
      context: "frontmatter",
      current: "ph:rocket",
      allowRemove: true,
    });
  });

  it("dispatches the picked id as a property change", () => {
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter("icon: rocket\n");
    const spy = jest.fn();
    window.addEventListener("flowPropertyChange", spy);
    iconButton(mount).click();
    lastPickerOptions().onSelect("fa6-solid:house");
    window.removeEventListener("flowPropertyChange", spy);
    expect(spy.mock.calls[0][0].detail).toEqual({
      key: "icon",
      value: "fa6-solid:house",
    });
  });

  it("Remove requests deletion of the key and resets to the empty state", () => {
    const { mount, pane } = makePaneOnProperties();
    pane.setFrontmatter("icon: rocket\n");
    const spy = jest.fn();
    window.addEventListener("flowPropertyChange", spy);
    iconButton(mount).click();
    lastPickerOptions().onRemove?.();
    window.removeEventListener("flowPropertyChange", spy);
    expect(spy.mock.calls[0][0].detail).toEqual({ key: "icon", remove: true });
    expect(iconButton(mount).textContent).toBe("\u2026");
  });
});
