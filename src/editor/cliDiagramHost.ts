/**
 * Shared host behaviour for registry CLI diagram messages: render through the
 * diagram CLI seam and open the tool's download page. Used by the note fence
 * handler and the preview-first file editor.
 */

import * as vscode from "vscode";
import { postToWebview } from "../core/postToWebview";
import {
  invalidateDiagramCliAvailability,
  renderDiagramWithCli,
  type DiagramCliId,
} from "../services/diagramCli";
import {
  cliInstallForFormat,
  diagramFormatById,
  diagramFormatLabel,
  isCliDiagramFormatId,
} from "../shared/diagramFormats";
import type {
  CliDiagramError,
  CliDiagramRenderResult,
} from "../shared/cliDiagramTypes";
import { MessageType } from "../shared/messageTypes";

function unknownFormatError(formatId: string): CliDiagramError {
  return {
    code: "engine-unavailable",
    message: "Unknown diagram format",
    reason: `No CLI diagram format is registered for "${formatId}".`,
    diagnostics: [],
    formatId,
    cliName: diagramFormatLabel(formatId),
  };
}

export async function renderCliDiagramForWebview(
  formatId: string,
  source: string,
  nodeId: string,
): Promise<CliDiagramRenderResult> {
  if (!isCliDiagramFormatId(formatId)) {
    return { ok: false, error: unknownFormatError(formatId) };
  }
  const result = await renderDiagramWithCli(formatId, source, nodeId);
  if (!result.ok) return result;
  if (result.outputFormat !== "svg") {
    return {
      ok: false,
      error: {
        ...unknownFormatError(formatId),
        code: "render-failed",
        message: `${diagramFormatLabel(formatId)} did not produce SVG`,
        reason: `The CLI wrote ${result.outputFormat} output; this preview expects SVG.`,
      },
    };
  }
  return { ok: true, svg: result.output.toString("utf8") };
}

export async function openCliDiagramDocs(formatId: string): Promise<void> {
  const docsUrl = cliInstallForFormat(formatId)?.docsUrl;
  if (!docsUrl || !docsUrl.startsWith("https://")) return;
  await vscode.env.openExternal(vscode.Uri.parse(docsUrl));
}

export async function replyCliDiagramRender(
  webview: vscode.Webview,
  formatId: string,
  source: string,
  requestId: string,
  recheck = false,
): Promise<void> {
  if (recheck && isCliDiagramFormatId(formatId)) {
    const cliId = diagramFormatById(formatId)?.cli?.id as
      DiagramCliId | undefined;
    invalidateDiagramCliAvailability(cliId);
  }
  const result = await renderCliDiagramForWebview(
    formatId,
    source,
    `cli-${Date.now()}`,
  );
  await postToWebview(webview, MessageType.CLI_DIAGRAM_RENDERED, {
    requestId,
    result,
  });
}
