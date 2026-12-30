import type { FeatureActivator } from "../../core/featureActivator";
import { registerGitSyncCommand } from "../gitSync/commands";
import { registerSpellCheckCommands } from "../spellcheck/commands";
import { registerLlmCommands } from "../llm/commands";
import { registerChatParticipant } from "../llm/chatParticipant";
import { registerEditorCommands } from "../editorCommands";
import { registerOpenWithSystemCommand } from "../openWithSystem";
import {
  registerFeatureTourCommand,
  registerFeatureTourOpenMarker,
} from "../featureTour";

export const gitSyncCommandActivator: FeatureActivator = {
  id: "git-sync-command",
  activate: ({ extensionContext }) => {
    registerGitSyncCommand(extensionContext);
  },
};

export const spellCheckCommandsActivator: FeatureActivator = {
  id: "spellcheck-commands",
  activate: ({ extensionContext }) => {
    registerSpellCheckCommands(extensionContext);
  },
};

export const llmCommandsActivator: FeatureActivator = {
  id: "llm-commands",
  activate: ({ extensionContext }) => {
    registerLlmCommands(extensionContext);
  },
};

export const editorCommandsActivator: FeatureActivator = {
  id: "editor-commands",
  activate: ({ extensionContext }) => {
    registerEditorCommands(extensionContext);
  },
};

export const openWithSystemActivator: FeatureActivator = {
  id: "open-with-system",
  activate: ({ extensionContext }) => {
    registerOpenWithSystemCommand(extensionContext);
  },
};

export const featureTourActivator: FeatureActivator = {
  id: "feature-tour",
  activate: ({ extensionContext }) => {
    registerFeatureTourCommand(extensionContext);
    registerFeatureTourOpenMarker(extensionContext);
  },
};

export { cliCommandsActivator } from "../cliCommands";

export const chatParticipantActivator: FeatureActivator = {
  id: "chat-participant",
  activate: ({ extensionContext }) => {
    registerChatParticipant(extensionContext);
  },
};
