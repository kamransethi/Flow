import {
  COMMAND_GROUP_LABELS,
  EDITOR_COMMAND_META,
} from "../../shared/editorCommandMeta";
import {
  blockHandleCommands,
  buildCatalogue,
  flattenCatalogue,
  highlightSegments,
  toCommandId,
} from "../../webview/core/blockMenuModel";
import { setAiState } from "../../webview/core/aiState";

const labels = (query: string, surface: "blockMenu" | "slash" = "blockMenu") =>
  flattenCatalogue(buildCatalogue(surface, query)).map((meta) => meta.label);

describe("buildCatalogue", () => {
  it.each(["blockMenu", "slash"] as const)(
    "lists every registry command for the %s surface exactly once",
    (surface) => {
      const expected = EDITOR_COMMAND_META.filter((meta) =>
        (meta.surfaces as readonly string[]).includes(surface),
      )
        .map((meta) => meta.id)
        .sort();
      const actual = flattenCatalogue(buildCatalogue(surface))
        .map((meta) => meta.id)
        .sort();
      expect(actual).toEqual(expected);
      expect(new Set(actual).size).toBe(actual.length);
    },
  );

  it("groups by the block-menu headings when there is no query", () => {
    const sections = buildCatalogue("blockMenu");
    const headings = sections.map((section) => section.heading);
    expect(headings.every(Boolean)).toBe(true);
    expect(new Set(headings).size).toBe(headings.length);
    for (const section of sections) {
      const groups = new Set(section.commands.map((meta) => meta.group));
      expect(groups.size).toBe(1);
      expect(section.heading).toBe(COMMAND_GROUP_LABELS[[...groups][0]]);
    }
  });

  it("returns one flat ranked section for a query", () => {
    const sections = buildCatalogue("blockMenu", "table");
    expect(sections).toHaveLength(1);
    expect(sections[0].heading).toBeUndefined();
  });

  it("returns nothing when no command matches", () => {
    expect(buildCatalogue("blockMenu", "zzzzqqq")).toEqual([]);
  });

  it("ranks 'tbl' to Table first", () => {
    expect(labels("tbl")[0]).toBe("Insert table");
  });

  it("finds Mermaid by name", () => {
    expect(labels("mermaid")).toEqual(["Insert Mermaid diagram"]);
  });

  it("finds Heading 2 for 'h2'", () => {
    expect(labels("h2")[0]).toBe("Heading 2");
  });

  it("ranks the same way on the slash surface", () => {
    expect(labels("tbl", "slash")[0]).toBe("Insert table");
  });
});

describe("toCommandId", () => {
  it("accepts registry ids and rejects others", () => {
    expect(toCommandId("table.insertDefault")).toBe("table.insertDefault");
    expect(toCommandId("table.nope")).toBeNull();
  });
});

describe("highlightSegments", () => {
  const join = (segments: ReturnType<typeof highlightSegments>) =>
    segments.map((s) => (s.match ? `[${s.text}]` : s.text)).join("");

  it("returns the text untouched without a query", () => {
    expect(highlightSegments("Insert table", "")).toEqual([
      { text: "Insert table", match: false },
    ]);
  });

  it("marks a substring", () => {
    expect(join(highlightSegments("Insert table", "tab"))).toBe(
      "Insert [tab]le",
    );
  });

  it("marks skipped letters in order", () => {
    expect(join(highlightSegments("Insert table", "tbl"))).toBe(
      "Insert [t]a[bl]e",
    );
  });

  it("marks each word of a multi-word query", () => {
    expect(join(highlightSegments("Insert table", "ins tab"))).toBe(
      "[Ins]ert [tab]le",
    );
  });
});

describe("blockHandleCommands", () => {
  afterEach(() => setAiState({ text: false, vision: false }));

  it("never offers Ask agent", () => {
    for (const text of [false, true]) {
      setAiState({ text, vision: false });
      expect(blockHandleCommands(true).actions.map((m) => m.id)).not.toContain(
        "block.askAgent",
      );
    }
  });

  it("offers turn-into, actions and a danger delete for a text block", () => {
    setAiState({ text: true, vision: false });
    const model = blockHandleCommands(true);
    expect(model.turnInto.length).toBeGreaterThan(0);
    expect(model.turnInto[0].group).toBe("text");
    expect(model.actions.map((meta) => meta.id)).toEqual([
      "block.duplicate",
      "block.moveUp",
      "block.moveDown",
      "block.copyLink",
      "block.properties",
    ]);
    expect(model.danger.map((meta) => meta.id)).toEqual(["block.delete"]);
    expect(model.danger.every((meta) => meta.danger)).toBe(true);
  });

  it("has no turn-into for blocks that are not text", () => {
    const model = blockHandleCommands(false);
    expect(model.turnInto).toEqual([]);
    expect(model.danger.map((meta) => meta.id)).toEqual(["block.delete"]);
  });
});
