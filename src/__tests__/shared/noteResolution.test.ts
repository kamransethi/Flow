import {
  buildNoteIndex,
  resolveNote,
  type NoteCandidate,
} from "../../shared/noteResolution";

const notes: NoteCandidate[] = [
  { path: "docs/readme.md", title: "Docs Readme" },
  { path: "api/readme.md", title: "API Readme" },
  { path: "readme.md", title: "Project" },
  { path: "guides/setup.md", title: "Getting Started" },
  { path: "guides/deep/setup.md", title: "Deep Setup" },
  { path: "notes/unique.md", title: "Readme" },
];
const index = buildNoteIndex(notes);

describe("resolveNote — one order for every consumer", () => {
  it("matches an exact vault path first (with or without .md)", () => {
    expect(resolveNote(index, "docs/readme.md")).toMatchObject({
      status: "found",
      path: "docs/readme.md",
    });
    expect(resolveNote(index, "docs/readme")).toMatchObject({
      status: "found",
      path: "docs/readme.md",
    });
  });

  it("matches a path suffix when the target names folders", () => {
    expect(resolveNote(index, "deep/setup")).toMatchObject({
      status: "found",
      path: "guides/deep/setup.md",
    });
  });

  it("then matches the filename, case-insensitively", () => {
    expect(resolveNote(index, "Unique")).toMatchObject({
      status: "found",
      path: "notes/unique.md",
    });
  });

  it("matches a title only when no filename matches", () => {
    // "Getting Started" is only a title.
    expect(resolveNote(index, "getting started")).toMatchObject({
      status: "found",
      path: "guides/setup.md",
    });
    // "readme" is a filename (three files) — the note TITLED "Readme" must not
    // win over them (it used to: the host ranked titles above filenames).
    const r = resolveNote(index, "readme");
    expect(r.status).toBe("ambiguous");
    expect(r.candidates).toEqual([
      "api/readme.md",
      "docs/readme.md",
      "readme.md",
    ]);
  });

  it("reports not_found with no candidates", () => {
    expect(resolveNote(index, "nothing-here")).toEqual({
      status: "not_found",
      candidates: [],
    });
  });

  it("ignores an alias and a #heading", () => {
    expect(resolveNote(index, "unique#Section|shown")).toMatchObject({
      status: "found",
      path: "notes/unique.md",
    });
  });
});

describe("resolveNote — nearest-file tie-break", () => {
  it("prefers a candidate in the linking file's own folder", () => {
    const r = resolveNote(index, "readme", "docs/guide.md");
    expect(r).toMatchObject({ status: "ambiguous", path: "docs/readme.md" });
  });

  it("then the candidate with the fewest path segments", () => {
    const r = resolveNote(index, "readme", "other/place/note.md");
    expect(r).toMatchObject({ status: "ambiguous", path: "readme.md" });
  });

  it("then alphabetical", () => {
    const r = resolveNote(index, "setup", "elsewhere/x.md");
    expect(r).toMatchObject({ status: "ambiguous", path: "guides/setup.md" });
    const r2 = resolveNote(
      buildNoteIndex([
        { path: "b/x.md", title: "" },
        { path: "a/x.md", title: "" },
      ]),
      "x",
      "c/y.md",
    );
    expect(r2.path).toBe("a/x.md");
  });

  it("leaves path undefined for an ambiguous target with no linking file", () => {
    // The AI tools resolve without a linking file and must not silently
    // pick one.
    expect(resolveNote(index, "readme").path).toBeUndefined();
  });
});
