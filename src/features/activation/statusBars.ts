import type { FeatureActivator } from "../../core/featureActivator";
import * as FlowStatusBar from "../flow/statusBar";
import { initializeSpellCheckStatusBar } from "../spellcheck/spellCheckStatusBar";
import { warmUp as warmUpSpellChecker } from "../spellcheck/spellChecker";
import { WordCountFeature } from "../wordCount";
import { activateAgentMarkdown } from "../agentMarkdown";

export const flowStatusBarActivator: FeatureActivator = {
  id: "flow-status-bar",
  activate: ({ extensionContext }) => {
    // Initialize the Flow status bar item
    FlowStatusBar.initializeFlowStatusBar(extensionContext);
  },
};

export const spellCheckStatusBarActivator: FeatureActivator = {
  id: "spellcheck-status-bar",
  activate: ({ extensionContext }) => {
    // Initialize spell check status bar toggle and warm up the dictionary.
    initializeSpellCheckStatusBar(extensionContext);
    warmUpSpellChecker();
  },
};

export const wordCountActivator: FeatureActivator = {
  id: "word-count",
  activate: ({ extensionContext }) => {
    new WordCountFeature().activate(extensionContext);
  },
};

export const agentMarkdownActivator: FeatureActivator = {
  id: "agent-markdown",
  activate: ({ extensionContext }) => {
    // Agent Markdown syntax: flow-markdown diagnostics + "Add Markdown skill"
    // status bar item (spec 120). Background work only — no sync fs at activation.
    activateAgentMarkdown(extensionContext);
  },
};
