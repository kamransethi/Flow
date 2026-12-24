import type {
  ProseMirrorJSON,
  WalkContext,
} from "../../../../features/documentSerializer/types";
import { visitHtml as visitGenericHtml } from "../../../../features/documentSerializer/extensions/genericHtml/serialize";
import { visitHtml as visitGithubAlert } from "../../../../features/documentSerializer/extensions/githubAlert/serialize";
import { visitHtml as visitHtmlComment } from "../../../../features/documentSerializer/extensions/htmlComment/serialize";
import { visitHtml as visitLinkedContent } from "../../../../features/documentSerializer/extensions/linkedContent/serialize";
import {
  visitHtml as visitTaskList,
  visitHtmlItem,
} from "../../../../features/documentSerializer/extensions/taskList/serialize";
import { visitHtml as visitTocBlock } from "../../../../features/documentSerializer/extensions/tocBlock/serialize";
import { visitHtml as visitWikilink } from "../../../../features/documentSerializer/extensions/wikilink/serialize";

const ctx = (): WalkContext => ({ assets: new Map(), localImages: new Map() });
const walk = (_child: ProseMirrorJSON) => "";

describe("extension HTML serializers", () => {
  it("passes raw generic HTML through", () => {
    expect(
      visitGenericHtml({ attrs: { rawHtml: "<kbd>Ctrl</kbd>" } }, ctx(), walk),
    ).toBe("<kbd>Ctrl</kbd>");
  });

  it("renders github alerts with their type class and data attribute", () => {
    const out = visitGithubAlert(
      {
        attrs: { alertType: "WARNING" },
        content: [{ type: "text", text: "x" }],
      },
      ctx(),
      (c) => c.text ?? "",
    );
    expect(out).toContain("github-alert-warning");
    expect(out).toContain('data-alert-type="WARNING"');
    expect(out).toContain("x");
  });

  it("passes HTML comments through verbatim", () => {
    expect(
      visitHtmlComment(
        { content: [{ type: "text", text: "<!-- TODO -->" }] },
        ctx(),
        walk,
      ),
    ).toBe("<!-- TODO -->");
  });

  it("renders wikilinks as local anchors with heading fragments", () => {
    expect(
      visitWikilink(
        {
          attrs: {
            identifier: "docs/A & B#Section",
            alias: "Shown",
            broken: false,
            embedded: false,
          },
        },
        ctx(),
        walk,
      ),
    ).toBe(
      '<a class="wikilink-link" href="docs/A &amp; B.md#Section">Shown</a>',
    );
  });

  it("renders task lists and items as checkboxes", () => {
    const list = visitTaskList(
      { content: [{ type: "taskItem", attrs: { checked: true } }] },
      ctx(),
      () => "<p>Ship it</p>",
    );
    expect(list).toBe('<ul class="task-list"><p>Ship it</p></ul>');
    const item = visitHtmlItem(
      {
        attrs: { checked: true },
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Ship it" }] },
        ],
      },
      ctx(),
      (c) => (c.type === "paragraph" ? "<p>Ship it</p>" : ""),
    );
    expect(item).toContain("☑");
    expect(item).toContain("Ship it");
  });

  it("renders TOC blocks as a placeholder with their level", () => {
    const out = visitTocBlock(
      {
        attrs: { language: "toc" },
        content: [{ type: "text", text: "level: 3" }],
      },
      ctx(),
      walk,
    );
    expect(out).toContain("toc-placeholder");
    expect(out).toContain('data-max-level="3"');
  });

  it("renders linked spreadsheets as tables and linked files as placeholders", () => {
    const table = visitLinkedContent(
      {
        attrs: {
          format: "spreadsheet",
          mode: "inline",
          filePath: null,
          name: null,
        },
        content: [{ type: "text", text: "a,b\n1,2" }],
      },
      ctx(),
      walk,
    );
    expect(table).toContain("<table>");
    expect(table).toContain("<td>2</td>");
    const external = visitLinkedContent(
      {
        attrs: {
          format: "xlsx",
          mode: "external",
          filePath: "a.xlsx",
          name: "a.xlsx",
        },
        content: [],
      },
      ctx(),
      walk,
    );
    expect(external).toContain("a.xlsx");
  });
});
