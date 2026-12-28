/**
 * SAVE_IMAGE host completion: writes the uploaded image into the workspace,
 * resolves the final relative path, completes any pending-image placeholder
 * token in a hidden tab's TextDocument (spec 235 P0) and replies IMAGE_SAVED.
 */
import * as vscode from "vscode";
import * as path from "path";
import * as os from "os";
import { MessageType } from "../shared/messageTypes";
import { postToWebview } from "../core/postToWebview";
import type { HandlerContext } from "./messageRouter";
import type { DocumentSync } from "./handlers/documentSyncHandler";
import {
  getDocumentDirectory,
  resolveMediaTargetFolder,
  ensureRelativePrefix,
  resolveUniqueFilePath,
} from "./utils/pathUtils";
import { logError, logInfo } from "../core/logger";
import { showError } from "../features/notifications";
import {
  hasPendingImagePlaceholder,
  removePendingImagePlaceholder,
  replacePendingImagePlaceholder,
} from "../shared/pendingImage";

const SCOPE = "[Flow][Images]";

/** Persisted placeholder cleanup for a failed upload (hidden/reopened tabs). */
async function failPendingImage(
  placeholderId: string,
  ctx: HandlerContext,
  sync?: DocumentSync,
): Promise<void> {
  if (!sync) return;
  const { document, webview } = ctx;
  sync.recordPendingImageResult(placeholderId, null);
  if (!hasPendingImagePlaceholder(document.getText(), placeholderId)) return;
  await sync.enqueueEdit(document.uri.toString(), async () => {
    const latest = document.getText();
    if (!hasPendingImagePlaceholder(latest, placeholderId)) return;
    const applied = await sync.applyEdit(
      removePendingImagePlaceholder(latest, placeholderId),
      document,
    );
    if (applied) await sync.updateWebview(document, webview, true);
  });
}

export async function handleSaveImage(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
  sync?: DocumentSync,
): Promise<void> {
  const { document, webview } = ctx;
  const placeholderId = message.placeholderId as string;
  const name = message.name as string;
  const data = message.data as number[];
  const imageFolderName = (message.targetFolder as string) || "images";
  const messageMediaPathBase = message.mediaPathBase as string | undefined;
  const effectiveGetConfig: typeof ctx.getConfig = messageMediaPathBase
    ? (key, defaultValue) =>
        key === "mediaPathBase"
          ? (messageMediaPathBase as typeof defaultValue)
          : ctx.getConfig(key, defaultValue)
    : ctx.getConfig;

  const imagesDir = resolveMediaTargetFolder(
    document,
    imageFolderName,
    effectiveGetConfig,
  );
  if (!imagesDir) {
    const errorMessage = "Cannot save image: no base directory available";
    await failPendingImage(placeholderId, ctx, sync);
    void showError(errorMessage);
    await postToWebview(webview, MessageType.IMAGE_ERROR, {
      placeholderId,
      error: errorMessage,
    });
    return;
  }

  logInfo(SCOPE, `Saving image "${name}" to folder: ${imagesDir}`);
  try {
    await vscode.workspace.fs.createDirectory(vscode.Uri.file(imagesDir));
    const { filePath: imagePath, fileUri: imageUri } =
      await resolveUniqueFilePath(imagesDir, name, "Cannot save image");
    await vscode.workspace.fs.writeFile(imageUri, new Uint8Array(data));

    const docDir = getDocumentDirectory(document);
    const markdownDir =
      docDir ??
      (document.uri.scheme === "file"
        ? path.dirname(document.uri.fsPath)
        : os.homedir());
    const relativePath = ensureRelativePrefix(
      path.relative(markdownDir, imagePath).replace(/\\/g, "/"),
    );

    logInfo(SCOPE, `Image saved successfully. Path: ${relativePath}`);

    // A retain-off tab hidden mid-upload persisted the pending-image token
    // instead of base64 bytes; complete the reference in the TextDocument.
    // Record first so a hide-time EDIT queued after this task reconciles too.
    sync?.recordPendingImageResult(placeholderId, relativePath);
    if (sync && hasPendingImagePlaceholder(document.getText(), placeholderId)) {
      await sync.enqueueEdit(document.uri.toString(), async () => {
        const latest = document.getText();
        if (!hasPendingImagePlaceholder(latest, placeholderId)) return;
        const applied = await sync.applyEdit(
          replacePendingImagePlaceholder(latest, placeholderId, relativePath),
          document,
        );
        // A webview reopened before the save finished still shows the token.
        if (applied) await sync.updateWebview(document, webview, true);
      });
    }

    await postToWebview(webview, MessageType.IMAGE_SAVED, {
      placeholderId,
      newSrc: relativePath,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    await failPendingImage(placeholderId, ctx, sync);
    void showError(error, "Failed to save image");
    logError(SCOPE, `Failed to save image: ${errorMessage}`, { toast: false });
    await postToWebview(webview, MessageType.IMAGE_ERROR, {
      placeholderId,
      error: errorMessage,
    });
  }
}
