/**
 * Author: Flux Software
 *
 * Wikilink and note-preview handlers for the markdown editor.
 * Extracted from MarkdownEditorProvider for modularity.
 */

import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import {
  type HandlerContext,
  type MessageRouter,
  type RoutedMessage,
  postToWebview,
} from "../messageRouter";
import { foamIntegration } from "../../features/flow/foamIntegration";
import {
  extractLinkFragment,
  normalizeLinkTargetPath,
} from "../utils/pathUtils";
import { findSection } from "../../shared/headingUtils";
import { findBlock } from "../../shared/blockRefs";
import {
  parseWikilink,
  splitWikilinkIdentifier,
  wikilinkFragmentKind,
} from "../../shared/wikilinkSyntax";
import { rewriteOutsideCode } from "../../shared/markdownCode";
import { getDocumentsByTag } from "../../features/flow/index";
import { eventBus } from "../../core/eventBus";
import {
  getReadyWebview,
  setPendingScrollAnchor,
} from "../../core/activeWebview";
import { NOTE_EXTENSIONS } from "../../shared/noteExtensions";
import { decodeHtmlEntities } from "../../shared/htmlEntities";
import { awaitGraph, wikilinkDatabases } from "../../features/flow/flowState";
import { getGraphIndexExcludeGlob } from "../../features/flow/config";
import { pathStyleFor, slashNormalized } from "../../core/graph/pathStyle";
import { getExtensionConfig } from "../../config/extensionConfig";

/** How long a wikilink click waits for the graph before searching files. */
const OPEN_GRAPH_WAIT_MS = 3_000;
const MAX_EMBED_DEPTH = 3;
const IMAGE_EXT_RE = /\.(png|jpe?g|gif|svg|webp|bmp|ico|tiff?)$/i;

async function readNoteRaw(uri: vscode.Uri): Promise<string | null> {
  try {
    return Buffer.from(await vscode.workspace.fs.readFile(uri)).toString(
      "utf8",
    );
  } catch {
    return null;
  }
}

function embedMarkdownForFragment(
  raw: string,
  fragment: string,
): string | null {
  const kind = wikilinkFragmentKind(fragment);
  if (kind.kind === "block") {
    const block = findBlock(raw, kind.value);
    return block ? block.text : null;
  }
  if (kind.kind === "heading") {
    const section = findSection(raw, fragment);
    return section ? section.body : null;
  }
  return raw
    .replace(/^---[\s\S]*?---\s*\n?/, "")
    .replace(/^\s*#\s+[^\n]+\n?/, "")
    .trim();
}

async function expandEmbedOne(
  ctx: HandlerContext,
  ownerUri: vscode.Uri,
  match: string,
  visited: Set<string>,
  depth: number,
): Promise<string> {
  const parsed = parseWikilink(match);
  if (!parsed) return match;
  const label = parsed.alias || parsed.target;
  const uri = foamIntegration.resolveWikilinkUri(parsed.identifier, ownerUri);
  if (!uri) return `**${label}** *(not found)*`;
  const ext = pathStyleFor(uri.fsPath).extname(uri.fsPath).toLowerCase();
  if (!NOTE_EXTENSIONS.has(ext)) {
    if (IMAGE_EXT_RE.test(ext)) {
      const media = String(ctx.webview.asWebviewUri(uri));
      return `![${label}](<${media}>)`;
    }
    return `**${label}** *(embedded file)*`;
  }
  const key = uri.fsPath.toLowerCase();
  if (visited.has(key)) return `**${label}** *(circular embed skipped)*`;
  if (depth >= MAX_EMBED_DEPTH) return `**${label}** *(embed too deep)*`;
  const raw = await readNoteRaw(uri);
  if (raw === null) return `**${label}** *(not found)*`;
  const content = embedMarkdownForFragment(raw, parsed.fragment);
  if (content === null) return `**${label}** *(section not found)*`;
  const nextVisited = new Set(visited);
  nextVisited.add(key);
  const expanded = await expandNestedEmbeds(
    ctx,
    uri,
    content,
    nextVisited,
    depth + 1,
  );
  return `\n\n${expanded}\n\n`;
}

async function expandNestedEmbeds(
  ctx: HandlerContext,
  ownerUri: vscode.Uri,
  markdown: string,
  visited: Set<string>,
  depth: number,
): Promise<string> {
  const matches: string[] = [];
  const withPlaceholders = rewriteOutsideCode(markdown, (text) =>
    text.replace(/!\[\[([^\]\n]+?)\]\]/g, (match) => {
      const token = `\u0000FLOWEMBED${matches.length}\u0000`;
      matches.push(match);
      return token;
    }),
  );
  let result = withPlaceholders;
  for (let i = 0; i < matches.length; i++) {
    const replacement = await expandEmbedOne(
      ctx,
      ownerUri,
      matches[i],
      visited,
      depth,
    );
    result = result.replace(`\u0000FLOWEMBED${i}\u0000`, () => replacement);
  }
  return result;
}

