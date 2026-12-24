/**
 * Spec 125 (review 6.5): the Writing view rows for the active note.
 */
import { computeWritingRows } from "../../features/writingRows";
import {
  getFlowStatus,
  resetFlowStatusForTests,
  type WritingStatus,
} from "../../services/flowStatusState";

const NOTE = {
  fileName: "notes.md",
  words: 1234,
  characters: 6000,
  readingTime: 7,
};

function writing(patch: Partial<WritingStatus> = {}): WritingStatus {
  return {
    ...getFlowStatus().writing,
    note: NOTE,
    skillName: "flow-markdown",
    skillLabel: "Markdown skill",
    ...patch,
  };
}

function row(rows: ReturnType<typeof computeWritingRows>, id: string) {
  const found = rows.find((r) => r.id === id);
  if (!found) throw new Error(`no row ${id}`);
  return found;
}

beforeEach(() => resetFlowStatusForTests());

describe("computeWritingRows", () => {
  it("shows word count, reading time, spell check, dictionary and syntax rows", () => {
    const rows = computeWritingRows(writing({ userDictionaryCount: 12 }));
    expect(rows.map((r) => r.id)).toEqual([
      "words",
      "readingTime",
      "spellCheck",
      "userDictionary",
      "markdownSyntax",
      "skillsLibrary",
    ]);
    expect(row(rows, "words").description).toBe("1,234");
    expect(row(rows, "words").command?.command).toBe("flow.showDetailedStats");
    expect(row(rows, "readingTime").description).toBe("~7 min");
    expect(row(rows, "spellCheck").description).toBe("On · en-US");
    expect(row(rows, "spellCheck").command?.command).toBe(
      "flow.spellCheck.toggle",
    );
    expect(row(rows, "userDictionary").description).toBe("12 words");
    expect(row(rows, "userDictionary").command?.command).toBe(
      "flow.openUserDictionary",
    );
    expect(row(rows, "markdownSyntax").description).toBe("No problems");
    expect(row(rows, "markdownSyntax").command).toBeUndefined();
  });

  it("shows the selected word count", () => {
    const rows = computeWritingRows(
      writing({ note: { ...NOTE, selectedWords: 5 } }),
    );
    expect(row(rows, "words").description).toBe("5 selected of 1,234");
  });

  it("shows spell check off", () => {
    const r = row(
      computeWritingRows(writing({ spellCheckEnabled: false })),
      "spellCheck",
    );
    expect(r.description).toBe("Off");
    expect(r.icon).toBe("circle-slash");
  });

  it("counts Markdown syntax problems and links to the Problems panel", () => {
    const r = row(
      computeWritingRows(writing({ markdownProblems: 1 })),
      "markdownSyntax",
    );
    expect(r.description).toBe("1 problem");
    expect(r.icon).toBe("warning");
    expect(r.command?.command).toBe("workbench.actions.view.problems");
  });

  it("shows syntax checks off", () => {
    const rows = computeWritingRows(
      writing({ markdownValidationEnabled: false, markdownProblems: 3 }),
    );
    expect(row(rows, "markdownSyntax").description).toBe("Checks off");
  });

  it("offers Add Markdown skill when missing", () => {
    const r = row(
      computeWritingRows(writing({ skill: "missing" })),
      "agentSkill",
    );
    expect(r.description).toBe("Missing · Add Markdown skill");
    expect(r.command).toEqual({
      command: "flow.agentMarkdown.addSkill",
      title: "Add Markdown skill",
      arguments: ["flow-markdown"],
    });
  });

  it("offers the recommended skill by its label (spec 159)", () => {
    const r = row(
      computeWritingRows(
        writing({
          note: undefined,
          skill: "missing",
          skillName: "flow-presentation",
          skillLabel: "Presentation skill",
        }),
      ),
      "agentSkill",
    );
    expect(r.description).toBe("Missing · Add Presentation skill");
    expect(r.command?.arguments).toEqual(["flow-presentation"]);
  });

  it("offers Update when outdated and no action when current", () => {
    expect(
      row(computeWritingRows(writing({ skill: "outdated" })), "agentSkill")
        .command?.title,
    ).toBe("Update Markdown skill");
    const current = row(
      computeWritingRows(writing({ skill: "current" })),
      "agentSkill",
    );
    expect(current.description).toBe("Up to date · Markdown skill");
    expect(current.command).toBeUndefined();
  });

  it("omits the skill row when not applicable", () => {
    expect(
      computeWritingRows(writing()).some((r) => r.id === "agentSkill"),
    ).toBe(false);
  });

  it("without an active note keeps spell check rows and drops note rows", () => {
    expect(
      computeWritingRows(writing({ note: undefined })).map((r) => r.id),
    ).toEqual(["noNote", "spellCheck", "userDictionary", "skillsLibrary"]);
  });

  it("always offers the Skills Library (spec 157)", () => {
    const rows = computeWritingRows(writing({ note: undefined }));
    expect(row(rows, "skillsLibrary")).toMatchObject({
      label: "Skills library",
      description: "Find more skills",
      command: { command: "flow.skills.openLibrary" },
    });
  });
});
