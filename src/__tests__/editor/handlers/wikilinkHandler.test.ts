/**
 * Tests for markdown-link title resolution — `resolveMarkdownLinkTitle`'s
 * graph-first / re-parse-fallback chain, exercised through the two handlers
 * that share it: `GET_MARKDOWN_LINK_TITLE` (lightweight, used by the
 * `markdownFileLink` node to render a live title) and `GET_MARKDOWN_LINK_PREVIEW`
 * (hover tooltip, which also needs the same title).
 */
import * as vscode from "vscode";
import {
  registerWikilinkHandlers,
  handleGetMarkdownLinkTitle,
  handleGetMarkdownLinkPreview,
  handleGetWikilinkTitle,
  handleOpenWikilink,
  validateNewNotePath,
} from "../../../editor/handlers/wikilinkHandler";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

jest.mock("../../../features/flow/foamIntegration", () => ({
  foamIntegration: {
    getNoteList: jest.fn(() => []),
    getWikilinkReferences: jest.fn(() => ({ total: 0, sources: [] })),
    resolveWikilinkUri: jest.fn(),
  },
}));

jest.mock("../../../config/extensionConfig", () => ({
  getExtensionConfig: jest.fn(() => ({
    wikilinksNewNoteLocation: "sameFolder",
    wikilinksNewNoteFolder: "notes",
  })),
}));

jest.mock("../../../features/flow/flowState", () => ({
  ...jest.requireActual("../../../features/flow/flowState"),
  awaitGraph: jest.fn(async () => false),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const flowState = require("../../../features/flow/flowState");

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { foamIntegration } = require("../../../features/flow/foamIntegration");

beforeEach(() => {
  jest.clearAllMocks();
  (foamIntegration.getNoteList as jest.Mock).mockReturnValue([]);
});

describe("registerWikilinkHandlers", () => {
  it("registers GET_MARKDOWN_LINK_TITLE", () => {
    const router = makeRouter();
    registerWikilinkHandlers(router as never);
    expect(router.handlers.has(MessageType.GET_MARKDOWN_LINK_TITLE)).toBe(true);
  });
});

describe("handleGetMarkdownLinkTitle — graph-first", () => {
  it("uses the note index title when the target is indexed", async () => {
    (foamIntegration.getNoteList as jest.Mock).mockReturnValue([
      {
        identifier: "bar",
        title: "ContosoDashboard (Java port)",
        fsPath: "/workspace/bar.md",
      },
    ]);
    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/doc.md") as any,
        scheme: "file",
      } as any,
    });

    await handleGetMarkdownLinkTitle(
      { type: MessageType.GET_MARKDOWN_LINK_TITLE, path: "./bar.md" },
      ctx,
    );

    expect(ctx.sent).toEqual([
      {
        type: MessageType.MARKDOWN_LINK_TITLE,
        path: "./bar.md",
        title: "ContosoDashboard (Java port)",
        broken: false,
      },
    ]);
  });

  it("falls back to a live re-parse of the target's H1 when not indexed", async () => {
    (foamIntegration.getNoteList as jest.Mock).mockReturnValue([]);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(Buffer.from("# Live Title\n\nBody text") as never);

    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/doc.md") as any,
        scheme: "file",
      } as any,
    });

    await handleGetMarkdownLinkTitle(
      { type: MessageType.GET_MARKDOWN_LINK_TITLE, path: "./new-file.md" },
      ctx,
    );

    expect(ctx.sent).toEqual([
      {
        type: MessageType.MARKDOWN_LINK_TITLE,
        path: "./new-file.md",
        title: "Live Title",
        broken: false,
      },
    ]);
  });

  it("decodes literal HTML entities in a live re-parsed title (e.g. &amp;)", async () => {
    (foamIntegration.getNoteList as jest.Mock).mockReturnValue([]);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(
        Buffer.from("# Architecture &amp; Constraints\n\nBody") as never,
      );

    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/doc.md") as any,
        scheme: "file",
      } as any,
    });

    await handleGetMarkdownLinkTitle(
      { type: MessageType.GET_MARKDOWN_LINK_TITLE, path: "./new-file.md" },
      ctx,
    );

    expect(ctx.sent).toEqual([
      {
        type: MessageType.MARKDOWN_LINK_TITLE,
        path: "./new-file.md",
        title: "Architecture & Constraints",
        broken: false,
      },
    ]);
  });

  it("falls back to the filename and marks broken when the file can't be read", async () => {
    (foamIntegration.getNoteList as jest.Mock).mockReturnValue([]);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockRejectedValue(new Error("ENOENT"));

    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/doc.md") as any,
        scheme: "file",
      } as any,
    });

    await handleGetMarkdownLinkTitle(
      { type: MessageType.GET_MARKDOWN_LINK_TITLE, path: "./missing.md" },
      ctx,
    );

    expect(ctx.sent).toEqual([
      {
        type: MessageType.MARKDOWN_LINK_TITLE,
        path: "./missing.md",
        title: "missing",
        broken: true,
      },
    ]);
  });

  it("does nothing for a non-file-scheme document", async () => {
    const ctx = buildTestContext({
      document: {
        uri: { scheme: "untitled" } as any,
        scheme: "untitled",
      } as any,
    });

    await handleGetMarkdownLinkTitle(
      { type: MessageType.GET_MARKDOWN_LINK_TITLE, path: "./bar.md" },
      ctx,
    );

    expect(ctx.sent).toEqual([]);
  });
});