/** The workspace folder of `uri`, when its graph hasn't loaded yet (spec 172). */
function pendingGraphFolder(uri: vscode.Uri): string | undefined {
  const ws = vscode.workspace.getWorkspaceFolder(uri)?.uri.fsPath;
  return ws && !wikilinkDatabases.has(ws) ? ws : undefined;
}

/** `**\/<name>.md` lookup for a wikilink clicked before the graph is ready. */
async function findNoteFile(
  identifier: string,
): Promise<vscode.Uri | undefined> {
  const raw = identifier.split("#")[0].split("|")[0].trim();
  const bare = pathStyleFor(raw).basename(raw);
  if (!bare) return undefined;
  const glob = `**/${bare.replace(/[[\]{}*?]/g, "")}.md`;
  const hits = await vscode.workspace.findFiles(
    glob,
    getGraphIndexExcludeGlob(),
    2,
  );
  return hits[0];
}

/** Register all wikilink/note-preview message handlers with the router. */
export function registerWikilinkHandlers(router: MessageRouter): void {
  router.register(MessageType.WIKILINK_DIFF, handleWikilinkDiff);
  router.register(MessageType.OPEN_WIKILINK, handleOpenWikilink);
  router.register(MessageType.CREATE_WIKILINK, handleCreateWikilink);
  router.register(MessageType.GET_WIKILINK_PREVIEW, handleGetWikilinkPreview);
  router.register(MessageType.GET_WIKILINK_TITLE, handleGetWikilinkTitle);
  router.register(MessageType.GET_TAG_PREVIEW, handleGetTagPreview);
  router.register(
    MessageType.GET_MARKDOWN_LINK_PREVIEW,
    handleGetMarkdownLinkPreview,
  );
  router.register(
    MessageType.GET_MARKDOWN_LINK_TITLE,
    handleGetMarkdownLinkTitle,
  );
  router.register(MessageType.OPEN_TAGGED_DOC, handleOpenTaggedDoc);
}

/**
 * Extract a plain-text excerpt from a markdown note for hover preview.
 * Strips YAML frontmatter and images, returns the first 900 characters.
 * `isSection`: the content is a section body (spec 149), which has no
 * frontmatter or note title, so a leading H2 there is a real subsection.
 */
