import * as os from "os";
import * as fs from "fs";
import * as path from "path";
import { describe, expect, it, beforeAll, afterAll } from "@jest/globals";
import { GraphDatabase } from "../../../core/graph/database";
import { parseMarkdownFile } from "../../../core/graph/indexer";
import { buildScopedGraphPayload } from "../../../features/flow/graphProjection";
import { createProjectionContext } from "./graphTestUtils";

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "flow-attach-test-"));
const WORKSPACE_PATH = path.join(TMP_ROOT, "workspace");

beforeAll(() => {
  fs.mkdirSync(WORKSPACE_PATH, { recursive: true });
});
afterAll(() => {
  try {
    fs.rmSync(TMP_ROOT, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
});

describe("graph attachments", () => {
  it("resolves wikilinks to csv/txt resources and projects attachment nodes", async () => {
    const graphDb = new GraphDatabase();
    await graphDb.open(WORKSPACE_PATH);

    const md = parseMarkdownFile(
      "See [[data/notebook-codes.txt]] and [[data/sample-notes.csv]].",
      "note.md",
    );
    const docId = graphDb.upsertDocument("note.md", md.title, "h1");
    graphDb.clearLinksForDocument(docId);
    for (const link of md.links) {
      graphDb.insertLink(docId, link.target, link.lineNumber, link.context);
    }

    graphDb.upsertDocument("data/notebook-codes.txt", "notebook-codes", "h2");
    graphDb.upsertDocument("data/sample-notes.csv", "sample-notes", "h3");
    graphDb.resolveLinks();

    const outgoing = graphDb.getOutgoingLinks("note.md");
    expect(outgoing).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          targetTitle: "data/notebook-codes.txt",
          targetPath: "data/notebook-codes.txt",
        }),
        expect.objectContaining({
          targetTitle: "data/sample-notes.csv",
          targetPath: "data/sample-notes.csv",
        }),
      ]),
    );

    const ws = "/vault";
    const payload = buildScopedGraphPayload(
      [
        createProjectionContext(
          ws,
          graphDb.getAllDocuments(),
          {
            "note.md": outgoing,
          },
          {},
        ),
      ],
      [ws],
      "index_changed",
    );

    const attachmentNodes = payload.graph.nodes.filter(
      (n) =>
        n.uri?.includes("notebook-codes.txt") ||
        n.uri?.includes("sample-notes.csv"),
    );
    expect(attachmentNodes).toHaveLength(2);
    expect(
      payload.graph.edges.some((e) =>
        e.targetNodeId.includes("notebook-codes.txt"),
      ),
    ).toBe(true);

    graphDb.close();
  });
});
