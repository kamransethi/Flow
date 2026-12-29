import * as vscode from "vscode";

jest.mock("../../../core/graph/load", () => ({
  createSnapshotCache: () => ({
    get: () => ({
      graph: {
        documents: {
          "templates/c.md": { title: "C" },
          "templates/a.md": { title: "A" },
          "templates/b.md": { title: "B" },
          "_templates/d.md": {},
          "notes/Plain.md": { title: "Plain" },
        },
      },
    }),
  }),
}));

import { readTemplateNotes } from "../../../features/home/homeSources";

describe("readTemplateNotes", () => {
  it("returns at most two sorted template notes and ignores non-template notes", () => {
    expect(vscode.workspace).toBeDefined();
    expect(readTemplateNotes("/ws")).toEqual([
      { path: "_templates/d.md", title: "d" },
      { path: "templates/a.md", title: "A" },
    ]);
  });
});
