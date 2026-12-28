/** @jest-environment jsdom */
import { buildPanelsTestEditor } from "../../extensions/panels/testEditorHelper";
import {
  pendingImagePlaceholder,
  removePendingImagePlaceholder,
  replacePendingImagePlaceholder,
} from "../../../shared/pendingImage";

describe("pending image placeholder serialization (spec 235 P0)", () => {
  it("serializes a pending upload as its token, never the base64 preview", () => {
    const element = document.createElement("div");
    document.body.appendChild(element);
    const editor = buildPanelsTestEditor(["image"], { element });
    try {
      editor.commands.setContent({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "image",
                attrs: {
                  src: "data:image/png;base64," + "A".repeat(2000),
                  "markdown-src": pendingImagePlaceholder("img-1"),
                  "data-placeholder-id": "img-1",
                  alt: "pasted",
                },
              },
            ],
          },
        ],
      });
      const markdown = editor.getMarkdown();
      expect(markdown).toContain("![pasted](flow-pending-image:img-1)");
      expect(markdown).not.toContain("data:image");
      const completed = replacePendingImagePlaceholder(
        markdown,
        "img-1",
        "./images/pasted.png",
      );
      expect(completed).toContain("![pasted](./images/pasted.png)");
      expect(completed).not.toContain("flow-pending-image");
    } finally {
      editor.destroy();
      element.remove();
    }
  });

  it("escapes whitespace destinations and removes failed uploads", () => {
    const token = pendingImagePlaceholder("img-9");
    const markdown = `# Note\n\n![pasted](${token})\n`;
    expect(
      replacePendingImagePlaceholder(markdown, "img-9", "./my images/a.png"),
    ).toBe("# Note\n\n![pasted](<./my images/a.png>)\n");
    expect(removePendingImagePlaceholder(markdown, "img-9")).toBe("# Note\n\n");
  });

  it("keeps a resized pending image's HTML src attribute valid", () => {
    const token = pendingImagePlaceholder("img-html");
    const markdown = `# Note\n\n<img src="${token}" alt="p" width="120" />\n`;
    expect(
      replacePendingImagePlaceholder(markdown, "img-html", "./my images/a.png"),
    ).toBe('# Note\n\n<img src="./my images/a.png" alt="p" width="120" />\n');
    expect(removePendingImagePlaceholder(markdown, "img-html")).toBe(
      "# Note\n\n",
    );
  });
});
