/**
 * @jest-environment jsdom
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import Link from "@tiptap/extension-link";
import { CustomImage } from "../../webview/extensions/customImage";
import {
  mountAuditSection,
  renderAuditIssues,
} from "../../webview/features/auditSection";
import type { AuditIssue } from "../../webview/core/auditDocument";
import { requestFilePickerForIssue } from "../../webview/core/auditDocument";
import { dispatchHostMessage } from "../../webview/core/hostMessageRouter";
import { MessageType } from "../../shared/messageTypes";

let mockVscodeApi: { postMessage: jest.Mock };

const LINK_HTML = '<p><a href="missing.md">Text</a></p>';

function linkIssue(overrides: Partial<AuditIssue> = {}): AuditIssue {
  return {
    type: "link",
    message: "Linked file not found: missing.md",
    target: "missing.md",
    pos: 1,
    nodeSize: 5,
    ...overrides,
  };
}

describe("Audit section", () => {
  let editor: Editor;
  let container: HTMLElement;
  let onChange: jest.Mock;

  const render = (
    issues: AuditIssue[],
    pickFile?: (type: string) => Promise<string | null>,
  ) =>
    renderAuditIssues(container, editor, issues, {
      onChange,
      pickFile: pickFile as never,
    });
  const items = () => container.querySelectorAll(".ui-issue");
  const role = <T extends HTMLElement>(name: string): T =>
    container.querySelector(`[data-role="${name}"]`) as T;

  beforeEach(() => {
    document.body.innerHTML = '<div id="editor"></div><div id="host"></div>';
    container = document.getElementById("host") as HTMLElement;
    onChange = jest.fn();
    mockVscodeApi = { postMessage: jest.fn() };
    (window as any).vscode = mockVscodeApi;

    editor = new Editor({
      element: document.getElementById("editor") as HTMLElement,
      extensions: [
        StarterKit,
        CustomImage,
        Link,
        Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
      ],
      content: LINK_HTML,
    });
  });

  afterEach(() => {
    editor.destroy();
    delete (window as any).vscode;
    delete (window as any).resolveImagePath;
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  describe("findings", () => {
    it("shows the shared empty state when there are no findings", () => {
      render([]);

      expect(
        container.querySelector(".ui-empty-state-title")?.textContent,
      ).toBe("No audit findings");
      expect(items()).toHaveLength(0);
    });

    it("uses no inline styles, raw z-index or hex colours", () => {
      render([linkIssue({ suggestions: ["found.md"] })]);

      expect(container.querySelectorAll("[style]")).toHaveLength(0);
    });

    it("renders one suggestion button per suggestion, labelled by file name", () => {
      render([
        {
          type: "image",
          message: "Image file not found: missing.png",
          target: "missing.png",
          suggestions: ["images/found-a.png", "assets/found-c.png"],
          pos: 1,
          nodeSize: 1,
        },
      ]);

      const buttons = container.querySelectorAll('[data-role="suggestion"]');
      expect(Array.from(buttons).map((b) => b.textContent)).toEqual([
        "found-a.png",
        "found-c.png",
      ]);
      expect(buttons[0].getAttribute("title")).toBe("images/found-a.png");
    });

    it("labels heading suggestions with a hint", () => {
      render([
        {
          type: "heading",
          message: "Heading anchor not found: #old-title",
          target: "old-title",
          suggestions: ["new-title"],
          pos: 1,
          nodeSize: 5,
        },
      ]);

      expect(container.querySelector(".ui-issues-note")?.textContent).toMatch(
        /renamed|updated/i,
      );
      expect(role("browse")).toBeNull();
    });
  });

  describe("fixing", () => {
    it("applies a link suggestion and removes only that finding", () => {
      editor.commands.setContent(
        '<p><a href="missing.md">T</a><a href="missing2.md">T2</a></p>',
        { emitUpdate: false },
      );
      render([
        linkIssue({ suggestions: ["found.md"] }),
        linkIssue({ target: "missing2.md", suggestions: ["found2.md"] }),
      ]);
      expect(items()).toHaveLength(2);

      role<HTMLButtonElement>("suggestion").click();

      expect(editor.getHTML()).toContain("found.md");
      expect(editor.getHTML()).toContain("missing2.md");
      expect(items()).toHaveLength(1);
      expect(onChange).toHaveBeenCalledWith(1);
    });

    it("applies an image suggestion", () => {
      editor.commands.setContent('<p><img src="missing.png" /></p>', {
        emitUpdate: false,
      });
      render([
        {
          type: "image",
          message: "Image source not found",
          target: "missing.png",
          suggestions: ["found.png"],
          pos: 1,
          nodeSize: 1,
        },
      ]);

      role<HTMLButtonElement>("suggestion").click();

      expect(editor.getHTML()).toContain("found.png");
      expect(items()).toHaveLength(0);
    });

    it("shows the empty state after the last finding is fixed", () => {
      render([linkIssue({ suggestions: ["found.md"] })]);

      role<HTMLButtonElement>("suggestion").click();

      expect(onChange).toHaveBeenCalledWith(0);
      expect(container.querySelector(".ui-empty-state")).not.toBeNull();
    });

    it("offers a manual fix field and applies the typed value", () => {
      render([linkIssue()]);
      const input = role<HTMLInputElement>("manual-input");
      const apply = role<HTMLButtonElement>("manual-fix");

      expect(input.placeholder).toContain("Fix link");
      expect(apply.textContent).toBe("Apply fix");

      input.value = "correct.md";
      apply.click();

      expect(editor.getHTML()).toContain("correct.md");
      expect(items()).toHaveLength(0);
    });

    it("ignores an empty manual value", () => {
      render([linkIssue()]);

      role<HTMLButtonElement>("manual-fix").click();

      expect(items()).toHaveLength(1);
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe("browse", () => {
    it.each([
      ["image", "image"],
      ["link", "any"],
    ] as const)(
      "asks the host for a %s file with type %s",
      (type, fileType) => {
        render([linkIssue({ type })]);

        role<HTMLButtonElement>("browse").click();

        expect(mockVscodeApi.postMessage).toHaveBeenCalledWith(
          expect.objectContaining({
            type: MessageType.AUDIT_PICK_FILE,
            fileType,
          }),
        );
      },
    );

    it("routes the host's pick reply to the waiting request", async () => {
      const picked = requestFilePickerForIssue("image");
      const { requestId } = mockVscodeApi.postMessage.mock.calls[0][0];

      dispatchHostMessage(
        {
          type: MessageType.AUDIT_PICK_FILE_RESULT,
          requestId,
          path: "./media/new.png",
        },
        {
          getEditor: () => editor,
          vscode: mockVscodeApi,
          getCurrentFrontmatter: () => null,
        } as never,
      );

      await expect(picked).resolves.toBe("./media/new.png");
    });

    it("applies the picked file and removes the finding", async () => {
      render([linkIssue()], () => Promise.resolve("picked.md"));

      role<HTMLButtonElement>("browse").click();
      await Promise.resolve();
      await Promise.resolve();

      expect(editor.getHTML()).toContain("picked.md");
      expect(items()).toHaveLength(0);
    });

    it("keeps the finding when the picker is cancelled", async () => {
      render([linkIssue()], () => Promise.resolve(null));

      role<HTMLButtonElement>("browse").click();
      await Promise.resolve();
      await Promise.resolve();

      expect(items()).toHaveLength(1);
    });
  });

  describe("suggestion preview", () => {
    const hover = (el: Element) =>
      el.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false }));

    it("shows an image preview in a shared hover card", async () => {
      jest.useFakeTimers();
      (window as any).resolveImagePath = jest
        .fn()
        .mockResolvedValue("resolved-image.png");
      render([
        {
          type: "image",
          message: "Image file not found",
          target: "missing.png",
          suggestions: ["assets/missing.png"],
          pos: 1,
          nodeSize: 5,
        },
      ]);

      hover(role("suggestion"));
      jest.advanceTimersByTime(200);
      await Promise.resolve();
      await Promise.resolve();

      const card = document.querySelector(".ui-hovercard") as HTMLElement;
      expect(card.textContent).toContain("Image preview");
      expect(card.querySelector("img")?.getAttribute("src")).toBe(
        "resolved-image.png",
      );
    });

    it("shows the path for non-image suggestions", () => {
      jest.useFakeTimers();
      render([linkIssue({ suggestions: ["docs/missing.md"] })]);

      hover(role("suggestion"));
      jest.advanceTimersByTime(200);

      const card = document.querySelector(".ui-hovercard") as HTMLElement;
      expect(card.textContent).toContain("File preview");
      expect(card.textContent).toContain("docs/missing.md");
    });

    it("removes the card with the finding when a suggestion is applied", () => {
      jest.useFakeTimers();
      render([linkIssue({ suggestions: ["docs/missing.md"] })]);
      hover(role("suggestion"));
      jest.advanceTimersByTime(200);
      expect(document.querySelector(".ui-hovercard")).not.toBeNull();

      role<HTMLButtonElement>("suggestion").click();

      expect(document.querySelector(".ui-hovercard")).toBeNull();
    });
  });

  describe("section states", () => {
    const flush = async () => {
      await Promise.resolve();
      await Promise.resolve();
    };

    it("shows progress while checking and reports an unknown count", () => {
      const setCount = jest.fn();
      mountAuditSection(
        container,
        { getEditor: () => editor, setCount },
        { run: () => new Promise(() => undefined) },
      );

      expect(container.querySelector(".ui-inline-progress")).not.toBeNull();
      expect(setCount).toHaveBeenLastCalledWith(null);
    });

    it("lists findings and reports their count", async () => {
      const setCount = jest.fn();
      mountAuditSection(
        container,
        { getEditor: () => editor, setCount },
        { run: () => Promise.resolve([linkIssue(), linkIssue()]) },
      );
      await flush();

      expect(items()).toHaveLength(2);
      expect(setCount).toHaveBeenLastCalledWith(2);
    });

    it("reports zero for a healthy document", async () => {
      const setCount = jest.fn();
      mountAuditSection(
        container,
        { getEditor: () => editor, setCount },
        { run: () => Promise.resolve([]) },
      );
      await flush();

      expect(setCount).toHaveBeenLastCalledWith(0);
      expect(container.querySelector(".ui-empty-state")).not.toBeNull();
    });

    it("shows an inline error with Retry that checks again", async () => {
      const run = jest
        .fn()
        .mockRejectedValueOnce(new Error("host unavailable"))
        .mockResolvedValueOnce([]);
      const setCount = jest.fn();
      mountAuditSection(
        container,
        { getEditor: () => editor, setCount },
        { run },
      );
      await flush();

      expect(
        container.querySelector(".ui-inline-error")?.textContent,
      ).toContain("host unavailable");
      expect(setCount).toHaveBeenLastCalledWith(null);

      container
        .querySelector<HTMLButtonElement>(".ui-inline-error button")!
        .click();
      await flush();

      expect(run).toHaveBeenCalledTimes(2);
      expect(container.querySelector(".ui-inline-error")).toBeNull();
      expect(setCount).toHaveBeenLastCalledWith(0);
    });

    it("explains when there is no document", () => {
      const setCount = jest.fn();
      mountAuditSection(
        container,
        { getEditor: () => null, setCount },
        { run: jest.fn() },
      );

      expect(
        container.querySelector(".ui-empty-state-title")?.textContent,
      ).toBe("No document to check");
    });

    it("flags a stale result after the document changes and clears it on recheck", async () => {
      const run = jest.fn().mockResolvedValue([]);
      const section = mountAuditSection(
        container,
        { getEditor: () => editor, setCount: jest.fn() },
        { run },
      );
      await flush();

      section.refresh();
      expect(container.querySelector(".ui-issues-stale")).toBeNull();

      editor.commands.insertContent("more");
      section.refresh();
      expect(container.querySelector(".ui-issues-stale")).not.toBeNull();

      section.recheck();
      await flush();
      expect(container.querySelector(".ui-issues-stale")).toBeNull();
      expect(run).toHaveBeenCalledTimes(2);
    });

    it("ignores a result that arrives after dispose", async () => {
      let resolve!: (issues: AuditIssue[]) => void;
      const setCount = jest.fn();
      const section = mountAuditSection(
        container,
        { getEditor: () => editor, setCount },
        { run: () => new Promise((r) => (resolve = r)) },
      );

      section.dispose();
      resolve([linkIssue()]);
      await flush();

      expect(container.children).toHaveLength(0);
      expect(setCount).not.toHaveBeenCalledWith(1);
    });
  });
});
