/** @jest-environment jsdom */

/**
 * SC-005: one toolbar tree renders per editor transaction. The width probe
 * mounts only while measuring, so typing never renders a second copy.
 */

import { act } from "react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { createFormattingToolbar } from "../../../webview/BubbleMenuView";
import type { ToolbarControlProps } from "../../../webview/toolbar/components/ToolbarControl";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const renders: string[] = [];

jest.mock("../../../webview/toolbar/components/ToolbarControl", () => {
  const actual = jest.requireActual(
    "../../../webview/toolbar/components/ToolbarControl",
  );
  return {
    ...actual,
    ToolbarControl: (props: ToolbarControlProps) => {
      renders.push(`${props.probe ? "probe:" : ""}${props.id ?? props.label}`);
      return actual.ToolbarControl(props);
    },
  };
});
jest.mock("../../../webview/core/blockMenu", () => ({
  openBlockMenu: jest.fn(),
}));
jest.mock("../../../webview/features/aiPromptsLoader", () => ({
  getCachedAiPrompts: () => [],
}));
jest.mock("../../../webview/features/contextMenuSections", () => ({
  askAiEntry: () => ({ type: "submenu", label: "Ask AI", items: [] }),
}));

let editor: Editor;

beforeEach(() => {
  renders.length = 0;
  document.body.innerHTML = "";
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit],
    content: "<p>Hello</p>",
  });
  act(() => {
    document.body.appendChild(createFormattingToolbar(editor));
  });
});

afterEach(() => {
  act(() => editor.destroy());
});

it("measures with the probe on mount, then unmounts it", () => {
  expect(renders).toContain("probe:format.bold");
  expect(document.querySelector(".toolbar-probe")).toBeNull();
});

it("renders each control once per transaction and never the probe", () => {
  renders.length = 0;
  act(() => {
    editor.commands.insertContent("x");
  });
  expect(renders.filter((r) => r === "format.bold")).toHaveLength(1);
  expect(renders.filter((r) => r.startsWith("probe:"))).toEqual([]);

  renders.length = 0;
  act(() => {
    editor.commands.setTextSelection(2);
  });
  expect(renders.filter((r) => r === "format.bold")).toHaveLength(1);
});