describe("handleGetMarkdownLinkPreview — reuses the same title resolution", () => {
  it("includes the graph-resolved title alongside the excerpt", async () => {
    (foamIntegration.getNoteList as jest.Mock).mockReturnValue([
      {
        identifier: "bar",
        title: "ContosoDashboard (Java port)",
        fsPath: "/workspace/bar.md",
      },
    ]);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(
        Buffer.from("# ContosoDashboard (Java port)\n\nBody") as never,
      );

    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/doc.md") as any,
        scheme: "file",
      } as any,
    });

    await handleGetMarkdownLinkPreview(
      { type: MessageType.GET_MARKDOWN_LINK_PREVIEW, path: "./bar.md" },
      ctx,
    );

    expect(ctx.sent).toEqual([
      expect.objectContaining({
        type: MessageType.LINK_PREVIEW,
        identifier: "./bar.md",
        linkType: "markdown",
        title: "ContosoDashboard (Java port)",
        broken: false,
      }),
    ]);
  });
});

const OTHER_NOTE = [
  "# Other Doc",
  "",
  "Top of the doc.",
  "",
  "## Config",
  "",
  "### Setting",
  "",
  "Setting body text.",
  "",
  "#### Detail",
  "",
  "Nested detail.",
  "",
  "### Next",
  "",
  "Unrelated text.",
].join("\n");

function fileCtx() {
  return buildTestContext({
    document: {
      uri: vscode.Uri.file("/workspace/doc.md") as any,
      scheme: "file",
    } as any,
  });
}

