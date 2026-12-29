/** @jest-environment jsdom */
/**
 * Host → webview OPEN_PROPERTIES_TAB (spec 125): opens the Properties panel
 * on the requested tab and, with `runAudit`, starts the document audit once.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { MessageType } from "../../../shared/messageTypes";
import {
  dispatchHostMessage,
  type HostMessageContext,
} from "../../../webview/core/hostMessageRouter";
import { openInspector } from "../../../webview/core/inspectorHost";
import {
  registerAuditStarter,
  resetAuditTriggerForTest,
  startDocumentAudit,
} from "../../../webview/core/auditTrigger";
import { mountAuditSection } from "../../../webview/features/auditSection";
import { requestInspectorWorkingDiff } from "../../../webview/core/inspectorHost";
import "../../../webview/features/openPropertiesTab";

jest.mock("../../../webview/core/inspectorHost", () => ({
  openInspector: jest.fn(),
  requestInspectorWorkingDiff: jest.fn(),
}));

const ctx: HostMessageContext = {
  getEditor: () => null,
  vscode: { postMessage: () => {} },
  getCurrentFrontmatter: () => null,
};

function send(payload: Record<string, unknown>): boolean {
  return dispatchHostMessage(
    { type: MessageType.OPEN_PROPERTIES_TAB, ...payload },
    ctx,
  );
}

beforeEach(() => {
  jest.mocked(openInspector).mockReset();
  jest.mocked(requestInspectorWorkingDiff).mockReset();
  resetAuditTriggerForTest();
});

describe("OPEN_PROPERTIES_TAB", () => {
  it.each(["outline", "properties", "links", "issues", "ai"])(
    "opens the Properties panel on the %s tab",
    (tab) => {
      expect(send({ tab })).toBe(true);
      expect(openInspector).toHaveBeenCalledWith(tab);
    },
  );

  it("does not start the audit without runAudit", () => {
    const start = jest.fn();
    registerAuditStarter(start);
    send({ tab: "issues" });
    expect(start).not.toHaveBeenCalled();
  });

  it("starts the audit after opening the tab when runAudit is set", () => {
    const order: string[] = [];
    jest.mocked(openInspector).mockImplementation(() => order.push("open"));
    registerAuditStarter(() => order.push("audit"));

    send({ tab: "issues", runAudit: true });

    expect(order).toEqual(["open", "audit"]);
  });

  it("waits for the audit section when it is not mounted yet", () => {
    send({ tab: "issues", runAudit: true });
    const start = jest.fn();
    registerAuditStarter(start);
    expect(start).toHaveBeenCalledTimes(1);
    // The waiting request is used up.
    registerAuditStarter(start);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("ignores an unknown tab, or opens Issues when an audit was asked for", () => {
    send({ tab: "nope" });
    expect(openInspector).not.toHaveBeenCalled();

    send({ tab: "nope", runAudit: true });
    expect(openInspector).toHaveBeenCalledWith("issues");
  });

  it("requests the existing working-diff overlay when showWorkingDiff is set", () => {
    send({ tab: "properties", showWorkingDiff: true });
    expect(openInspector).toHaveBeenCalledWith("properties");
    expect(requestInspectorWorkingDiff).toHaveBeenCalledTimes(1);
  });
});

describe("audit section start requests", () => {
  let editor: Editor;
  let container: HTMLElement;

  beforeEach(() => {
    document.body.innerHTML = '<div id="editor"></div><div id="host"></div>';
    container = document.getElementById("host") as HTMLElement;
    editor = new Editor({
      element: document.getElementById("editor") as HTMLElement,
      extensions: [StarterKit],
      content: "<p>Hello</p>",
    });
  });

  afterEach(() => editor.destroy());

  function mount(run: jest.Mock) {
    return mountAuditSection(
      container,
      { getEditor: () => editor, setCount: jest.fn() },
      { run },
    );
  }

  it("a start while the same document is being checked does not run twice", () => {
    const run = jest.fn(() => new Promise<never>(() => {}));
    mount(run);
    expect(run).toHaveBeenCalledTimes(1);

    startDocumentAudit();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("a start after the check finished runs it again", async () => {
    const run = jest.fn().mockResolvedValue([]);
    mount(run);
    await Promise.resolve();
    await Promise.resolve();

    startDocumentAudit();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("a start after the document changed runs it again", () => {
    const run = jest.fn(() => new Promise<never>(() => {}));
    mount(run);
    editor.commands.insertContent("!");

    startDocumentAudit();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("an unmounted section no longer receives starts", () => {
    const run = jest.fn().mockResolvedValue([]);
    const section = mount(run);
    section.dispose();

    startDocumentAudit();
    expect(run).toHaveBeenCalledTimes(1);
  });
});
