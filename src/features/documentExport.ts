/**
 * Author: Flux Software
 *
 * Licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See LICENSE file in the project root for details.
 */

/**
 * @file documentExport.ts - PDF and Word document export (orchestrator)
 * @description Thin orchestrator that delegates to focused modules:
 *   - chromeDetection.ts — Chrome/Chromium detection, validation, user prompts
 *   - exportPathUtils.ts — image path resolution (markdown & HTML)
 *   - exportStyles.ts   — HTML/CSS generation for PDF export
 *
 * All public symbols are re-exported for backward compatibility with tests.
 */

import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";
import { spawn } from "child_process";
import JSZip from "jszip";

// ── Re-exports from extracted modules (keeps existing import paths working) ──
export {
  type ChromeValidationResult,
  type ChromeDetectionResult,
  validateChromePath,
  findChromeExecutable,
  promptForChromePath,
  ensureChromePath,
  resolveChromeExecutable,
} from "./chromeDetection";
export { resolveHtmlImagePaths } from "./exportPathUtils";
export { buildExportHTML } from "./exportStyles";

// ── Local imports from extracted modules ──
import { ensureChromePath, findChromeExecutable } from "./chromeDetection";
import { resolveHtmlImagePaths } from "./exportPathUtils";
import { buildExportHTML, getDocxDocumentOptions } from "./exportStyles";
import { postProcessDocx } from "./docxPostProcess";
import { createHtmlRenderer } from "./documentSerializer/renderers/htmlRenderer";
import { renderPageViewExportHtml } from "./pageViewExport";
import { isPageViewEnabled } from "../shared/pageView";
import { renderDiagramStaticPng } from "./diagramRenderer";
import { resolveDiagramFormat } from "../shared/diagramFormats";
import { nextDiagramId } from "../shared/diagramIds";
import {
  startLongRunningOperation,
  type LongRunningOperation,
} from "../core/longRunningOperation";
import { confirmModal } from "./notifications";
import { logWarn } from "../core/logger";
import { probeTool } from "../services/toolProbe";
import {
  registerDoctorCheck,
  type DoctorCheckResult,
} from "../services/doctorChecks";
import type {
  ProseMirrorJSON,
  DiagramAsset,
  LocalImageRef,
  WalkContext,
} from "./documentSerializer/types";

// ── Types ───────────────────────────────────────────────────────────

interface MermaidImage {
  id: string;
  pngDataUrl: string;
  originalSvg: string;
  width?: number;
  height?: number;
}

// ── Helpers ─────────────────────────────────────────────────────────

export async function checkWordExportDeps(): Promise<DoctorCheckResult> {
  const { path: chromePath } = await findChromeExecutable();
  if (!chromePath) {
    return {
      status: "warn",
      detail: "Chrome/Chromium not found",
      fixHint:
        "Install Google Chrome or Chromium, or set the export.chromePath setting to a browser executable.",
      tools: [{ name: "Chrome/Chromium", status: "warn", note: "not found" }],
    };
  }
  const probe = probeTool(chromePath);
  if (!probe.found) {
    return {
      status: "warn",
      detail: `Found ${chromePath} but it failed to run: ${probe.output}`,
      fixHint:
        "Reinstall Chrome/Chromium, or set the export.chromePath setting to a working browser executable.",
      tools: [
        {
          name: "Chrome/Chromium",
          status: "warn",
          path: chromePath,
          note: probe.output,
        },
      ],
    };
  }
  return {
    status: "pass",
    detail: probe.output,
    tools: [
      {
        name: "Chrome/Chromium",
        status: "pass",
        version: probe.version,
        path: chromePath,
      },
    ],
  };
}

registerDoctorCheck({
  id: "word-export-deps",
  label: "Word/PDF export (Chrome/Chromium)",
  description: "Required to export documents to Word or PDF",
  priority: 7,
  run: checkWordExportDeps,
});

function getDocumentBasePath(document: vscode.TextDocument): string {
  if (document.uri.scheme === "file") {
    return path.dirname(document.uri.fsPath);
  }
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
  if (workspaceFolder) {
    return workspaceFolder.uri.fsPath;
  }
  return os.homedir();
}

async function showExportWarning(format: string): Promise<boolean> {
  const formatName = format === "pdf" ? "PDF" : "Word";
  const message = `Export to ${formatName} works best with simple markdown files.\n\nKnown limitations:\n• Images (especially remote URLs)\n• Mermaid diagrams\n• Embedded Excel/spreadsheet files (skipped — not yet supported)\n• Complex markdown structures\n\nSome content may not render correctly in the exported document.`;
  return confirmModal(message, "I Understand");
}

