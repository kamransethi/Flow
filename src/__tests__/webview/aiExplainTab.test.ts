/**
 * @jest-environment jsdom
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { AI_DISABLED_MESSAGE } from "../../shared/aiAvailability";

type ExtensionModule =
  typeof import("../../webview/extensions/aiExplainExtension");
type SessionModule = typeof import("../../webview/extensions/aiExplainSession");
type TabsModule = typeof import("../../webview/core/inspectorTabs");
type PanelModule = typeof import("../../webview/extensions/aiExplainPanel");
type AiStateModule = typeof import("../../webview/core/aiState");

interface Loaded {
  ext: ExtensionModule;
  session: SessionModule;
  tabs: TabsModule;
  panel: PanelModule;
  aiState: AiStateModule;
  openInspector: jest.Mock;
  emit: jest.Mock;
}

/** Fresh module graph per test: the extension and session hold module state. */
function load(): Loaded {
  jest.resetModules();
  const openInspector = jest.fn();
  const emit = jest.fn();
  jest.doMock("../../webview/core/inspectorHost", () => ({
    openInspector,
    toggleInspector: jest.fn(),
    isInspectorOpen: jest.fn(() => false),
  }));
  jest.doMock("../../webview/core/extensionEventBus", () => ({
    emitExtensionEvent: emit,
    onExtensionEvent: jest.fn(),
  }));
  /* eslint-disable @typescript-eslint/no-require-imports */
  return {
    ext: require("../../webview/extensions/aiExplainExtension"),
    session: require("../../webview/extensions/aiExplainSession"),
    tabs: require("../../webview/core/inspectorTabs"),
    panel: require("../../webview/extensions/aiExplainPanel"),
    aiState: require("../../webview/core/aiState"),
    openInspector,
    emit,
  };
  /* eslint-enable @typescript-eslint/no-require-imports */
}

function makeEditor(ext: ExtensionModule, content: string): Editor {
  return new Editor({
    element: document.createElement("div"),
    extensions: [StarterKit, Markdown, ext.AiExplain],
    content,
  });
}

