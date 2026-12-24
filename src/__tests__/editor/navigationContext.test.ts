/** @jest-environment node */

/**
 * Unit tests for src/editor/utils/navigationContext.ts
 *
 * Tests the shared buildNavigationResponse() helper.
 */

import * as path from "path";
import * as fs from "fs";
import * as os from "os";
import { GraphDatabase } from "../../core/graph/database";
import { buildNavigationResponse } from "../../editor/utils/navigationContext";

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "nav-ctx-test-"));
}

describe("buildNavigationResponse", () => {
  let db: GraphDatabase;
  let tempDir: string;
  let ws: string;

  beforeEach(async () => {
    tempDir = makeTempDir();
    ws = path.join(tempDir, "ws");
    fs.mkdirSync(ws, { recursive: true });
    db = new GraphDatabase();
    await db.open(ws);
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("returns empty arrays for a doc with no links", () => {
    db.upsertDocument("notes/alpha.md", "Alpha", "h1");

    const result = buildNavigationResponse(db, "notes/alpha.md", ws);
    expect(result.outgoing).toHaveLength(0);
    expect(result.backlinks).toHaveLength(0);
  });

  it("outgoing: resolved link has broken=false", () => {
    db.upsertDocument("notes/beta.md", "Beta", "h2");
    const alphaId = db.upsertDocument("notes/alpha.md", "Alpha", "h1");
    db.insertLink(
      alphaId,
      "notes/beta.md",
      1,
      "ctx",
      "notes/beta.md",
      "markdown",
    );
    db.resolveLinks();

    // Create the file on disk so existsSync passes
    fs.mkdirSync(path.join(ws, "notes"), { recursive: true });
    fs.writeFileSync(path.join(ws, "notes/beta.md"), "# Beta");

    const result = buildNavigationResponse(db, "notes/alpha.md", ws);
    expect(result.outgoing).toHaveLength(1);
    expect(result.outgoing[0].broken).toBe(false);
    expect(result.outgoing[0].notePath).toBe("notes/beta.md");
  });

  it("outgoing: link to missing file has broken=true", () => {
    const alphaId = db.upsertDocument("notes/alpha.md", "Alpha", "h1");
    // Insert a resolved link to a path that doesn't exist on disk
    db.insertLink(
      alphaId,
      "notes/missing.md",
      1,
      "ctx",
      "notes/missing.md",
      "markdown",
    );
    db.resolveLinks();

    const result = buildNavigationResponse(db, "notes/alpha.md", ws);
    const link = result.outgoing.find((l) => l.notePath.includes("missing"));
    expect(link).toBeDefined();
    expect(link!.broken).toBe(true);
  });

  it("backlinks: docs linking to target appear in backlinks", () => {
    db.upsertDocument("notes/alpha.md", "Alpha", "h1");
    const betaId = db.upsertDocument("notes/beta.md", "Beta", "h2");
    db.insertLink(
      betaId,
      "notes/alpha.md",
      3,
      "see alpha",
      "notes/alpha.md",
      "markdown",
    );
    db.resolveLinks();

    const result = buildNavigationResponse(db, "notes/alpha.md", ws);
    expect(result.backlinks).toHaveLength(1);
    expect(result.backlinks[0].notePath).toBe("notes/beta.md");
    expect(result.backlinks[0].broken).toBe(false);
  });

  it("backlinks: multiple links from same source counted as occurrenceCount", () => {
    db.upsertDocument("notes/alpha.md", "Alpha", "h1");
    const betaId = db.upsertDocument("notes/beta.md", "Beta", "h2");
    // Two links from beta to alpha
    db.insertLink(
      betaId,
      "notes/alpha.md",
      1,
      "first ref",
      "notes/alpha.md",
      "markdown",
    );
    db.insertLink(
      betaId,
      "notes/alpha.md",
      5,
      "second ref",
      "notes/alpha.md",
      "markdown",
    );
    db.resolveLinks();

    const result = buildNavigationResponse(db, "notes/alpha.md", ws);
    expect(result.backlinks).toHaveLength(1);
    expect(result.backlinks[0].occurrenceCount).toBe(2);
  });

  it("outgoing: duplicate links to same target aggregated by occurrenceCount", () => {
    db.upsertDocument("notes/beta.md", "Beta", "h2");
    const alphaId = db.upsertDocument("notes/alpha.md", "Alpha", "h1");
    db.insertLink(
      alphaId,
      "notes/beta.md",
      1,
      "first",
      "notes/beta.md",
      "markdown",
    );
    db.insertLink(
      alphaId,
      "notes/beta.md",
      4,
      "second",
      "notes/beta.md",
      "markdown",
    );
    db.resolveLinks();

    fs.mkdirSync(path.join(ws, "notes"), { recursive: true });
    fs.writeFileSync(path.join(ws, "notes/beta.md"), "# Beta");

    const result = buildNavigationResponse(db, "notes/alpha.md", ws);
    expect(result.outgoing).toHaveLength(1);
    expect(result.outgoing[0].occurrenceCount).toBe(2);
  });

  it("outgoing: rawHref matches the raw markdown link target", () => {
    const alphaId = db.upsertDocument("notes/alpha.md", "Alpha", "h1");
    db.insertLink(
      alphaId,
      "notes/beta",
      1,
      "ctx",
      "./notes/beta.md",
      "markdown",
    );
    db.resolveLinks();

    // Create the target on disk so broken=false
    const betaPath = path.join(ws, "notes", "beta.md");
    fs.mkdirSync(path.dirname(betaPath), { recursive: true });
    fs.writeFileSync(betaPath, "# Beta");

    const result = buildNavigationResponse(db, "notes/alpha.md", ws);
    expect(result.outgoing[0].rawHref).toBe("./notes/beta.md");
    expect(result.outgoing[0].linkType).toBe("markdown");
  });

  it("outgoing: rawHref for wikilink equals the normalized identifier", () => {
    const alphaId = db.upsertDocument("notes/alpha.md", "Alpha", "h1");
    db.insertLink(alphaId, "beta", 1, "ctx", "beta", "wikilink");
    db.resolveLinks();

    const result = buildNavigationResponse(db, "notes/alpha.md", ws);
    expect(result.outgoing[0].rawHref).toBe("beta");
    expect(result.outgoing[0].linkType).toBe("wikilink");
  });

  it("outgoing: markdown link to an unindexed file type (image) that exists on disk resolves", () => {
    const alphaId = db.upsertDocument("notes/alpha.md", "Alpha", "h1");
    // Never indexed as a document — image files aren't scanned by default.
    db.insertLink(
      alphaId,
      "assets/diagram.png",
      1,
      "ctx",
      "../assets/diagram.png",
      "markdown",
    );
    db.resolveLinks();

    fs.mkdirSync(path.join(ws, "assets"), { recursive: true });
    fs.writeFileSync(path.join(ws, "assets/diagram.png"), "fake-png-bytes");

    const result = buildNavigationResponse(db, "notes/alpha.md", ws);
    expect(result.outgoing).toHaveLength(1);
    expect(result.outgoing[0].broken).toBe(false);
    expect(result.outgoing[0].notePath).toBe("assets/diagram.png");
  });

  it("outgoing: markdown link into an excluded hidden folder that exists on disk resolves", () => {
    const alphaId = db.upsertDocument("notes/alpha.md", "Alpha", "h1");
    // Never indexed — hidden dot-folders are excluded from the indexer scan.
    db.insertLink(
      alphaId,
      ".secrets/todo.md",
      1,
      "ctx",
      "../.secrets/todo.md",
      "markdown",
    );
    db.resolveLinks();

    fs.mkdirSync(path.join(ws, ".secrets"), { recursive: true });
    fs.writeFileSync(path.join(ws, ".secrets/todo.md"), "# Todo");

    const result = buildNavigationResponse(db, "notes/alpha.md", ws);
    expect(result.outgoing).toHaveLength(1);
    expect(result.outgoing[0].broken).toBe(false);
    expect(result.outgoing[0].notePath).toBe(".secrets/todo.md");
  });

  it("outgoing: markdown link to a file that truly doesn't exist anywhere stays broken", () => {
    const alphaId = db.upsertDocument("notes/alpha.md", "Alpha", "h1");
    db.insertLink(
      alphaId,
      "assets/ghost.png",
      1,
      "ctx",
      "../assets/ghost.png",
      "markdown",
    );
    db.resolveLinks();

    const result = buildNavigationResponse(db, "notes/alpha.md", ws);
    expect(result.outgoing).toHaveLength(1);
    expect(result.outgoing[0].broken).toBe(true);
  });

  it("outgoing: wikilink to an attachment/image path that exists on disk resolves", () => {
    const alphaId = db.upsertDocument("notes/alpha.md", "Alpha", "h1");
    // Attachment wikilinks store the relative path directly (see normalizeWikiLinkTarget).
    db.insertLink(
      alphaId,
      "assets/photo.png",
      1,
      "ctx",
      "assets/photo.png",
      "wikilink",
    );
    db.resolveLinks();

    fs.mkdirSync(path.join(ws, "assets"), { recursive: true });
    fs.writeFileSync(path.join(ws, "assets/photo.png"), "fake-png-bytes");

    const result = buildNavigationResponse(db, "notes/alpha.md", ws);
    expect(result.outgoing).toHaveLength(1);
    expect(result.outgoing[0].broken).toBe(false);
    expect(result.outgoing[0].notePath).toBe("assets/photo.png");
  });

  it("outgoing: wikilink to an attachment/image path that doesn't exist stays broken", () => {
    const alphaId = db.upsertDocument("notes/alpha.md", "Alpha", "h1");
    db.insertLink(
      alphaId,
      "assets/ghost.png",
      1,
      "ctx",
      "assets/ghost.png",
      "wikilink",
    );
    db.resolveLinks();

    const result = buildNavigationResponse(db, "notes/alpha.md", ws);
    expect(result.outgoing).toHaveLength(1);
    expect(result.outgoing[0].broken).toBe(true);
  });
});

describe("buildNavigationResponse fragments", () => {
  let db: GraphDatabase;
  let tempDir: string;
  let ws: string;

  beforeEach(async () => {
    tempDir = makeTempDir();
    ws = path.join(tempDir, "ws");
    fs.mkdirSync(path.join(ws, "notes"), { recursive: true });
    fs.writeFileSync(path.join(ws, "notes/beta.md"), "# Beta\n\n## Intro\n");
    db = new GraphDatabase();
    await db.open(ws);
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("sets fragment to the link's anchor, not the line excerpt", () => {
    db.upsertDocument("notes/beta.md", "Beta", "h2");
    const alphaId = db.upsertDocument("notes/alpha.md", "Alpha", "h1");
    db.insertLink(
      alphaId,
      "notes/beta.md",
      1,
      "see [b](beta.md#intro) now",
      "beta.md#intro",
      "markdown",
    );
    db.resolveLinks();
    const result = buildNavigationResponse(db, "notes/alpha.md", ws);
    expect(result.outgoing[0].fragment).toBe("intro");
    expect(
      buildNavigationResponse(db, "notes/beta.md", ws).backlinks[0].fragment,
    ).toBe("intro");
  });

  it("reads a wikilink's heading and leaves a plain link's fragment null", () => {
    db.upsertDocument("notes/beta.md", "Beta", "h2");
    const alphaId = db.upsertDocument("notes/alpha.md", "Alpha", "h1");
    db.insertLink(
      alphaId,
      "beta",
      1,
      "see [[beta#Intro|the intro]]",
      "beta",
      "wikilink",
    );
    const gammaId = db.upsertDocument("notes/gamma.md", "Gamma", "h3");
    db.insertLink(gammaId, "beta", 2, "see [[beta]]", "beta", "wikilink");
    db.resolveLinks();
    expect(
      buildNavigationResponse(db, "notes/alpha.md", ws).outgoing[0].fragment,
    ).toBe("Intro");
    expect(
      buildNavigationResponse(db, "notes/gamma.md", ws).outgoing[0].fragment,
    ).toBeNull();
  });

  it("includes unlinked mentions with a context snippet and line", () => {
    const authId = db.upsertDocument("auth.md", "Authentication", "ha");
    const mentionId = db.upsertDocument("mentions.md", "Mentions", "hm");
    db.upsertFts(
      mentionId,
      "Mentions",
      "Intro line.\nAuthentication is crucial for API security.",
    );
    db.resolveLinks();
    void authId;
    const result = buildNavigationResponse(db, "auth.md", ws);
    expect(result.unlinkedMentions).toHaveLength(1);
    expect(result.unlinkedMentions![0]).toMatchObject({
      notePath: "mentions.md",
      context: "Authentication is crucial for API security.",
    });
  });
});