// ── Main entry point ────────────────────────────────────────────────

export async function exportDocument(
  format: string,
  html: string,
  _mermaidImages: MermaidImage[],
  title: string,
  document: vscode.TextDocument,
  pageView = false,
): Promise<void> {
  const userConfirmed = await showExportWarning(format);
  if (!userConfirmed) {
    return;
  }

  const docBasePath = getDocumentBasePath(document);
  const resolvedHtml = resolveHtmlImagePaths(html, docBasePath);
  const exportTheme = "light";

  const sourceFileName =
    document.uri.scheme === "file"
      ? path.basename(document.uri.fsPath, path.extname(document.uri.fsPath))
      : title;
  const defaultFilename = (sourceFileName || "document").replace(
    /[<>:"/\\|?*]/g,
    "-",
  );
  const extension = format === "pdf" ? "pdf" : "docx";
  const filters: Record<string, string[]> = {};
  filters[format === "pdf" ? "PDF Document" : "Word Document"] = [extension];

  const saveUri = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file(
      path.join(docBasePath, `${defaultFilename}.${extension}`),
    ),
    filters,
  });

  if (!saveUri) {
    return;
  }

  const uri = saveUri;

  const operation = startLongRunningOperation({
    title: `Export to ${format.toUpperCase()}`,
    statusMessage: `Exporting to ${format.toUpperCase()}...`,
    scope: "[Flow][Export]",
  });
  try {
    let exportSucceeded = false;

    if (format === "pdf") {
      exportSucceeded = await exportToPDF(
        resolvedHtml,
        exportTheme,
        uri.fsPath,
        operation,
        document,
      );
    } else if (format === "docx") {
      exportSucceeded = await exportToWord(
        resolvedHtml,
        exportTheme,
        uri.fsPath,
        defaultFilename,
        operation,
        pageView,
      );
    }

    if (exportSucceeded) {
      const fileName = path.basename(uri.fsPath);
      const openLabel = "Open";
      const showInFolderLabel = "Show in Folder";
      const choice = await operation.success(
        `Document exported successfully to ${fileName}`,
        openLabel,
        showInFolderLabel,
      );
      if (choice === openLabel) {
        try {
          if (fs.existsSync(uri.fsPath)) {
            await vscode.env.openExternal(vscode.Uri.file(uri.fsPath));
          }
        } catch (error) {
          logWarn(
            "[Flow][Export]",
            `Failed to open file: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      } else if (choice === showInFolderLabel) {
        try {
          if (fs.existsSync(uri.fsPath)) {
            await vscode.commands.executeCommand(
              "revealFileInOS",
              vscode.Uri.file(uri.fsPath),
            );
          }
        } catch (error) {
          logWarn(
            "[Flow][Export]",
            `Failed to reveal file: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
    }
  } catch (error) {
    operation.failure(error, "Export failed");
  } finally {
    operation.dispose();
  }
}

// ── New payload-based entry point (uses walkPmJson + HtmlRenderer) ─────────

/**
 * Export a document from the structured DocumentExportPayload produced by
 * `collectDocumentPayload` in the webview. Converts the ProseMirror JSON to
 * HTML server-side via the shared AST walker + HtmlRenderer, then delegates
 * to the same PDF/DOCX pipeline as `exportDocument`.
 */
export async function exportDocumentFromPayload(
  payload: {
    format: "pdf" | "docx";
    doc: Record<string, unknown>;
    assets: Array<{
      nodeId: string;
      format: string;
      pngDataUrl: string;
    }>;
    localImages: Array<{ relativeSrc: string; absolutePath: string }>;
    title: string;
    frontmatter: Record<string, unknown>;
    sourceFilePath: string;
  },
  document: vscode.TextDocument,
): Promise<void> {
  // Build lookup maps expected by WalkContext
  const assetsMap = new Map<string, DiagramAsset>(
    payload.assets.map((a) => [a.nodeId, a]),
  );

  // Pre-render any inline diagram whose payload lacks a captured PNG, driven
  // by the registry row's export capability (spec 276 FR-018).
  const linkedContentCounts = new Map<string, number>();
  const preProcessNode = async (node: any) => {
    if (!node) return;
    if (node.type === "linkedContent") {
      const format = node.attrs?.format;
      const mode = node.attrs?.mode ?? "inline";
      const row =
        typeof format === "string" ? resolveDiagramFormat(format) : undefined;
      if (mode !== "external" && format && row && row.export.length > 0) {
        const nodeId = nextDiagramId(linkedContentCounts, format);

        const existing = assetsMap.get(nodeId);
        if (!existing || !existing.pngDataUrl) {
          const textContent = (node.content ?? [])
            .map((c: any) => c.text ?? "")
            .join("");

          if (textContent.trim()) {
            try {
              const buffer = await renderDiagramStaticPng(
                row.id,
                textContent,
                nodeId,
              );
              if (buffer) {
                const pngDataUrl = `data:image/png;base64,${buffer.toString("base64")}`;
                assetsMap.set(nodeId, { nodeId, format, pngDataUrl });
              }
            } catch (err) {
              logWarn(
                "[Flow][Export]",
                `Dynamic server-side ${row.label} render failed: ${err instanceof Error ? err.message : String(err)}`,
              );
            }
          }
        }
      }
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        await preProcessNode(child);
      }
    }
  };
  await preProcessNode(payload.doc);

  const localImagesMap = new Map<string, LocalImageRef>(
    payload.localImages.map((img) => [img.relativeSrc, img]),
  );

  const context: WalkContext = {
    assets: assetsMap,
    localImages: localImagesMap,
  };

  const pageView = isPageViewEnabled(payload.frontmatter);
  const doc = payload.doc as unknown as ProseMirrorJSON;
  // `\newpage` is an authored, portable break: it breaks in export even
  // when Page view is off for the note (footer numbers still follow the
  // Page view switch). Break-free documents render identically either way.
  const html = renderPageViewExportHtml(doc, createHtmlRenderer(), context);

  // @turbodocx/html-to-docx and puppeteer only fetch http/https — file://
  // URLs are silently skipped. Inline local images as base64 data URLs so
  // they survive the DOCX/PDF conversion.
  const inlinedHtml = await inlineLocalImages(html, payload.localImages);

  // Delegate to the existing export pipeline (HTML → PDF/DOCX)
  await exportDocument(
    payload.format,
    inlinedHtml,
    [],
    payload.title,
    document,
    pageView,
  );
}

/**
 * Replace `file:///abs/path` image src attrs with base64 data URLs so that
 * DOCX/PDF renderers (which only load http/https) can embed the images.
 */
async function inlineLocalImages(
  html: string,
  localImages: Array<{ relativeSrc: string; absolutePath: string }>,
): Promise<string> {
  if (localImages.length === 0) return html;

  const mime = (p: string): string => {
    const ext = path.extname(p).toLowerCase();
    if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
    if (ext === ".png") return "image/png";
    if (ext === ".gif") return "image/gif";
    if (ext === ".webp") return "image/webp";
    if (ext === ".svg") return "image/svg+xml";
    return "image/png";
  };

  let result = html;
  for (const img of localImages) {
    const fileUrl = `file://${img.absolutePath}`;
    if (!result.includes(fileUrl)) continue;
    try {
      const data = await fs.promises.readFile(img.absolutePath);
      const dataUrl = `data:${mime(img.absolutePath)};base64,${data.toString("base64")}`;
      result = result.split(fileUrl).join(dataUrl);
    } catch {
      // Image unreadable — leave the file:// URL; renderer will skip it
    }
  }
  return result;
}

// ── PDF export ──────────────────────────────────────────────────────

async function exportToPDF(
  html: string,
  theme: string,
  outputPath: string,
  operation: LongRunningOperation,
  document: vscode.TextDocument,
): Promise<boolean> {
  operation.report("Preparing PDF export…");

  const chromePath = await ensureChromePath(
    {
      report: ({ message }) => {
        if (message) operation.report(message);
      },
    },
    operation.token,
  );
  if (!chromePath) {
    return false;
  }

  const completeHtml = buildExportHTML(html, theme, "pdf");
  const docDir = getDocumentBasePath(document);
  const htmlWithBase = completeHtml.replace(
    "<head>",
    `<head><base href="file://${docDir}/">`,
  );

  const tempDir = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), "flow-export-"),
  );
  const tempHtmlPath = path.join(tempDir, "export.html");

  try {
    await fs.promises.writeFile(tempHtmlPath, htmlWithBase, "utf8");
  } catch (error) {
    const wrapped = new Error(
      `Failed to write temporary HTML for export: ${error}`,
    ) as Error & {
      cause?: unknown;
    };
    wrapped.cause = error;
    throw wrapped;
  }

  try {
    operation.report("Launching Chrome...");

    const chromeArgs = [
      "--headless=chrome",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-software-rasterizer",
      "--disable-dev-shm-usage",
      "--allow-file-access-from-files",
      "--print-to-pdf-no-header",
      "--print-to-pdf=" + outputPath,
      `file://${tempHtmlPath}`,
    ];

    operation.report("Rendering PDF...");
    operation.log(`$ chrome ${chromeArgs.join(" ")}`);
    await runChrome(chromePath, chromeArgs);
    return true;
  } catch (error) {
    const errMessage =
      error instanceof Error
        ? error.message
        : "Unknown error while exporting to PDF";
    const wrapped = new Error(errMessage) as Error & { cause?: unknown };
    wrapped.cause = error;
    throw wrapped;
  } finally {
    try {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    } catch (cleanupError) {
      logWarn(
        "[Flow][Export]",
        `Failed to clean up temporary export directory: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`,
      );
    }
  }
}

