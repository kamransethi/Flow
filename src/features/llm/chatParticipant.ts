import * as vscode from "vscode";
import {
  getActiveDocumentUri,
  getSelectedText,
} from "../../core/activeWebview";
import { getExtensionConfig } from "../../config/extensionConfig";
import { NO_IDE_MODELS_MESSAGE, selectIdeAgentModel } from "./ideAgentModels";
import { logError, logWarn } from "../../core/logger";
import { toErrorMessage } from "../../shared/errorUtils";

/** Registers the Copilot Chat participant that exposes the open document. */
export function registerChatParticipant(
  context: vscode.ExtensionContext,
): void {
  // Register Copilot Chat Participant — makes the current document available to Copilot
  try {
    if (typeof vscode.chat?.createChatParticipant === "function") {
      const participant = vscode.chat.createChatParticipant(
        "flow.chat",
        async (request, _context, stream, _token) => {
          // Runs inside the host's chat, with the model the user picked
          // there, so it is not gated on Flow's own AI connection (ADR 0016;
          // reassessment § 8.1).
          // Provide the current document content as context
          let docContent = "";
          let docUri: vscode.Uri | undefined;

          // First, try the explicitly tracked active document URI
          const activeUri = getActiveDocumentUri();
          if (activeUri) {
            for (const doc of vscode.workspace.textDocuments) {
              if (
                doc.uri.toString() === activeUri.toString() &&
                !doc.isClosed
              ) {
                docContent = doc.getText();
                docUri = doc.uri;
                break;
              }
            }
          }

          // Fallback: find any open markdown document
          if (!docContent) {
            for (const doc of vscode.workspace.textDocuments) {
              if (doc.languageId === "markdown" && !doc.isClosed) {
                docContent = doc.getText();
                docUri = doc.uri;
                break;
              }
            }
          }

          if (!docContent) {
            stream.markdown(
              "No markdown document is currently open in the Visual AI Markdown Editor.",
            );
            return;
          }

          // Reference the active file so Copilot knows the context
          if (docUri) {
            stream.reference(docUri);
          }

          // Include currently selected text if any
          const selText = getSelectedText();

          // The model picked in the Chat view; older hosts without
          // `request.model` fall back to Flow's IDE agent model choice.
          const model =
            request.model ??
            (await selectIdeAgentModel(getExtensionConfig().ideAgentModel));
          if (!model) {
            stream.markdown(NO_IDE_MODELS_MESSAGE);
            return;
          }

          let systemPrompt =
            "You are a writing assistant. The user is editing the following markdown document:\n\n---\n" +
            docContent +
            "\n---\n";
          if (selText) {
            systemPrompt +=
              "\nThe user currently has the following text selected in the editor:\n\n```\n" +
              selText +
              "\n```\n";
          }
          systemPrompt += `\nUser question: ${request.prompt}`;

          try {
            const response = await model.sendRequest(
              [vscode.LanguageModelChatMessage.User(systemPrompt)],
              {},
              _token,
            );
            for await (const chunk of response.text) {
              stream.markdown(chunk);
            }
          } catch (error) {
            logError(
              "[Flow][Chat]",
              `Chat participant request failed: ${toErrorMessage(error)}`,
              { toast: false },
            );
            stream.markdown(
              "**The chat model request failed.** Check that the selected model is available and try again.",
            );
          }
        },
      );
      participant.iconPath = vscode.Uri.joinPath(
        context.extensionUri,
        "icon.png",
      );
      context.subscriptions.push(participant);
    }
  } catch (error) {
    logWarn(
      "[Flow][Chat]",
      `Chat participant registration failed: ${toErrorMessage(error)}`,
    );
  }
}