describe("section links (#fragment)", () => {
  beforeEach(() => {
    (foamIntegration.getNoteList as jest.Mock).mockReturnValue([
      {
        identifier: "other",
        title: "Other Doc",
        fsPath: "/workspace/other.md",
      },
    ]);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(Buffer.from(OTHER_NOTE) as never);
  });

  it("labels a markdown link to a heading 'Doc › Section'", async () => {
    const ctx = fileCtx();
    await handleGetMarkdownLinkTitle(
      { type: MessageType.GET_MARKDOWN_LINK_TITLE, path: "./other.md#setting" },
      ctx,
    );
    expect(ctx.sent).toEqual([
      {
        type: MessageType.MARKDOWN_LINK_TITLE,
        path: "./other.md#setting",
        title: "Other Doc › Setting",
        broken: false,
      },
    ]);
  });

  it("previews only the section, with its subsections and breadcrumb title", async () => {
    const ctx = fileCtx();
    await handleGetMarkdownLinkPreview(
      {
        type: MessageType.GET_MARKDOWN_LINK_PREVIEW,
        path: "./other.md#setting",
      },
      ctx,
    );
    const sent = ctx.sent[0] as { excerpt: string; title: string };
    expect(sent.title).toBe("Other Doc › Config › Setting");
    expect(sent.excerpt).toContain("Setting body text.");
    expect(sent.excerpt).toContain("#### Detail");
    expect(sent.excerpt).toContain("Nested detail.");
    expect(sent.excerpt).not.toContain("Top of the doc.");
    expect(sent.excerpt).not.toContain("Unrelated text.");
    expect(ctx.sent[0]).not.toHaveProperty("sectionMissing");
  });

  it("keeps a section's leading H2 subsection instead of stripping it as a title", async () => {
    const ctx = fileCtx();
    await handleGetMarkdownLinkPreview(
      {
        type: MessageType.GET_MARKDOWN_LINK_PREVIEW,
        path: "./other.md#other-doc",
      },
      ctx,
    );
    const sent = ctx.sent[0] as { excerpt: string };
    expect(sent.excerpt).toContain("## Config");
  });

  it("falls back to the doc title and top, flagged sectionMissing", async () => {
    const ctx = fileCtx();
    await handleGetMarkdownLinkPreview(
      { type: MessageType.GET_MARKDOWN_LINK_PREVIEW, path: "./other.md#nope" },
      ctx,
    );
    expect(ctx.sent[0]).toEqual(
      expect.objectContaining({
        title: "Other Doc",
        sectionMissing: true,
        broken: false,
      }),
    );
    expect((ctx.sent[0] as { excerpt: string }).excerpt).toContain(
      "Top of the doc.",
    );

    const titleCtx = fileCtx();
    await handleGetMarkdownLinkTitle(
      { type: MessageType.GET_MARKDOWN_LINK_TITLE, path: "./other.md#nope" },
      titleCtx,
    );
    expect(titleCtx.sent[0]).toEqual(
      expect.objectContaining({ title: "Other Doc", broken: false }),
    );
  });

  it("previews the section of a [[note#Heading Text]] wikilink", async () => {
    (foamIntegration.resolveWikilinkUri as jest.Mock).mockReturnValue(
      vscode.Uri.file("/workspace/other.md"),
    );
    const router = makeRouter();
    registerWikilinkHandlers(router as never);
    const ctx = fileCtx();
    await router.handlers.get(MessageType.GET_WIKILINK_PREVIEW)!(
      { type: MessageType.GET_WIKILINK_PREVIEW, identifier: "other#Setting" },
      ctx,
    );
    const sent = ctx.sent[0] as { excerpt: string; title: string };
    expect(sent.title).toBe("Other Doc › Config › Setting");
    expect(sent.excerpt).toContain("Setting body text.");
    expect(sent.excerpt).not.toContain("Top of the doc.");
  });

  it("leaves a wikilink preview without a fragment untitled, as before", async () => {
    (foamIntegration.resolveWikilinkUri as jest.Mock).mockReturnValue(
      vscode.Uri.file("/workspace/other.md"),
    );
    const router = makeRouter();
    registerWikilinkHandlers(router as never);
    const ctx = fileCtx();
    await router.handlers.get(MessageType.GET_WIKILINK_PREVIEW)!(
      { type: MessageType.GET_WIKILINK_PREVIEW, identifier: "other" },
      ctx,
    );
    expect(ctx.sent[0]).not.toHaveProperty("title");
    expect((ctx.sent[0] as { excerpt: string }).excerpt).toContain(
      "Top of the doc.",
    );
  });

  it("GET_WIKILINK_TITLE resolves 'Doc › Section' for a wikilink heading", async () => {
    (foamIntegration.resolveWikilinkUri as jest.Mock).mockReturnValue(
      vscode.Uri.file("/workspace/other.md"),
    );
    const ctx = fileCtx();
    await handleGetWikilinkTitle(
      { type: MessageType.GET_WIKILINK_TITLE, identifier: "other#setting" },
      ctx,
    );
    expect(ctx.sent).toEqual([
      {
        type: MessageType.WIKILINK_TITLE,
        identifier: "other#setting",
        title: "Other Doc › Setting",
        broken: false,
      },
    ]);
  });

  it("GET_WIKILINK_TITLE reports an unresolved note as broken", async () => {
    (foamIntegration.resolveWikilinkUri as jest.Mock).mockReturnValue(
      undefined,
    );
    const ctx = fileCtx();
    await handleGetWikilinkTitle(
      { type: MessageType.GET_WIKILINK_TITLE, identifier: "ghost#x" },
      ctx,
    );
    expect(ctx.sent).toEqual([
      {
        type: MessageType.WIKILINK_TITLE,
        identifier: "ghost#x",
        title: "ghost",
        broken: true,
      },
    ]);
  });
});

