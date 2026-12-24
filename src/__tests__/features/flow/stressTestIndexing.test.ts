import { describe, expect, it } from "@jest/globals";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { GraphDatabase } from "../../../core/graph/database";
import { parseDocumentFile } from "../../../core/graph/indexer";

type DbDoc = {
  path: string;
  title: string;
};

function collectMarkdownFiles(root: string): string[] {
  const out: string[] = [];
  const visit = (dir: string): void => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(full);
        continue;
      }
      if (entry.isFile() && full.toLowerCase().endsWith(".md")) out.push(full);
    }
  };
  visit(root);
  return out.sort();
}

function toPathStem(lowerPath: string): string {
  if (lowerPath.endsWith(".markdown")) return lowerPath.slice(0, -9);
  if (lowerPath.endsWith(".md")) return lowerPath.slice(0, -3);
  return lowerPath;
}

function canResolveTarget(target: string, docs: DbDoc[]): boolean {
  const lowerTarget = target.toLowerCase();
  return docs.some((doc) => {
    const lowerTitle = doc.title.toLowerCase();
    const lowerPath = doc.path.toLowerCase();
    const stem = toPathStem(lowerPath);
    return (
      lowerTitle === lowerTarget ||
      stem === lowerTarget ||
      lowerPath === `${lowerTarget}.md` ||
      lowerPath === `${lowerTarget}.markdown` ||
      lowerPath.endsWith(`/${lowerTarget}.md`) ||
      lowerPath.endsWith(`/${lowerTarget}.markdown`)
    );
  });
}

describe("Flow stress_test indexing and resolution", () => {
  it("indexes markdown docs and resolves valid stress_test wikilinks", async () => {
    const root = path.resolve(__dirname, "fixtures/stress_test");
    const markdownFiles = collectMarkdownFiles(root);
    expect(markdownFiles.length).toBeGreaterThan(0);

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "flow-stress-"));
    const wsPath = path.join(tmpRoot, "workspace");
    fs.mkdirSync(wsPath, { recursive: true });

    const graphDb = new GraphDatabase();
    await graphDb.open(wsPath);

    for (const file of markdownFiles) {
      const relPath = path.relative(root, file).split(path.sep).join("/");
      const content = fs.readFileSync(file, "utf8");
      const parsed = parseDocumentFile(content, relPath);
      const docId = graphDb.upsertDocument(
        relPath,
        parsed.title,
        `h-${relPath}`,
      );
      graphDb.clearLinksForDocument(docId);
      for (const link of parsed.links) {
        graphDb.insertLink(docId, link.target, link.lineNumber, link.context);
      }
    }

    graphDb.resolveLinks();

    const dataDir = path.join(root, "data");
    const dataFiles = fs
      .readdirSync(dataDir)
      .filter((name) => /\.(csv|txt)$/i.test(name))
      .map((name) => path.join(dataDir, name));
    expect(dataFiles.length).toBeGreaterThanOrEqual(2);

    for (const dataPath of dataFiles) {
      const relPath = path.relative(root, dataPath).split(path.sep).join("/");
      const content = fs.readFileSync(dataPath, "utf-8");
      const parsed = parseDocumentFile(content, relPath);
      graphDb.upsertDocument(relPath, parsed.title, `h-${relPath}`);
    }
    graphDb.resolveLinks();

    expect(graphDb.getDocumentCount()).toBe(
      markdownFiles.length + dataFiles.length,
    );

    const docs = graphDb.getAllDocuments();
    const knownDocPaths = new Set(docs.map((d) => d.path));

    expect(knownDocPaths.has("note-policy/note-policy-overview.md")).toBe(true);

    const intakeOutgoing = graphDb.getOutgoingLinks("workflow/note-intake.md");
    expect(
      intakeOutgoing.some(
        (l) =>
          l.targetTitle === "message-queue" &&
          l.targetPath === "architecture/message-queue.md",
      ),
    ).toBe(true);

    const readmeOutgoing = graphDb.getOutgoingLinks("README.md");
    expect(
      readmeOutgoing.some(
        (l) =>
          l.targetTitle === "note-policy-overview" &&
          l.targetPath === "note-policy/note-policy-overview.md",
      ),
    ).toBe(true);

    const policyOverviewOutgoing = graphDb.getOutgoingLinks(
      "note-policy/note-policy-overview.md",
    );
    expect(
      policyOverviewOutgoing.some(
        (l) =>
          l.targetTitle === "soft-sync-vs-hard-sync" &&
          l.targetPath === "integrations/soft-sync-vs-hard-sync.md",
      ),
    ).toBe(true);

    const notebookOutgoing = graphDb.getOutgoingLinks(
      "notebooks/notebook-guide.md",
    );
    expect(
      notebookOutgoing.some(
        (l) =>
          l.targetTitle === "data/notebook-codes.txt" &&
          l.targetPath === "data/notebook-codes.txt",
      ),
    ).toBe(true);

    const archiveOutgoing = graphDb.getOutgoingLinks(
      "decisions/archive-reasons.md",
    );
    expect(
      archiveOutgoing.some(
        (l) =>
          l.targetTitle === "tagging-rules" &&
          l.targetPath === "note-policy/tagging-rules.md",
      ),
    ).toBe(true);
    expect(
      archiveOutgoing.some(
        (l) =>
          l.targetTitle === "linking-guidelines" &&
          l.targetPath === "note-policy/linking-guidelines.md",
      ),
    ).toBe(true);

    // Collect unresolved targets
    const unresolvedTargets: string[] = [];
    for (const doc of docs) {
      for (const link of graphDb.getOutgoingLinks(doc.path)) {
        if (!link.targetPath) unresolvedTargets.push(link.targetTitle);
      }
    }
    const uniqueUnresolved = [...new Set(unresolvedTargets)].sort();

    const falseUnresolved = uniqueUnresolved.filter((target) =>
      canResolveTarget(target, docs),
    );
    expect(falseUnresolved).toEqual([]);

    const trailingBackslashTargets = uniqueUnresolved.filter((target) =>
      target.endsWith("\\"),
    );
    expect(trailingBackslashTargets).toEqual([]);

    // Sanity checks for expected broken links in this vault.
    expect(uniqueUnresolved).toContain("backup-checklist");
    expect(uniqueUnresolved).toContain("notebook-scorecard");

    graphDb.close();
    try {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  });
});
