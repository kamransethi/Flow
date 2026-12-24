/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import type * as vscode from "vscode";
import * as FlowGraph from "./features/flow/index";
import { eventBus } from "./core/eventBus";
import { activateFeatures } from "./core/featureActivator";
import type { FeatureActivator } from "./core/featureActivator";
import { loggingActivator } from "./features/activation/logging";
import { flowThemeActivator } from "./features/activation/flowTheme";
import { aiContextActivator } from "./features/activation/aiContext";
import { pluginsActivator } from "./features/activation/plugins";
import { updatesActivator } from "./features/activation/updates";
import { editorsActivator } from "./features/activation/editors";
import { agentReviewActivator } from "./features/activation/agentReview";
import { workspaceEventsActivator } from "./features/activation/workspaceEvents";
import { activeEditorContextActivator } from "./features/activation/activeEditorContext";
import {
  flowCommandsActivator,
  linkGuardiansActivator,
  knowledgeGraphActivator,
  wikilinksActivator,
} from "./features/activation/flow";
import { linkHealthActivator } from "./features/activation/linkHealth";
import { semanticIndexActivator } from "./features/activation/semantic";
import {
  flowStatusBarActivator,
  spellCheckStatusBarActivator,
  wordCountActivator,
  agentMarkdownActivator,
} from "./features/activation/statusBars";
import { flowStatusActivator } from "./features/activation/flowStatus";
import {
  gitSyncCommandActivator,
  spellCheckCommandsActivator,
  llmCommandsActivator,
  editorCommandsActivator,
  openWithSystemActivator,
  featureTourActivator,
  cliCommandsActivator,
  chatParticipantActivator,
} from "./features/activation/commands";
import { doctorActivator } from "./features/activation/doctor";
import { flowHomeActivator } from "./features/activation/flowHome";

/** Activation order is load-bearing — see ADR 0011 before reordering. */
export const FEATURE_ACTIVATORS: readonly FeatureActivator[] = [
  loggingActivator,
  flowThemeActivator,
  aiContextActivator,
  pluginsActivator,
  updatesActivator,
  editorsActivator,
  agentReviewActivator,
  workspaceEventsActivator,
  activeEditorContextActivator,
  flowCommandsActivator,
  linkGuardiansActivator,
  knowledgeGraphActivator,
  wikilinksActivator,
  linkHealthActivator,
  semanticIndexActivator,
  flowStatusBarActivator,
  spellCheckStatusBarActivator,
  wordCountActivator,
  agentMarkdownActivator,
  flowStatusActivator,
  gitSyncCommandActivator,
  spellCheckCommandsActivator,
  llmCommandsActivator,
  editorCommandsActivator,
  openWithSystemActivator,
  featureTourActivator,
  cliCommandsActivator,
  chatParticipantActivator,
  flowHomeActivator,
  doctorActivator,
];

export function activate(context: vscode.ExtensionContext) {
  activateFeatures(FEATURE_ACTIVATORS, context);
}

export function deactivate() {
  FlowGraph.deactivate();
  eventBus.dispose();
}