function extractWikilinkPreviewExcerpt(
  markdown: string,
  isSection = false,
): string {
  let content = isSection
    ? markdown
    : markdown.replace(/^---[\s\S]*?---\s*\n?/, "");
  // Strip markdown image syntax
  content = content.replace(/!\[[^\]]*\]\([^)]*\)/g, "").trim();
  // Strip leading H1/H2 heading (note title — displayed separately in the tooltip title bar)
  if (!isSection) content = content.replace(/^#{1,2}[^\n]+\n?/, "").trim(); // Strip lines that consist only of hashtag tokens (Foam inline tags, e.g. #status/approved)
  content = content
    .split("\n")
    .filter((line) => !/^(\s*#[a-zA-Z0-9_/.-]+\s*)+$/.test(line))
    .join("\n")
    .trim();
  // Render wikilinks as plain text: [[target|alias]] → alias, [[target]] → target
  content = content.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2");
  content = content.replace(/\[\[([^\]]+)\]\]/g, "$1");
  // Character-limit truncation
  const CHAR_LIMIT = 900;
  const normalized = content.replace(/\r\n/g, "\n");
  if (normalized.length <= CHAR_LIMIT) {
    return normalized;
  }
  const cutIndex = normalized.lastIndexOf("\n", CHAR_LIMIT);
  let excerptStr =
    cutIndex > 0
      ? normalized.slice(0, cutIndex)
      : normalized.slice(0, CHAR_LIMIT);

  // GFM tables require a separator row immediately after the header.
  const lastLine = excerptStr.split("\n").at(-1) ?? "";
  const isTableHeader =
    /^\s*\|.+\|/.test(lastLine) && !/^[\s|:-]+$/.test(lastLine);
  if (isTableHeader) {
    const afterCut = normalized.slice(excerptStr.length + 1);
    const nextLine = afterCut.split("\n")[0] ?? "";
    const isSeparator = /^\s*\|[\s|:-]+\|\s*$/.test(nextLine);
    if (isSeparator) {
      excerptStr = excerptStr + "\n" + nextLine;
    }
  }

  const remainingLines =
    normalized.slice(excerptStr.length).split("\n").length - 1;
  const ellipsis =
    remainingLines > 0 ? `\n\n[…] *(+ ${remainingLines} lines)*` : "";
  return `${excerptStr}${ellipsis}`;
}

function handleWikilinkDiff(
  message: RoutedMessage<typeof MessageType.WIKILINK_DIFF>,
  ctx: HandlerContext,
): void {
  const added = message.added ?? [];
  const removed = message.removed ?? [];
  for (const id of added) {
    eventBus.emit({
      type: "wikilink:added",
      sourceUri: ctx.document.uri,
      targetIdentifier: id,
    });
  }
  for (const id of removed) {
    eventBus.emit({
      type: "wikilink:removed",
      sourceUri: ctx.document.uri,
      targetIdentifier: id,
    });
  }
}

export async function handleOpenWikilink(
  message: RoutedMessage<typeof MessageType.OPEN_WIKILINK>,
  ctx: HandlerContext,
): Promise<void> {
  const identifier = message.identifier;
  const { target, fragment } = splitWikilinkIdentifier(identifier);
  if (!target && fragment) {
    // Same-note section link `[[#Heading]]`.
    void postToWebview(ctx.webview, MessageType.SCROLL_TO_ANCHOR, {
      slug: fragment,
    });
    return;
  }
  let uri = foamIntegration.resolveWikilinkUri(identifier, ctx.document.uri);
  const pendingWs = uri ? undefined : pendingGraphFolder(ctx.document.uri);
  if (pendingWs) {
    if (await awaitGraph(pendingWs, OPEN_GRAPH_WAIT_MS)) {
      uri = foamIntegration.resolveWikilinkUri(identifier, ctx.document.uri);
    }
    if (!uri) uri = await findNoteFile(identifier);
  }
  if (!uri) {
    vscode.window.showWarningMessage(`Note "${identifier}" not found`);
    return;
  }
  const openToSide = message.openToSide === true;
  const ext = pathStyleFor(uri.fsPath).extname(uri.fsPath).toLowerCase();
  if (!NOTE_EXTENSIONS.has(ext)) {
    // Attachments (PDF, spreadsheet, image, ...) open in their own viewer,
    // never forced through the Markdown editor.
    if (openToSide) {
      await vscode.commands.executeCommand("vscode.open", uri, {
        viewColumn: vscode.ViewColumn.Beside,
        preview: false,
      });
    } else {
      await vscode.commands.executeCommand("vscode.open", uri);
    }
    return;
  }
  if (openToSide) {
    await vscode.commands.executeCommand(
      "vscode.openWith",
      uri,
      "flow.editor",
      vscode.ViewColumn.Beside,
    );
  } else {
    await vscode.commands.executeCommand("vscode.openWith", uri, "flow.editor");
  }
  if (!fragment) return;
  const readyWebview = getReadyWebview(uri);
  if (readyWebview) {
    void postToWebview(readyWebview, MessageType.SCROLL_TO_ANCHOR, {
      slug: fragment,
    });
  } else {
    setPendingScrollAnchor(uri, fragment);
  }
}

async function handleGetWikilinkPreview(
  message: RoutedMessage<typeof MessageType.GET_WIKILINK_PREVIEW>,
  ctx: HandlerContext,
): Promise<void> {
  const identifier = message.identifier;
  const uri = foamIntegration.resolveWikilinkUri(identifier, ctx.document.uri);
  if (!uri) {
    const pending = !!pendingGraphFolder(ctx.document.uri);
    void postToWebview(ctx.webview, MessageType.LINK_PREVIEW, {
      identifier,
      linkType: "wikilink",
      excerpt: null,
      broken: !pending,
      ...(pending ? { pending: true } : {}),
      references: { total: 0, sources: [] },
    });
    return;
  }
  if (message.embed) {
    await handleWikilinkEmbed(identifier, uri, ctx);
    return;
  }
  const references = foamIntegration.getWikilinkReferences(
    identifier,
    ctx.document.uri,
    10,
  );
  const fragment = wikilinkFragment(identifier);
  const target = await resolveLinkTarget(uri, fragment, ctx, true);
  void postToWebview(ctx.webview, MessageType.LINK_PREVIEW, {
    identifier,
    linkType: "wikilink",
    // Without a fragment the webview shows the note-index title, as before.
    ...(fragment && !target.broken ? { title: target.tooltipTitle } : {}),
    excerpt: target.excerpt ?? null,
    broken: target.broken,
    ...(target.sectionMissing ? { sectionMissing: true } : {}),
    references,
  });
}

async function handleWikilinkEmbed(
  identifier: string,
  uri: vscode.Uri,
  ctx: HandlerContext,
): Promise<void> {
  const ext = pathStyleFor(uri.fsPath).extname(uri.fsPath).toLowerCase();
  if (!NOTE_EXTENSIONS.has(ext)) {
    let exists = true;
    try {
      await vscode.workspace.fs.stat(uri);
    } catch {
      exists = false;
    }
    const targetKind = IMAGE_EXT_RE.test(ext)
      ? "image"
      : ext === ".pdf"
        ? "pdf"
        : "file";
    const title = pathStyleFor(uri.fsPath).basename(uri.fsPath, ext);
    void postToWebview(ctx.webview, MessageType.LINK_PREVIEW, {
      identifier,
      linkType: "wikilink",
      excerpt: null,
      broken: !exists,
      title,
      targetKind,
      ...(targetKind === "image"
        ? { mediaUri: String(ctx.webview.asWebviewUri(uri)) }
        : {}),
    });
    return;
  }
  const raw = await readNoteRaw(uri);
  if (raw === null) {
    void postToWebview(ctx.webview, MessageType.LINK_PREVIEW, {
      identifier,
      linkType: "wikilink",
      excerpt: null,
      broken: true,
    });
    return;
  }
  const fragment = wikilinkFragment(identifier);
  const resolved = await resolveLinkTarget(uri, fragment, ctx, false);
  const content = embedMarkdownForFragment(raw, fragment);
  const expanded =
    content === null
      ? null
      : await expandNestedEmbeds(
          ctx,
          uri,
          content,
          new Set([uri.fsPath.toLowerCase()]),
          1,
        );
  void postToWebview(ctx.webview, MessageType.LINK_PREVIEW, {
    identifier,
    linkType: "wikilink",
    title: resolved.tooltipTitle,
    excerpt: null,
    broken: false,
    targetKind: "note",
    embedMarkdown: expanded,
    ...(content === null && fragment ? { sectionMissing: true } : {}),
  });
}
interface ResolvedLinkTarget {
  /** Inline label: the note title, or "Doc title › Section". */
  label: string;
  /** Tooltip title: the note title, or "Doc title › Parent › Section". */
  tooltipTitle: string;
  broken: boolean;
  isNote: boolean;
  /** Preview excerpt (section body when the fragment resolved); undefined
   * when the file wasn't read or isn't a note. */
  excerpt?: string;
  /** A fragment was given but matched no heading. */
  sectionMissing: boolean;
}

/**
 * Resolve a link target's display title and, for a `#fragment`, the heading
 * section it points at. The title prefers the knowledge-graph note index
 * (correct H1, same source wikilink titles use), falling back to a live
 * re-parse of the target file's first H1 when it isn't indexed yet (brand new
 * / unsaved file). Shared by every link title and preview handler so markdown
 * links and wikilinks label and preview sections the same way. `withExcerpt`
 * forces a read for the preview even when the index already has the title.
 */
async function resolveLinkTarget(
  linkUri: vscode.Uri,
  fragment: string,
  ctx: HandlerContext,
  withExcerpt: boolean,
): Promise<ResolvedLinkTarget> {
  const targetStyle = pathStyleFor(linkUri.fsPath);
  const ext = targetStyle.extname(linkUri.fsPath).toLowerCase();
  const isNote = NOTE_EXTENSIONS.has(ext);
  const fallbackTitle = targetStyle.basename(linkUri.fsPath, ext);
  const plain = (broken: boolean): ResolvedLinkTarget => ({
    label: fallbackTitle,
    tooltipTitle: fallbackTitle,
    broken,
    isNote,
    sectionMissing: false,
  });

  if (!isNote) {
    // Non-markdown target (PDF, CSV, image, ...): only confirm existence —
    // fs.stat, not fs.readFile, since there is no sensible "excerpt"/title to
    // extract and decoding arbitrary binary content as UTF-8 would garble it.
    try {
      await vscode.workspace.fs.stat(linkUri);
      return plain(false);
    } catch {
      return plain(true);
    }
  }

  const noteList = foamIntegration.getNoteList(ctx.document.uri);
  const indexedTitle = noteList.find(
    (n) => slashNormalized(n.fsPath) === slashNormalized(linkUri.fsPath),
  )?.title;
  if (indexedTitle && !fragment && !withExcerpt) {
    return { ...plain(false), label: indexedTitle, tooltipTitle: indexedTitle };
  }

  let raw: string;
  try {
    raw = Buffer.from(await vscode.workspace.fs.readFile(linkUri)).toString(
      "utf8",
    );
  } catch {
    return {
      ...plain(true),
      label: indexedTitle || fallbackTitle,
      tooltipTitle: indexedTitle || fallbackTitle,
    };
  }
  const h1 = raw.replace(/^---[\s\S]*?---\s*\n?/, "").match(/^#\s+(.+)/m);
  const docTitle =
    indexedTitle || (h1 ? decodeHtmlEntities(h1[1].trim()) : fallbackTitle);
  const fragmentKind = wikilinkFragmentKind(fragment);
  if (fragmentKind.kind === "block") {
    const block = findBlock(raw, fragmentKind.value);
    if (!block) {
      return {
        label: docTitle,
        tooltipTitle: docTitle,
        broken: false,
        isNote,
        excerpt: extractWikilinkPreviewExcerpt(raw),
        sectionMissing: true,
      };
    }
    return {
      label: block.text
        ? `${docTitle} › ${block.text.slice(0, 60)}`
        : `${docTitle} › ^${block.id}`,
      tooltipTitle: docTitle,
      broken: false,
      isNote,
      excerpt: extractWikilinkPreviewExcerpt(block.text, true),
      sectionMissing: false,
    };
  }
  const section = fragment ? findSection(raw, fragment) : null;
  if (!section) {
    return {
      label: docTitle,
      tooltipTitle: docTitle,
      broken: false,
      isNote,
      excerpt: extractWikilinkPreviewExcerpt(raw),
      sectionMissing: !!fragment,
    };
  }
  return {
    label: `${docTitle} › ${section.heading.text}`,
    tooltipTitle: [docTitle, ...section.breadcrumb].join(" › "),
    broken: false,
    isNote,
    excerpt: extractWikilinkPreviewExcerpt(section.body, true),
    sectionMissing: false,
  };
}

/** The file a markdown link points at, resolved like click navigation:
 * the #anchor stripped and the path URL-decoded (%20 → space). */
function markdownLinkUri(relPath: string, ctx: HandlerContext): vscode.Uri {
  const p = pathStyleFor(ctx.document.uri.fsPath, relPath);
  const docDir = p.dirname(ctx.document.uri.fsPath);
  return vscode.Uri.file(p.resolve(docDir, normalizeLinkTargetPath(relPath)));
}

export async function handleGetMarkdownLinkPreview(
  message: RoutedMessage<typeof MessageType.GET_MARKDOWN_LINK_PREVIEW>,
  ctx: HandlerContext,
): Promise<void> {
  const relPath = message.path;
  if (ctx.document.uri.scheme !== "file") return;
  const linkUri = markdownLinkUri(relPath, ctx);
  const noteList = foamIntegration.getNoteList(ctx.document.uri);
  const matchedNote = noteList.find(
    (n) => slashNormalized(n.fsPath) === slashNormalized(linkUri.fsPath),
  );
  const references = matchedNote
    ? foamIntegration.getWikilinkReferences(
        matchedNote.identifier,
        ctx.document.uri,
        10,
      )
    : { total: 0, sources: [] };

  const target = await resolveLinkTarget(
    linkUri,
    extractLinkFragment(relPath),
    ctx,
    true,
  );
  void postToWebview(ctx.webview, MessageType.LINK_PREVIEW, {
    identifier: relPath,
    linkType: "markdown",
    title: target.tooltipTitle,
    excerpt: target.excerpt ?? null,
    broken: target.broken,
    ...(target.sectionMissing ? { sectionMissing: true } : {}),
    references,
  });
}

/**
 * Lightweight title-only lookup for local `.md` links rendered inline as
 * `markdownFileLink` nodes (see `MarkdownFileLinkNode.ts`). Unlike
 * `GET_MARKDOWN_LINK_PREVIEW` (hover tooltip — reads the file for an excerpt
 * and backlink references too), this only resolves the display title, and
 * isn't gated on hover state, so it can be requested for every link node as
 * soon as it mounts.
 */
export async function handleGetMarkdownLinkTitle(
  message: RoutedMessage<typeof MessageType.GET_MARKDOWN_LINK_TITLE>,
  ctx: HandlerContext,
): Promise<void> {
  const relPath = message.path;
  if (ctx.document.uri.scheme !== "file") return;
  const { label, broken } = await resolveLinkTarget(
    markdownLinkUri(relPath, ctx),
    extractLinkFragment(relPath),
    ctx,
    false,
  );
  void postToWebview(ctx.webview, MessageType.MARKDOWN_LINK_TITLE, {
    path: relPath,
    title: label,
    broken,
  });
}

/** Inline "Doc title › Section" label for a `[[note#Heading]]` wikilink. */
export async function handleGetWikilinkTitle(
  message: RoutedMessage<typeof MessageType.GET_WIKILINK_TITLE>,
  ctx: HandlerContext,
): Promise<void> {
  const { identifier } = message;
  const uri = foamIntegration.resolveWikilinkUri(identifier, ctx.document.uri);
  if (!uri) {
    const pending = !!pendingGraphFolder(ctx.document.uri);
    void postToWebview(ctx.webview, MessageType.WIKILINK_TITLE, {
      identifier,
      title: identifier.split("#")[0],
      broken: !pending,
      ...(pending ? { pending: true } : {}),
    });
    return;
  }
  const { label, broken } = await resolveLinkTarget(
    uri,
    wikilinkFragment(identifier),
    ctx,
    false,
  );
  void postToWebview(ctx.webview, MessageType.WIKILINK_TITLE, {
    identifier,
    title: label,
    broken,
  });
}

function wikilinkFragment(identifier: string): string {
  return splitWikilinkIdentifier(identifier).fragment;
}
function handleGetTagPreview(
  message: RoutedMessage<typeof MessageType.GET_TAG_PREVIEW>,
  ctx: HandlerContext,
): void {
  const tag = message.tag;
  const workspacePath = vscode.workspace.getWorkspaceFolder(ctx.document.uri)
    ?.uri.fsPath;
  const taggedDocs = getDocumentsByTag(tag, workspacePath).slice(0, 15);
  void postToWebview(ctx.webview, MessageType.TAG_PREVIEW, {
    tag,
    docs: taggedDocs,
  });
}

async function handleOpenTaggedDoc(
  message: RoutedMessage<typeof MessageType.OPEN_TAGGED_DOC>,
): Promise<void> {
  const fsPath = message.fsPath;
  const uri = vscode.Uri.file(fsPath);
  await vscode.commands.executeCommand("vscode.openWith", uri, "flow.editor");
}

/** Validate a note path typed in a broken wikilink or edit dialog. */
export function validateNewNotePath(raw: string): string[] | null {
  const cleaned = raw.trim().replace(/\\/g, "/");
  if (!cleaned) return null;
  const segments = cleaned.split("/");
  const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
  for (const segment of segments) {
    if (!segment || segment === "." || segment === "..") return null;
    if (/[<>:"|?*]/.test(segment)) return null;
    for (let i = 0; i < segment.length; i++) {
      if (segment.charCodeAt(i) < 32) return null;
    }
    if (/[. ]$/.test(segment) || reserved.test(segment)) return null;
  }
  return segments;
}

async function handleCreateWikilink(
  message: RoutedMessage<typeof MessageType.CREATE_WIKILINK>,
  ctx: HandlerContext,
): Promise<void> {
  const { target } = splitWikilinkIdentifier(message.identifier);
  const cleaned = target.trim() || "untitled";
  const segments = validateNewNotePath(cleaned);
  if (!segments) {
    vscode.window.showWarningMessage(
      `Cannot create note "${cleaned}": the name is not a valid file path.`,
    );
    return;
  }
  const workspaceFolder =
    vscode.workspace.getWorkspaceFolder(ctx.document.uri)?.uri.fsPath ??
    vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ??
    "";
  const basePath =
    ctx.document.uri.scheme === "file"
      ? ctx.document.uri.fsPath
      : workspaceFolder;
  if (!basePath) return;
  const p = pathStyleFor(basePath);
  const docDir =
    ctx.document.uri.scheme === "file" ? p.dirname(basePath) : basePath;
  const config = getExtensionConfig();
  let targetBase = docDir;
  if (workspaceFolder && config.wikilinksNewNoteLocation === "vaultRoot") {
    targetBase = workspaceFolder;
  } else if (
    workspaceFolder &&
    config.wikilinksNewNoteLocation === "customFolder"
  ) {
    const folderSegments = validateNewNotePath(
      config.wikilinksNewNoteFolder || "notes",
    );
    if (!folderSegments) {
      vscode.window.showWarningMessage(
        `Cannot create note: the configured new-note folder "${config.wikilinksNewNoteFolder}" is not a valid path.`,
      );
      return;
    }
    targetBase = p.join(workspaceFolder, ...folderSegments);
  }
  const fileName = `${segments[segments.length - 1]}.md`;
  const parentDir = p.join(targetBase, ...segments.slice(0, -1));
  const newFileUri = vscode.Uri.file(p.join(parentDir, fileName));
  try {
    await vscode.workspace.fs.stat(newFileUri);
  } catch {
    // File doesn't exist — create missing folders, then the note with its H1.
    await vscode.workspace.fs.createDirectory(vscode.Uri.file(parentDir));
    const heading = segments[segments.length - 1];
    const content = Buffer.from(`# ${heading}\n`, "utf8");
    await vscode.workspace.fs.writeFile(newFileUri, content);
  }
  await vscode.commands.executeCommand(
    "vscode.openWith",
    newFileUri,
    "flow.editor",
  );
}

// HostPlugin manifest — delegates to the existing register function above.
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router, _ctx) {
    registerWikilinkHandlers(router);
  },
};
