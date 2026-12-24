/** @jest-environment jsdom */

/**
 * Settings validation (UX review S-14, spec 125 WP-D): URLs are checked on
 * blur with an inline error under the field (never per keystroke), comma
 * lists are edited as chips, and an emptied number never writes NaN.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SettingsPageRenderer } from "../../../../webview/chrome/settings/SettingsPageRenderer";
import {
  addListItems,
  formatCommaList,
  parseCommaList,
  validateListItem,
} from "../../../../webview/chrome/settings/listSetting";
import { validateHttpUrl } from "../../../../webview/chrome/settings/connectionState";
import type { PageDef } from "../../../../webview/settings/settingsPageDefs";
import {
  aiPage,
  indexerPage,
} from "../../../../webview/settings/settingsPageDefs";
import { AI_CONNECTION_ITEMS } from "../../../../webview/settings/pages/aiPage";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const valueSetter = Object.getOwnPropertyDescriptor(
  HTMLInputElement.prototype,
  "value",
)?.set;

function typeInto(el: HTMLInputElement, value: string) {
  act(() => {
    el.focus();
    valueSetter?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function blur(el: HTMLInputElement) {
  act(() => {
    el.blur();
  });
}

function keyDown(el: HTMLElement, key: string) {
  act(() => {
    el.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
}

describe("parseCommaList / formatCommaList", () => {
  it("splits on commas, trims and drops empty entries", () => {
    expect(parseCommaList(" .md, .csv,, .txt ,")).toEqual([
      ".md",
      ".csv",
      ".txt",
    ]);
    expect(parseCommaList("")).toEqual([]);
    expect(parseCommaList(undefined)).toEqual([]);
  });

  it("writes the list back in the documented comma-separated form", () => {
    expect(formatCommaList([".md", ".csv"])).toBe(".md, .csv");
    expect(formatCommaList([])).toBe("");
  });
});

describe("addListItems", () => {
  it("adds new items, skips duplicates and splits pasted lists", () => {
    expect(addListItems([".md"], ".csv, .md , .txt")).toEqual({
      items: [".md", ".csv", ".txt"],
    });
  });

  it("rejects an item that breaks the rule and adds nothing", () => {
    const r = addListItems([".md"], "txt", "fileExtension");
    expect(r.items).toEqual([".md"]);
    expect(r.error).toMatch(/start with a dot/i);
  });

  it("validates file extensions", () => {
    expect(validateListItem(".drawio.svg", "fileExtension")).toBeUndefined();
    expect(validateListItem("md", "fileExtension")).toBeDefined();
    expect(validateListItem(". md", "fileExtension")).toBeDefined();
    expect(validateListItem("anything", undefined)).toBeUndefined();
  });
});

describe("validateHttpUrl", () => {
  it("accepts http(s) URLs and blank, rejects the rest with the example", () => {
    expect(validateHttpUrl("http://localhost:11434", "x")).toBeUndefined();
    expect(validateHttpUrl("  ", "x")).toBeUndefined();
    expect(validateHttpUrl("localhost:11434", "http://localhost:11434")).toBe(
      "Enter a full http(s) URL, for example http://localhost:11434",
    );
    expect(validateHttpUrl("ftp://example.com", "https://a.b")).toBeDefined();
  });
});

describe("SettingsPageRenderer validation", () => {
  let container: HTMLDivElement;
  let root: Root;
  let onUpdateSetting: jest.Mock;

  const page: PageDef = {
    id: "t",
    label: "T",
    icon: "x",
    title: "T",
    description: "",
    groups: [
      {
        title: "G",
        items: [
          {
            key: "ollamaEndpoint",
            label: "Endpoint",
            description: "",
            type: "text",
            format: "url",
            placeholder: "http://localhost:11434",
          },
          {
            key: "indexer.indexedFileTypes",
            label: "Indexed file types",
            description: "",
            type: "text",
            format: "list",
            listItem: "fileExtension",
            default: ".md, .csv",
          },
          {
            key: "n",
            label: "A number",
            description: "",
            type: "number",
            default: 3,
            min: 1,
            max: 6,
          },
        ],
      },
    ],
  };

  const render = (settings: Record<string, unknown>) =>
    act(() =>
      root.render(
        <SettingsPageRenderer
          page={page}
          settings={settings}
          onUpdateSetting={onUpdateSetting}
          onBrowsePath={jest.fn()}
          onAction={jest.fn()}
          onRunDoctorChecks={jest.fn()}
        />,
      ),
    );

  const row = (key: string) =>
    container.querySelector<HTMLElement>(`[data-testid="setting-${key}"]`);
  const errorOf = (key: string) =>
    container.querySelector(`[data-testid="error-${key}"]`)?.textContent ??
    null;

  beforeEach(() => {
    jest.useFakeTimers();
    onUpdateSetting = jest.fn();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.useRealTimers();
  });

  describe("URL field", () => {
    const input = () =>
      row("ollamaEndpoint")?.querySelector("input") as HTMLInputElement;

    it("does not validate or write while typing", () => {
      render({ ollamaEndpoint: "http://localhost:11434" });
      typeInto(input(), "localhost");
      act(() => {
        jest.advanceTimersByTime(5000);
      });
      expect(errorOf("ollamaEndpoint")).toBeNull();
      expect(onUpdateSetting).not.toHaveBeenCalled();
    });

    it("shows an inline error on blur and keeps the stored value", () => {
      render({ ollamaEndpoint: "http://localhost:11434" });
      typeInto(input(), "localhost:11434");
      blur(input());
      expect(errorOf("ollamaEndpoint")).toContain(
        "Enter a full http(s) URL, for example http://localhost:11434",
      );
      expect(onUpdateSetting).not.toHaveBeenCalled();
      // The typed text stays so it can be corrected.
      expect(input().value).toBe("localhost:11434");
    });

    it("writes a valid URL (trimmed) on blur and clears the error", () => {
      render({ ollamaEndpoint: "http://localhost:11434" });
      typeInto(input(), "bad");
      blur(input());
      typeInto(input(), "  http://gpu-box:11434  ");
      expect(errorOf("ollamaEndpoint")).toBeNull();
      blur(input());
      expect(onUpdateSetting).toHaveBeenCalledTimes(1);
      expect(onUpdateSetting).toHaveBeenCalledWith(
        "ollamaEndpoint",
        "http://gpu-box:11434",
      );
      expect(errorOf("ollamaEndpoint")).toBeNull();
    });
  });

  describe("comma list as chips", () => {
    const key = "indexer.indexedFileTypes";
    const chips = () =>
      Array.from(row(key)?.querySelectorAll(".ui-chip-label") ?? []).map(
        (c) => c.textContent,
      );
    const addInput = () =>
      row(key)?.querySelector(
        'input[aria-label="Add to Indexed file types"]',
      ) as HTMLInputElement;

    it("renders one chip per item", () => {
      render({ [key]: ".md, .csv, .txt" });
      expect(chips()).toEqual([".md", ".csv", ".txt"]);
    });

    it("removes an item and writes the joined list", () => {
      render({ [key]: ".md, .csv, .txt" });
      const remove = row(key)?.querySelector<HTMLButtonElement>(
        'button[aria-label="Remove .csv"]',
      );
      act(() => remove?.click());
      expect(onUpdateSetting).toHaveBeenCalledWith(key, ".md, .txt");
    });

    it("adds an item on Enter, on comma and on blur", () => {
      render({ [key]: ".md" });
      typeInto(addInput(), ".csv");
      keyDown(addInput(), "Enter");
      expect(onUpdateSetting).toHaveBeenLastCalledWith(key, ".md, .csv");
      expect(addInput().value).toBe("");

      render({ [key]: ".md, .csv" });
      typeInto(addInput(), ".txt");
      keyDown(addInput(), ",");
      expect(onUpdateSetting).toHaveBeenLastCalledWith(key, ".md, .csv, .txt");

      render({ [key]: ".md, .csv, .txt" });
      typeInto(addInput(), ".html");
      blur(addInput());
      expect(onUpdateSetting).toHaveBeenLastCalledWith(
        key,
        ".md, .csv, .txt, .html",
      );
    });

    it("rejects an invalid item with an inline error and writes nothing", () => {
      render({ [key]: ".md" });
      typeInto(addInput(), "txt");
      keyDown(addInput(), "Enter");
      expect(onUpdateSetting).not.toHaveBeenCalled();
      expect(errorOf(key)).toMatch(/start with a dot/i);
      expect(addInput().value).toBe("txt");
      typeInto(addInput(), ".txt");
      expect(errorOf(key)).toBeNull();
    });

    it("ignores a duplicate without writing", () => {
      render({ [key]: ".md" });
      typeInto(addInput(), ".md");
      keyDown(addInput(), "Enter");
      expect(onUpdateSetting).not.toHaveBeenCalled();
      expect(addInput().value).toBe("");
    });

    it("shows the default list when the setting is unset", () => {
      render({});
      expect(chips()).toEqual([".md", ".csv"]);
    });
  });

  describe("number field", () => {
    const input = () => row("n")?.querySelector("input") as HTMLInputElement;

    it("never writes NaN when emptied; shows a hint and reverts on blur", () => {
      render({ n: 4 });
      typeInto(input(), "");
      expect(onUpdateSetting).not.toHaveBeenCalled();
      expect(errorOf("n")).toMatch(/Enter a number/);
      blur(input());
      expect(input().value).toBe("4");
      for (const call of onUpdateSetting.mock.calls) {
        expect(Number.isNaN(call[1])).toBe(false);
      }
    });

    it("writes a valid number", () => {
      render({ n: 4 });
      typeInto(input(), "5");
      expect(onUpdateSetting).toHaveBeenCalledWith("n", 5);
    });
  });
});

describe("settings page definitions (S-14)", () => {
  const find = (page: PageDef, key: string) =>
    page.groups.flatMap((g) => g.items).find((i) => i.key === key);

  it("marks the comma-separated settings as chip lists", () => {
    expect(find(indexerPage, "indexer.indexedFileTypes")).toMatchObject({
      format: "list",
      listItem: "fileExtension",
    });
    expect(find(aiPage, "agentMarkdown.skillFolders")).toMatchObject({
      format: "list",
    });
  });

  it("validates the Ollama endpoint as a URL", () => {
    expect(AI_CONNECTION_ITEMS.ollamaEndpoint).toMatchObject({ format: "url" });
  });
});