async function runChrome(
  executablePath: string,
  args: string[],
): Promise<void> {
  return new Promise((resolve, reject) => {
    const spawnOptions: {
      stdio: "ignore";
      windowsHide?: boolean;
      detached?: boolean;
      shell?: boolean;
    } = {
      stdio: "ignore",
    };

    if (process.platform === "win32") {
      spawnOptions.windowsHide = true;
      spawnOptions.detached = false;
      spawnOptions.shell = false;
    }

    const chromeProcess = spawn(executablePath, args, spawnOptions);

    chromeProcess.once("error", (error: unknown) => {
      reject(
        new Error(
          `Failed to launch Chrome: ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
    });

    chromeProcess.once("exit", (code: number | null) => {
      if (code === 0) {
        resolve();
      } else {
        reject(
          new Error(
            `Chrome exited with code ${code}. Install or point to a working Chrome/Chromium via "flow.chromePath".`,
          ),
        );
      }
    });
  });
}

// ── Word export ─────────────────────────────────────────────────────

function stripFrontmatter(html: string): string {
  // Remove <div data-type="frontmatter">...</div> — metadata, not document body
  return html
    .replace(/<div[^>]*data-type="frontmatter"[^>]*>[\s\S]*?<\/div>/i, "")
    .trim();
}

async function exportToWord(
  html: string,
  theme: string,
  outputPath: string,
  title: string,
  operation: LongRunningOperation,
  pageView = false,
): Promise<boolean> {
  operation.report("Preparing document…");

  const cleanHtml = stripFrontmatter(html);
  const fullHtml = buildExportHTML(cleanHtml, theme, "docx");
  const options = getDocxDocumentOptions(title, pageView);

  operation.report("Converting to Word format…");

  // Dynamic import — large library, only load when needed
  const mod = await import("@turbodocx/html-to-docx");
  const HTMLtoDOCX = (mod.default ?? mod) as (
    html: string,
    header: null,
    options: object,
  ) => Promise<Buffer | ArrayBuffer>;

  const result = await HTMLtoDOCX(fullHtml, null, options);
  const rawBuffer =
    result instanceof Buffer ? result : Buffer.from(result as ArrayBuffer);
  const buffer = await postProcessDocx(
    await stripLeadingBlankParagraph(rawBuffer),
  );

  await fs.promises.writeFile(outputPath, buffer);
  return true;
}

/**
 * @turbodocx/html-to-docx unconditionally emits an empty `<w:p>` as the
 * first body element (right after `<w:sectPr>`), regardless of the input
 * HTML — verified by generating a DOCX from minimal HTML and inspecting
 * word/document.xml. Strip it in post-processing so exported files don't
 * open with a blank line users have to delete by hand.
 */
async function stripLeadingBlankParagraph(buffer: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buffer);
  const docXmlFile = zip.file("word/document.xml");
  if (!docXmlFile) return buffer;

  const xml = await docXmlFile.async("string");
  const sectPrEnd = xml.indexOf("</w:sectPr>");
  if (sectPrEnd === -1) return buffer;

  const afterSectPr = sectPrEnd + "</w:sectPr>".length;
  const tail = xml.slice(afterSectPr);
  const leadingParagraph = /^\s*<w:p>([\s\S]*?)<\/w:p>/.exec(tail);
  if (!leadingParagraph) return buffer;

  const hasVisibleContent =
    /<w:t[^/]*>[^<]+<\/w:t>|<w:drawing|<w:tab\b|<w:br\b/.test(
      leadingParagraph[1],
    );
  if (hasVisibleContent) return buffer;

  const patchedXml =
    xml.slice(0, afterSectPr) + tail.slice(leadingParagraph[0].length);
  zip.file("word/document.xml", patchedXml);
  return zip.generateAsync({ type: "nodebuffer" });
}