describe("before the graph is ready (spec 172)", () => {
  const ws = "/workspace";
  beforeEach(() => {
    (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue({
      uri: vscode.Uri.file(ws),
    });
    (foamIntegration.resolveWikilinkUri as jest.Mock).mockReturnValue(
      undefined,
    );
    flowState.wikilinkDatabases.delete(ws);
  });
  afterEach(() => {
    (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue(
      undefined,
    );
  });
  const ctx = () =>
    buildTestContext({
      document: { uri: vscode.Uri.file("/workspace/doc.md") as never } as never,
    });

  it("GET_WIKILINK_TITLE replies pending, not broken", async () => {
    const c = ctx();
    await handleGetWikilinkTitle(
      { type: MessageType.GET_WIKILINK_TITLE, identifier: "ghost#x" },
      c,
    );
    expect(c.sent).toEqual([
      {
        type: MessageType.WIKILINK_TITLE,
        identifier: "ghost#x",
        title: "ghost",
        broken: false,
        pending: true,
      },
    ]);
  });

  it("GET_WIKILINK_TITLE is broken once the graph is loaded", async () => {
    flowState.wikilinkDatabases.set(ws, {} as never);
    const c = ctx();
    await handleGetWikilinkTitle(
      { type: MessageType.GET_WIKILINK_TITLE, identifier: "ghost" },
      c,
    );
    expect(c.sent[0]).toMatchObject({ broken: true });
    expect(c.sent[0]).not.toHaveProperty("pending");
    flowState.wikilinkDatabases.delete(ws);
  });

  it("OPEN_WIKILINK waits for the graph, then falls back to findFiles", async () => {
    const hit = vscode.Uri.file("/workspace/sub/ghost.md");
    (vscode.workspace.findFiles as jest.Mock).mockResolvedValueOnce([hit]);
    await handleOpenWikilink(
      { type: MessageType.OPEN_WIKILINK, identifier: "ghost" },
      ctx(),
    );
    expect(flowState.awaitGraph).toHaveBeenCalledWith(ws, 3000);
    expect(vscode.workspace.findFiles).toHaveBeenCalledWith(
      "**/ghost.md",
      expect.any(String),
      2,
    );
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "vscode.openWith",
      hit,
      "flow.editor",
    );
    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
  });

  it("OPEN_WIKILINK re-resolves when the graph becomes ready", async () => {
    const target = vscode.Uri.file("/workspace/ghost.md");
    (flowState.awaitGraph as jest.Mock).mockResolvedValueOnce(true);
    (foamIntegration.resolveWikilinkUri as jest.Mock)
      .mockReturnValueOnce(undefined)
      .mockReturnValueOnce(target);
    await handleOpenWikilink(
      { type: MessageType.OPEN_WIKILINK, identifier: "ghost" },
      ctx(),
    );
    expect(vscode.workspace.findFiles).not.toHaveBeenCalled();
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "vscode.openWith",
      target,
      "flow.editor",
    );
  });

  it("OPEN_WIKILINK warns only when nothing is found", async () => {
    await handleOpenWikilink(
      { type: MessageType.OPEN_WIKILINK, identifier: "ghost" },
      ctx(),
    );
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      'Note "ghost" not found',
    );
  });
});

