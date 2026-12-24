/**
 * @jest-environment jsdom
 *
 * Round-trip tests for MarkdownFileLinkNode: local `.md`/`.markdown`/...
 * links parse into a `markdownFileLink` atom node (instead of a plain
 * `Link`-marked text run) and serialize back to byte-identical markdown —
 * the raw file is never rewritten with the resolved title. Non-note links
 * (http(s), mailto, images, other file types) are untouched and keep using
 * the standard `Link` mark.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import { Markdown } from "@tiptap/markdown";
import {
  MarkdownFileLinkNode,
  parseLinkMarkdownToken,
  isLocalNoteHref,
  setMarkdownFileLinkTitle,
  invalidateMarkdownFileLinkTitles,
} from "../../../webview/extensions/MarkdownFileLinkNode";

describe("isLocalNoteHref", () => {
  it("accepts relative paths to note extensions", () => {
    expect(isLocalNoteHref("./README.md")).toBe(true);
    expect(isLocalNoteHref("../docs/spec.markdown")).toBe(true);
    expect(isLocalNoteHref("notes.mdx")).toBe(true);
  });

  it("rejects external URLs even if they end in .md", () => {
    expect(isLocalNoteHref("https://example.com/README.md")).toBe(false);
    expect(isLocalNoteHref("mailto:foo@example.com")).toBe(false);
  });

  it("rejects non-note local files and anchor-only hrefs", () => {
    expect(isLocalNoteHref("./image.png")).toBe(false);
    expect(isLocalNoteHref("./report.pdf")).toBe(false);
    expect(isLocalNoteHref("#some-heading")).toBe(false);
    expect(isLocalNoteHref("")).toBe(false);
  });
});

describe("MarkdownFileLinkNode round-trip", () => {
  let editor: Editor;

  const createEditor = () => {
    return new Editor({
      extensions: [
        StarterKit.configure({ link: false }),
        Markdown,
        Link.configure({ openOnClick: false }).extend({
          parseMarkdown: parseLinkMarkdownToken,
        }),
        MarkdownFileLinkNode,
      ],
    });
  };

  afterEach(() => {
    editor?.destroy();
  });

  it("parses a local .md link into a markdownFileLink node, not a Link mark", () => {
    editor = createEditor();
    editor.commands.setContent("[README (.md)](./README.md)", {
      contentType: "markdown",
    });

    const json = editor.getJSON();
    const serialized = JSON.stringify(json);
    expect(serialized).toContain('"type":"markdownFileLink"');
    expect(serialized).not.toContain('"type":"link"');
  });

  it("stores the raw bracket text and href as attrs, not the resolved title", () => {
    editor = createEditor();
    editor.commands.setContent("[README (.md)](./README.md)", {
      contentType: "markdown",
    });

    const node = editor.getJSON().content?.[0]?.content?.[0] as {
      type?: string;
      attrs?: { href?: string; text?: string };
    };
    expect(node?.type).toBe("markdownFileLink");
    expect(node?.attrs?.href).toBe("./README.md");
    expect(node?.attrs?.text).toBe("README (.md)");
  });

  it("serializes back to byte-identical markdown (raw text preserved, not the resolved title)", () => {
    editor = createEditor();
    const source = "[README (.md)](./README.md)";
    editor.commands.setContent(source, { contentType: "markdown" });

    expect(editor.getMarkdown().trim()).toBe(source);
  });

  it("wraps hrefs containing spaces in angle brackets on serialization", () => {
    editor = createEditor();
    const source = "[My Notes](<./my notes.md>)";
    editor.commands.setContent(source, { contentType: "markdown" });

    expect(editor.getMarkdown().trim()).toBe(source);
  });

  it("leaves external links as a plain Link mark", () => {
    editor = createEditor();
    editor.commands.setContent("[Example](https://example.com)", {
      contentType: "markdown",
    });

    const json = editor.getJSON();
    const serialized = JSON.stringify(json);
    expect(serialized).toContain('"type":"link"');
    expect(serialized).not.toContain('"type":"markdownFileLink"');
  });

  it("leaves links to non-note local files (e.g. PDF) as a plain Link mark", () => {
    editor = createEditor();
    editor.commands.setContent("[Report](./report.pdf)", {
      contentType: "markdown",
    });

    const json = editor.getJSON();
    const serialized = JSON.stringify(json);
    expect(serialized).toContain('"type":"link"');
    expect(serialized).not.toContain('"type":"markdownFileLink"');
  });
});

/**
 * Regression: the broken/valid state of a note link is only known after an
 * async host round-trip (MARKDOWN_LINK_TITLE). The node is mounted before the
 * answer arrives, so it first renders as "not broken". When the answer
 * arrives, every already-mounted node for that href must have its class and
 * state attribute refreshed, not only its label text.
 */