describe("Ask AI tab", () => {
  let container: HTMLElement;
  let l: Loaded;

  const mount = () => l.panel.mountAiTab(container);
  const q = (selector: string) => container.querySelector(selector);
  const button = (label: string): HTMLButtonElement | undefined =>
    Array.from(container.querySelectorAll("button")).find(
      (b) => b.getAttribute("aria-label") === label || b.textContent === label,
    );

  beforeEach(() => {
    l = load();
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("registers the AI tab with the Properties panel while text AI is on", () => {
    l.aiState.setAiState({ text: true, vision: false });
    const tab = l.tabs.listInspectorTabs().find((t) => t.id === "ai");
    expect(tab).toMatchObject({ label: "AI", icon: "sparkle", order: 50 });
  });

  it("hides the AI tab while text AI is off and announces each change", () => {
    const changed = jest.fn();
    l.tabs.onInspectorTabsChange(changed);
    expect(l.tabs.listInspectorTabs().some((t) => t.id === "ai")).toBe(false);

    l.aiState.setAiState({ text: true, vision: false });
    expect(changed).toHaveBeenCalledTimes(1);
    expect(l.tabs.listInspectorTabs().some((t) => t.id === "ai")).toBe(true);

    l.aiState.setAiState({ text: false, vision: false });
    expect(changed).toHaveBeenCalledTimes(2);
    expect(l.tabs.listInspectorTabs().some((t) => t.id === "ai")).toBe(false);
  });

  it("shows the host's AI-disabled error inline, with no extra button", () => {
    const editor = makeEditor(l.ext, "<p>Hello</p>");
    mount();
    editor.commands.explainDocument();
    l.ext.handleAiExplainResult({
      success: false,
      error: AI_DISABLED_MESSAGE,
    });

    const error = q(".ui-inline-error");
    expect(error?.textContent).toContain(AI_DISABLED_MESSAGE);
    const labels = Array.from(error!.querySelectorAll("button")).map(
      (b) => b.getAttribute("aria-label") ?? b.textContent?.trim(),
    );
    expect(labels.some((label) => /settings/i.test(label ?? ""))).toBe(false);
    editor.destroy();
  });

  it("shows an empty state with quick actions before any request", async () => {
    const editor = makeEditor(l.ext, "<p>Hello</p>");
    await new Promise((resolve) => setTimeout(resolve, 0));
    mount();

    expect(q(".ui-empty-state")?.textContent).toContain(
      "Ask AI about this document",
    );
    expect(button("Summarize document")).toBeDefined();
    expect(button("Clarify document")).toBeDefined();

    button("Summarize document")!.click();
    expect(l.emit).toHaveBeenCalledWith("ai:explain", {
      documentText: "Hello",
      promptName: "Summarize",
    });
    editor.destroy();
  });

  it("explain command opens the Inspector at the AI tab and shows loading with Stop", () => {
    const editor = makeEditor(l.ext, "<p>Hello world</p>");
    const handle = mount();

    expect(editor.commands.explainDocument()).toBe(true);

    expect(l.openInspector).toHaveBeenCalledWith("ai");
    expect(q(".ui-inline-progress")?.textContent).toContain(
      "Analyzing document",
    );
    expect(button("Stop")).toBeDefined();
    expect(q(".ui-empty-state")).toBeNull();
    expect(q(".ui-ai-title")?.textContent).toBe("AI Summary");
    handle.dispose();
    editor.destroy();
  });

  it("refuses a second request while one is running", () => {
    const editor = makeEditor(l.ext, "<p>Hello</p>");
    expect(editor.commands.explainDocument()).toBe(true);
    expect(editor.commands.clarifyDocument()).toBe(false);
    editor.destroy();
  });

  it("streams chunks into the assistant turn and finishes with actions", async () => {
    const editor = makeEditor(l.ext, "<p>Hello</p>");
    mount();
    editor.commands.explainDocument();

    l.ext.handleAiExplainChunk({ text: "Hi", fullText: "**Hi**" });
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const bubble = q(".ui-ai-assistant");
    expect(bubble?.classList.contains("md-prose")).toBe(true);
    expect(bubble?.querySelector("strong")?.textContent).toBe("Hi");
    expect(q(".ui-inline-progress")?.textContent).toContain("Writing");

    l.ext.handleAiExplainDone({
      fullText: "**Hi** there",
      modelName: "Model X",
    });
    expect(q(".ui-inline-progress")).toBeNull();
    expect(q(".ui-ai-assistant")?.textContent?.trim()).toBe("Hi there");
    expect(button("Copy")).toBeDefined();
    expect(button("Insert below")).toBeDefined();
    expect(q(".ui-ai-footer")?.textContent).toBe("Model X");
    expect(q(".ui-ai-compose")).not.toBeNull();
    editor.destroy();
  });

  it("Copy writes the answer to the clipboard", async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const editor = makeEditor(l.ext, "<p>Hello</p>");
    mount();
    editor.commands.explainDocument();
    l.ext.handleAiExplainDone({ fullText: "Answer" });

    button("Copy")!.click();
    expect(writeText).toHaveBeenCalledWith("Answer");
    await Promise.resolve();
    await Promise.resolve();
    // The check flash keeps the small button's 14px glyph.
    expect(
      button("Copy")!.querySelector(".codicon-check")?.classList,
    ).toContain("ui-icon-14");
    editor.destroy();
  });

  it("Insert below adds the answer to the document", async () => {
    const editor = makeEditor(l.ext, "<p>Hello</p>");
    await new Promise((resolve) => setTimeout(resolve, 0));
    mount();
    editor.commands.explainDocument();
    l.ext.handleAiExplainDone({ fullText: "Inserted answer" });

    button("Insert below")!.click();
    expect(editor.getText()).toContain("Inserted answer");
    editor.destroy();
  });

  it("Stop tells the host and keeps the text streamed so far", () => {
    const editor = makeEditor(l.ext, "<p>Hello</p>");
    mount();
    editor.commands.explainDocument();
    l.ext.handleAiExplainChunk({ text: "Par", fullText: "Partial" });

    button("Stop")!.click();

    expect(l.emit).toHaveBeenCalledWith("ai:explain-stop", {});
    expect(q(".ui-inline-progress")).toBeNull();
    expect(q(".ui-ai-assistant")?.textContent?.trim()).toBe("Partial");

    // A late chunk after Stop is ignored and a new request can start.
    l.ext.handleAiExplainChunk({ text: "x", fullText: "Partial and more" });
    expect(q(".ui-ai-assistant")?.textContent?.trim()).toBe("Partial");
    expect(editor.commands.explainDocument()).toBe(true);
    editor.destroy();
  });

  it("shows an error with Retry that repeats the request", () => {
    const editor = makeEditor(l.ext, "<p>Hello</p>");
    mount();
    editor.commands.clarifyDocument();
    l.ext.handleAiExplainResult({ success: false, error: "Model unavailable" });

    expect(q(".ui-inline-error")?.textContent).toContain("Model unavailable");
    expect(q(".ui-inline-progress")).toBeNull();
    l.emit.mockClear();

    button("Retry")!.click();

    expect(l.emit).toHaveBeenCalledWith("ai:explain", {
      documentText: "Hello",
      promptName: "Clarify",
    });
    expect(q(".ui-inline-error")).toBeNull();
    expect(q(".ui-inline-progress")).not.toBeNull();
    editor.destroy();
  });

  it("reports an empty document as an error without calling the host", () => {
    const editor = makeEditor(l.ext, "");
    mount();

    expect(editor.commands.explainDocument()).toBe(false);

    expect(q(".ui-inline-error")?.textContent).toContain("Document is empty.");
    expect(l.openInspector).toHaveBeenCalledWith("ai");
    expect(l.emit).not.toHaveBeenCalledWith("ai:explain", expect.anything());
    editor.destroy();
  });

  it("sends a follow-up with the conversation history", () => {
    const editor = makeEditor(l.ext, "<p>Hello</p>");
    mount();
    editor.commands.explainDocument();
    l.ext.handleAiExplainDone({ fullText: "Summary" });

    const input = q(".ui-ai-input") as HTMLTextAreaElement;
    input.value = "Shorter please";
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );

    expect(q(".ui-ai-user")?.textContent).toBe("Shorter please");
    expect(l.emit).toHaveBeenCalledWith("ai:explain-followup", {
      query: "Shorter please",
      history: [
        { role: "user", content: "[AI Summary]" },
        { role: "assistant", content: "Summary" },
      ],
    });
    expect(input.disabled).toBe(true);
    editor.destroy();
  });

  it("image ask opens the tab, then offers Apply alt text", async () => {
    const editor = makeEditor(l.ext, "<p>Hello</p>");
    await new Promise((resolve) => setTimeout(resolve, 0));
    mount();

    l.ext.showImageAskLoading("altText");
    expect(l.openInspector).toHaveBeenCalledWith("ai");
    expect(q(".ui-ai-title")?.textContent).toBe("Generate Alt Text");
    expect(q(".ui-inline-progress")?.textContent).toContain("Analyzing image");

    l.ext.handleImageAskResult({
      success: true,
      action: "altText",
      response: "A cat",
    });
    expect(q(".ui-ai-assistant")?.textContent?.trim()).toBe("A cat");
    expect(button("Apply alt text")).toBeDefined();
    editor.destroy();
  });

  it("image ask failure shows an error without Retry", () => {
    mount();
    l.ext.showImageAskLoading("describe");
    l.ext.handleImageAskResult({
      success: false,
      action: "describe",
      error: "Could not analyze image.",
    });
    expect(q(".ui-inline-error")?.textContent).toContain(
      "Could not analyze image.",
    );
    expect(button("Retry")).toBeUndefined();
  });

  it("keeps streaming while the tab is unmounted and redraws when remounted", () => {
    const editor = makeEditor(l.ext, "<p>Hello</p>");
    const first = mount();
    editor.commands.explainDocument();
    first.dispose();
    expect(container.childElementCount).toBe(0);

    l.ext.handleAiExplainChunk({ text: "a", fullText: "Kept text" });
    mount();

    expect(q(".ui-ai-assistant")?.textContent?.trim()).toBe("Kept text");
    expect(button("Stop")).toBeDefined();
    editor.destroy();
  });

  it("Clear conversation returns to the empty state", () => {
    const editor = makeEditor(l.ext, "<p>Hello</p>");
    mount();
    editor.commands.explainDocument();
    l.ext.handleAiExplainDone({ fullText: "Summary" });

    button("Clear conversation")!.click();

    expect(q(".ui-empty-state")).not.toBeNull();
    expect(q(".ui-ai-assistant")).toBeNull();
    editor.destroy();
  });
});