describe("wikilink handler phase 1", () => {
  it("opens a heading wikilink at the fragment", async () => {
    const target = vscode.Uri.file("/workspace/other.md");
    (foamIntegration.resolveWikilinkUri as jest.Mock).mockReturnValue(target);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const active = require("../../../core/activeWebview");
    const ready = jest
      .spyOn(active, "getReadyWebview")
      .mockReturnValue(undefined);
    const pending = jest
      .spyOn(active, "setPendingScrollAnchor")
      .mockImplementation(() => {});
    const ctx = buildTestContext({
      document: { uri: vscode.Uri.file("/workspace/doc.md") as never } as never,
    });
    await handleOpenWikilink(
      { type: MessageType.OPEN_WIKILINK, identifier: "other#Heading" },
      ctx,
    );
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "vscode.openWith",
      target,
      "flow.editor",
    );
    expect(pending).toHaveBeenCalledWith(target, "Heading");
    ready.mockRestore();
    pending.mockRestore();
  });

  it("opens an attachment target in its own viewer, not the Markdown editor", async () => {
    const target = vscode.Uri.file("/workspace/plot.pdf");
    (foamIntegration.resolveWikilinkUri as jest.Mock).mockReturnValue(target);
    const ctx = buildTestContext({
      document: { uri: vscode.Uri.file("/workspace/doc.md") as never } as never,
    });
    await handleOpenWikilink(
      { type: MessageType.OPEN_WIKILINK, identifier: "plot.pdf" },
      ctx,
    );
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "vscode.open",
      target,
    );
    expect(vscode.commands.executeCommand).not.toHaveBeenCalledWith(
      "vscode.openWith",
      target,
      "flow.editor",
    );
  });

  it("validates note paths for creation and strips fragments", () => {
    expect(validateNewNotePath("folder/My Note")).toEqual([
      "folder",
      "My Note",
    ]);
    expect(validateNewNotePath("../escape")).toBeNull();
    expect(validateNewNotePath("bad:name")).toBeNull();
    expect(validateNewNotePath("CON")).toBeNull();
  });
});

describe("wikilink embed previews (phase 2)", () => {
  async function embedPreview(identifier: string) {
    const router = makeRouter();
    registerWikilinkHandlers(router as never);
    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/doc.md") as never,
      } as never,
    });
    await router.handlers.get(MessageType.GET_WIKILINK_PREVIEW)!(
      { type: MessageType.GET_WIKILINK_PREVIEW, identifier, embed: true },
      ctx,
    );
    return { sent: ctx.sent[0] as Record<string, unknown>, ctx };
  }

  it("transcludes a full note, a heading section and a block, skipping cycles", async () => {
    const uri = vscode.Uri.file("/workspace/notes/a.md");
    (foamIntegration.resolveWikilinkUri as jest.Mock).mockReturnValue(uri);
    (foamIntegration.getNoteList as jest.Mock).mockReturnValue([
      { identifier: "notes/a", title: "A", fsPath: "/workspace/notes/a.md" },
    ]);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(
        Buffer.from(
          "---\ntitle: A\n---\n# A\n\nBody **one**\n\n## Sec\n\nSection body\n\nPara ^blk\n\nLoop ![[a]]",
        ) as never,
      );

    const full = await embedPreview("a");
    expect(full.sent).toMatchObject({ targetKind: "note", broken: false });
    expect(full.sent.embedMarkdown).toContain("Body **one**");
    expect(full.sent.embedMarkdown).not.toContain("title: A");
    expect(full.sent.embedMarkdown).not.toContain("# A");
    expect(full.sent.embedMarkdown).toContain("circular embed skipped");

    const section = await embedPreview("a#Sec");
    expect(section.sent.embedMarkdown).toContain("Section body");

    const block = await embedPreview("a#^blk");
    expect(block.sent.embedMarkdown).toBe("Para");
  });

  it("returns image metadata and misses sections explicitly", async () => {
    const imageUri = vscode.Uri.file("/workspace/pic.png");
    (foamIntegration.resolveWikilinkUri as jest.Mock).mockReturnValue(imageUri);
    jest.spyOn(vscode.workspace.fs, "stat").mockResolvedValue({} as never);
    const image = await embedPreview("pic.png");
    expect(image.sent).toMatchObject({
      targetKind: "image",
      title: "pic",
      broken: false,
    });
    expect(image.sent.mediaUri).toBeTruthy();

    const noteUri = vscode.Uri.file("/workspace/notes/a.md");
    (foamIntegration.resolveWikilinkUri as jest.Mock).mockReturnValue(noteUri);
    (foamIntegration.getNoteList as jest.Mock).mockReturnValue([]);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(Buffer.from("# A\n\nBody") as never);
    const missing = await embedPreview("a#Nope");
    expect(missing.sent).toMatchObject({
      embedMarkdown: null,
      sectionMissing: true,
      broken: false,
    });
  });

  it("renders embedded local images as markdown image references", async () => {
    const noteUri = vscode.Uri.file("/workspace/notes/a.md");
    const imgUri = vscode.Uri.file("/workspace/pic.png");
    (foamIntegration.resolveWikilinkUri as jest.Mock)
      .mockReturnValueOnce(noteUri)
      .mockReturnValueOnce(imgUri);
    jest
      .spyOn(vscode.workspace.fs, "readFile")
      .mockResolvedValue(Buffer.from("See ![[pic.png|300]]") as never);
    const result = await embedPreview("a");
    expect(String(result.sent.embedMarkdown)).toContain("![300](<");
  });
});