describe("MarkdownFileLinkNode broken-state refresh", () => {
  let editor: Editor;
  let host: HTMLElement;

  const mount = (markdown: string) => {
    host = document.createElement("div");
    document.body.appendChild(host);
    editor = new Editor({
      element: host,
      extensions: [
        StarterKit.configure({ link: false }),
        Markdown,
        Link.configure({ openOnClick: false }).extend({
          parseMarkdown: parseLinkMarkdownToken,
        }),
        MarkdownFileLinkNode,
      ],
    });
    editor.commands.setContent(markdown, { contentType: "markdown" });
  };

  const linkEls = (href: string) =>
    Array.from(
      host.querySelectorAll<HTMLElement>(`[data-md-file-link-href="${href}"]`),
    );

  afterEach(() => {
    editor?.destroy();
    host?.remove();
  });

  it("renders as valid before the async title response arrives", () => {
    const href = "./pending-target.md";
    mount(`[Pending](${href})`);

    const [el] = linkEls(href);
    expect(el).toBeDefined();
    expect(el.className).toBe("markdown-file-link");
    expect(el.getAttribute("data-md-file-link-state")).toBe("valid");
  });

  it("marks every mounted link broken when a late response reports broken", () => {
    const href = "./missing-target.md";
    mount(`[Missing](${href}) and [Again](${href})`);

    const before = linkEls(href);
    expect(before).toHaveLength(2);
    before.forEach((el) =>
      expect(el.classList.contains("markdown-file-link-broken")).toBe(false),
    );

    setMarkdownFileLinkTitle(href, "missing-target.md", true);

    linkEls(href).forEach((el) => {
      expect(el.className).toBe("markdown-file-link markdown-file-link-broken");
      expect(el.getAttribute("data-md-file-link-state")).toBe("broken");
      expect(el.textContent).toBe("missing-target.md");
    });
  });

  it("clears the broken class when a later response reports the target exists", () => {
    const href = "./restored-target.md";
    mount(`[Restored](${href})`);

    setMarkdownFileLinkTitle(href, "restored-target.md", true);
    expect(linkEls(href)[0].classList).toContain("markdown-file-link-broken");

    // NOTE_INDEX change (e.g. the file was created/renamed back) invalidates
    // the cache and re-requests; the fresh response says it now resolves.
    invalidateMarkdownFileLinkTitles();
    setMarkdownFileLinkTitle(href, "Restored Title", false);

    const [el] = linkEls(href);
    expect(el.className).toBe("markdown-file-link");
    expect(el.getAttribute("data-md-file-link-state")).toBe("valid");
    expect(el.textContent).toBe("Restored Title");
  });

  it("does not touch mounted links for other hrefs", () => {
    const href = "./unrelated-a.md";
    const other = "./unrelated-b.md";
    mount(`[A](${href}) [B](${other})`);

    setMarkdownFileLinkTitle(href, "A", true);

    expect(linkEls(other)[0].className).toBe("markdown-file-link");
  });
});
