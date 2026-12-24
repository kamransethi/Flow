/** @jest-environment jsdom */
import type { JSONContent } from "@tiptap/core";
import { buildPanelsTestEditor } from "./testEditorHelper";

const SOURCE = [
  "::: panels",
  "| :info: Title A | Title B |",
  "| --- | --- |",
  "| Body A | Body B |",
  ":::",
  "",
].join("\n");

describe("panels table markdown round-trip", () => {
  it("parses the fence into a table node with displayMode: panels", () => {
    const editor = buildPanelsTestEditor(["panelsTableWrapper"]);
    editor.commands.setContent(SOURCE, { contentType: "markdown" });

    const json = editor.getJSON();
    const table = json.content?.find((n: JSONContent) => n.type === "table");
    expect(table?.attrs?.displayMode).toBe("panels");
    expect(table?.content).toHaveLength(2); // header row + body row
    const headerRow: JSONContent | undefined = table?.content?.[0];
    expect(headerRow?.content).toHaveLength(2); // two cells
    editor.destroy();
  });

  it("round-trips back to the fenced form", () => {
    const editor = buildPanelsTestEditor(["panelsTableWrapper"]);
    editor.commands.setContent(SOURCE, { contentType: "markdown" });
    const out = editor.getMarkdown();
    expect(out).toContain("::: panels");
    expect(out.trim().endsWith(":::")).toBe(true);
    expect(out).toContain(":info:");
    editor.destroy();
  });

  // C1 fix regression test. Before the fix, insertPanelsTable (and the
  // other two construction sites) built every row as plain `tableCell`s,
  // with no real `tableHeader` row. tableMarkdownSerializer's `hasHeader`
  // check (`rows[0].some(c => c.isHeader)`) was then false, so it emitted a
  // SYNTHETIC blank header line on serialization — which GFM re-parses as a
  // genuine extra header row on the next load, duplicating content on every
  // save/reload round-trip. A JSON-only assertion (just checking the
  // in-memory node shape right after `insertPanelsTable`) could not catch
  // this — the bug only appears after a REAL markdown round-trip: serialize
  // with the real `getMarkdown()` (which goes through
  // `tableMarkdownSerializer.ts`), then re-parse that string into a FRESH
  // editor the same way a reload would.
  it("insertPanelsTable survives a real markdown save/reload round-trip with no extra row", () => {
    const editor = buildPanelsTestEditor([
      "panelsCommands",
      "panelsTableWrapper",
    ]);
    expect(editor.commands.insertPanelsTable(2, 2)).toBe(true);

    // Fill in real text via real editor transactions (not a hand-built JSON
    // fixture) so the cells aren't empty — type into each of the 4 cells'
    // paragraphs, in document order, by finding each paragraph's content
    // position and inserting text there directly.
    const labels = ["Header A", "Header B", "Body A", "Body B"];
    const paragraphPositions: number[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "paragraph") {
        paragraphPositions.push(pos + 1);
        return false;
      }
      return true;
    });
    expect(paragraphPositions).toHaveLength(4);
    // Insert back-to-front, in document order per position, so an earlier
    // insertion's growth never shifts a later (not-yet-inserted) position.
    for (let i = paragraphPositions.length - 1; i >= 0; i -= 1) {
      editor.commands.insertContentAt(paragraphPositions[i], labels[i]);
    }

    const markdown = editor.getMarkdown();
    editor.destroy();

    // Simulate the reload: parse the SAME real markdown string into a
    // fresh editor via the real markdown pipeline.
    const reloaded = buildPanelsTestEditor([
      "panelsCommands",
      "panelsTableWrapper",
    ]);
    reloaded.commands.setContent(markdown, { contentType: "markdown" });
    const json = reloaded.getJSON();
    const table: JSONContent | undefined = json.content?.find(
      (n: JSONContent) => n.type === "table",
    );
    expect(table?.attrs?.displayMode).toBe("panels");
    // Exactly 2 rows survive the round-trip — no synthetic blank header row
    // was inserted, and the real header row (now genuinely `tableHeader`)
    // was not duplicated.
    expect(table?.content).toHaveLength(2);
    const headerRow: JSONContent | undefined = table?.content?.[0];
    expect(
      headerRow?.content?.every((cell) => cell.type === "tableHeader"),
    ).toBe(true);
    reloaded.destroy();
  });

  it("insertPanelsTable builds row 0 as real tableHeader cells, not synthetic", () => {
    const editor = buildPanelsTestEditor(["panelsCommands"]);
    expect(editor.commands.insertPanelsTable(2, 2)).toBe(true);
    const json = editor.getJSON();
    const table: JSONContent | undefined = json.content?.find(
      (n: JSONContent) => n.type === "table",
    );
    const rows: JSONContent[] = table?.content ?? [];
    expect(rows[0]?.content?.every((c) => c.type === "tableHeader")).toBe(true);
    expect(rows[1]?.content?.every((c) => c.type === "tableCell")).toBe(true);
    editor.destroy();
  });

  it("an ordinary table (no fence) is completely unaffected", () => {
    const editor = buildPanelsTestEditor(["panelsTableWrapper"]);
    editor.commands.setContent("| A | B |\n| --- | --- |\n| 1 | 2 |\n", {
      contentType: "markdown",
    });
    const json = editor.getJSON();
    const table = json.content?.find((n: JSONContent) => n.type === "table");
    expect(table?.attrs?.displayMode).toBe("table");
    const out = editor.getMarkdown();
    expect(out).not.toContain(":::");
    editor.destroy();
  });

  describe("cell icon <-> `:name:` first line", () => {
    const LIST_NAMES = [
      "panelsTableWrapper",
      "bulletList",
      "orderedList",
      "listItem",
      "heading",
    ];
    const SAMPLE = [
      "::: panels",
      "| :check:<br>Option A<br>Ships this sprint | :warning:<br>- one<br>- two |",
      "| ------------------------------------------ | ------------------- |",
      ":::",
    ].join("\n");

    it("parses a leading :icon: line into the panelIcon attribute, leaving the rest as content", () => {
      const editor = buildPanelsTestEditor(LIST_NAMES);
      editor.commands.setContent(SAMPLE, { contentType: "markdown" });
      const table: JSONContent | undefined = editor
        .getJSON()
        .content?.find((n: JSONContent) => n.type === "table");
      const [a, b] = table?.content?.[0]?.content ?? [];
      expect(a?.attrs?.panelIcon).toBe("check");
      expect(a?.content?.[0]?.content?.map((n) => n.type)).toEqual([
        "text",
        "hardBreak",
        "text",
      ]);
      expect(b?.attrs?.panelIcon).toBe("warning");
      expect(b?.content?.[0]?.type).toBe("bulletList");
      editor.destroy();
    });

    it("serializes panelIcon back to the same markdown", () => {
      const editor = buildPanelsTestEditor(LIST_NAMES);
      editor.commands.setContent(SAMPLE, { contentType: "markdown" });
      // `§§` is the block-join sentinel the real save path turns into <br>.
      const normalize = (md: string) =>
        md
          .replace(/§§/g, "<br>")
          .replace(/\s+\|/g, " |")
          .replace(/-+/g, "-")
          .trim();
      expect(normalize(editor.getMarkdown())).toBe(normalize(SAMPLE));
      editor.destroy();
    });

    describe("icon sets (`:icon[set:name]:` form)", () => {
      const panelWith = (iconLine: string) =>
        [
          "::: panels",
          `| ${iconLine}<br>Option A | Option B |`,
          "| --- | --- |",
          ":::",
        ].join("\n");

      const firstCell = (editor: ReturnType<typeof buildPanelsTestEditor>) => {
        const table: JSONContent | undefined = editor
          .getJSON()
          .content?.find((n: JSONContent) => n.type === "table");
        return table?.content?.[0]?.content?.[0];
      };

      // Real save/reload: setContent → getMarkdown → setContent in a fresh
      // editor → getMarkdown. Returns the panelIcon at each load and the
      // markdown at each save.
      const roundTrip = (iconLine: string) => {
        const first = buildPanelsTestEditor(LIST_NAMES);
        first.commands.setContent(panelWith(iconLine), {
          contentType: "markdown",
        });
        const icon1 = firstCell(first)?.attrs?.panelIcon;
        const saved1 = first.getMarkdown();
        first.destroy();

        const second = buildPanelsTestEditor(LIST_NAMES);
        second.commands.setContent(saved1, { contentType: "markdown" });
        const icon2 = firstCell(second)?.attrs?.panelIcon;
        const saved2 = second.getMarkdown();
        second.destroy();
        return { icon1, icon2, saved1, saved2 };
      };

      it.each([
        [":check:", "check"],
        [":icon[ph:rocket-bold]:", "ph:rocket-bold"],
        [":icon[fa6-solid:house]:", "fa6-solid:house"],
        [":icon[fa6-brands:github]:", "fa6-brands:github"],
        // Well-formed but not in any icon set: preserved verbatim (the
        // linter flags it, the widget shows a missing glyph).
        [":icon[ph:not-real]:", "ph:not-real"],
      ])("%s round-trips byte-for-byte through save/reload", (line, id) => {
        const { icon1, icon2, saved1, saved2 } = roundTrip(line);
        expect(icon1).toBe(id);
        expect(icon2).toBe(id);
        expect(saved1).toContain(`| ${line}<br>Option A |`);
        expect(saved2).toBe(saved1);
      });

      it("leaves an unsupported set (`:icon[mdi:home]:`) as plain cell text", () => {
        const editor = buildPanelsTestEditor(LIST_NAMES);
        editor.commands.setContent(panelWith(":icon[mdi:home]:"), {
          contentType: "markdown",
        });
        const cell = firstCell(editor);
        expect(cell?.attrs?.panelIcon).toBeNull();
        expect(cell?.content?.[0]?.content?.[0]?.text).toBe(":icon[mdi:home]:");
        const saved = editor.getMarkdown();
        editor.destroy();

        const reloaded = buildPanelsTestEditor(LIST_NAMES);
        reloaded.commands.setContent(saved, { contentType: "markdown" });
        expect(firstCell(reloaded)?.attrs?.panelIcon).toBeNull();
        expect(reloaded.getMarkdown()).toBe(saved);
        reloaded.destroy();
      });
    });

    it("does not treat an icon-like first line as an icon in an ordinary table", () => {
      const editor = buildPanelsTestEditor(LIST_NAMES);
      editor.commands.setContent("| :check:<br>x |\n| --- |\n| y |\n", {
        contentType: "markdown",
      });
      const table: JSONContent | undefined = editor
        .getJSON()
        .content?.find((n: JSONContent) => n.type === "table");
      expect(table?.content?.[0]?.content?.[0]?.attrs?.panelIcon).toBeNull();
      editor.destroy();
    });
  });
});