describe("wikilink create note location (phase 2)", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const config = require("../../../config/extensionConfig");

  async function createAt(
    identifier: string,
    location: string,
    folder = "notes",
  ) {
    jest.clearAllMocks();
    (config.getExtensionConfig as jest.Mock).mockReturnValue({
      wikilinksNewNoteLocation: location,
      wikilinksNewNoteFolder: folder,
    });
    jest
      .spyOn(vscode.workspace, "getWorkspaceFolder")
      .mockReturnValue({ uri: vscode.Uri.file("/workspace") } as never);
    const writeFile = jest
      .spyOn(vscode.workspace.fs, "writeFile")
      .mockResolvedValue(undefined as never);
    const createDirectory = jest
      .spyOn(vscode.workspace.fs, "createDirectory")
      .mockResolvedValue(undefined as never);
    jest
      .spyOn(vscode.workspace.fs, "stat")
      .mockRejectedValue(new Error("ENOENT"));
    const router = makeRouter();
    registerWikilinkHandlers(router as never);
    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/docs/doc.md") as never,
      } as never,
    });
    await router.handlers.get(MessageType.CREATE_WIKILINK)!(
      { type: MessageType.CREATE_WIKILINK, identifier },
      ctx,
    );
    const written = writeFile.mock.calls[0]?.[0] as vscode.Uri;
    const dir = createDirectory.mock.calls[0]?.[0] as vscode.Uri;
    return {
      path: written?.fsPath,
      dir: dir?.fsPath,
      heading: Buffer.from(
        (writeFile.mock.calls[0]?.[1] as Uint8Array) ?? new Uint8Array(),
      ).toString("utf8"),
    };
  }

  it("creates beside the source, at vault root, or in the custom folder", async () => {
    const beside = await createAt("new#Heading", "sameFolder");
    expect(beside.path).toBe("/workspace/docs/new.md");
    expect(beside.heading).toBe("# new\n");
    const root = await createAt("sub/new", "vaultRoot");
    expect(root.path).toBe("/workspace/sub/new.md");
    expect(root.dir).toBe("/workspace/sub");
    const custom = await createAt("new", "customFolder", "inbox/wiki");
    expect(custom.path).toBe("/workspace/inbox/wiki/new.md");
    expect(custom.dir).toBe("/workspace/inbox/wiki");
  });
});
