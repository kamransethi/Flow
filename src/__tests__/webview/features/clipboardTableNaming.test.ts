/** @jest-environment jsdom */

/**
 * Paste table naming (spec 124 FR-014): pasting nested tables asks the host
 * for AI names only while text AI is on, even with the setting turned on.
 */

const postMessage = jest.fn();
jest.mock("../../../webview/utils/vscodeApi", () => ({
  getVscodeApi: () => ({ postMessage }),
}));

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { MessageType } from "../../../shared/messageTypes";
import { setAiState } from "../../../webview/core/aiState";
import {
  resolveTableNames,
  setPasteSettings,
  setupClipboardHandlers,
} from "../../../webview/features/image/clipboardHandling";

const NESTED =
  "<table><tr><td>Outer<table><tr><th>Name</th></tr><tr><td>A</td></tr></table></td></tr></table>";

let editor: Editor;
let teardown: () => void;

function paste(): void {
  const data = new Map<string, string>([
    ["text/html", NESTED],
    ["text/plain", "Outer Name A"],
  ]);
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      getData: (type: string) => data.get(type) ?? "",
      items: [],
      files: [],
      types: [...data.keys()],
    },
  });
  editor.view.dom.dispatchEvent(event);
}

const namingRequests = () =>
  postMessage.mock.calls.filter(
    ([msg]) =>
      (msg as { type?: string }).type === MessageType.REQUEST_TABLE_NAMES,
  );

beforeEach(() => {
  postMessage.mockClear();
  const element = document.createElement("div");
  document.body.appendChild(element);
  editor = new Editor({
    element,
    extensions: [StarterKit],
    content: "<p></p>",
  });
  teardown = setupClipboardHandlers(() => editor);
  setPasteSettings({ extractNestedTables: true, aiNameExtractedTables: true });
});

afterEach(() => {
  resolveTableNames([]);
  teardown();
  editor.destroy();
  setAiState({ text: false, vision: false });
  document.body.innerHTML = "";
});

describe("paste table naming", () => {
  it("skips the AI naming step while text AI is off", () => {
    setAiState({ text: false, vision: false });
    paste();
    // The nested tables were seen; only the naming request is skipped.
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: MessageType.SHOW_INFO }),
    );
    expect(namingRequests()).toHaveLength(0);
  });

  it("asks the host for table names while text AI is on", () => {
    setAiState({ text: true, vision: false });
    paste();
    expect(namingRequests()).toHaveLength(1);
  });
});
