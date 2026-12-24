/**
 * Settings → AI connection (spec 129, ADR 0016). The rows depend on the
 * connection and, for the Local IDE agent, on the host:
 * - Disabled: the connection select and why nothing else is shown.
 * - Local IDE agent in VS Code: a model list from `vscode.lm` (all vendors).
 * - Ollama-compatible endpoint: endpoint + Test connection, model, image analysis.
 * Model lists load for the selected connection only (no probing while
 * Disabled, ADR 0016). The row controls are the page's own `SettingControl`s,
 * passed in as `renderSetting`.
 */

import { useEffect, type ReactNode } from "react";
import { MessageType } from "../../../../shared/messageTypes";
import {
  asAiConnection,
  type HostAgentKind,
} from "../../../../shared/aiConnection";
import { PRODUCT } from "../../../../shared/productIdentity";
import type { SettingDef } from "../../../settings/settingsPageTypes";
import { AI_CONNECTION_ITEMS } from "../../../settings/pages/aiPage";
import { InlineStatus } from "../../../components/InlineStatus";
import {
  SectionHeading,
  SettingsGroup,
  SettingsSection,
} from "../SettingsControls";

export const AI_DISABLED_NOTE = `AI is off, so ${PRODUCT.shortName} shows no AI actions and sends nothing to a model. Choose Local IDE agent to use GitHub Copilot, or Ollama-compatible endpoint for a local or self-hosted model. The model settings appear once a connection is chosen.`;

export const VISION_NEEDS_OLLAMA_NOTE =
  "Image analysis (Ask AI on images) needs the Ollama-compatible endpoint connection.";

interface AiHost {
  agent: HostAgentKind;
  label: string;
}

export interface AiConnectionSectionProps {
  settings: Record<string, unknown>;
  onAction: (type: string, payload?: Record<string, unknown>) => void;
  renderSetting: (def: SettingDef) => ReactNode;
}

export function AiConnectionSection({
  settings,
  onAction,
  renderSetting,
}: AiConnectionSectionProps) {
  const connection = asAiConnection(settings.aiConnection) ?? "disabled";
  const host = settings._aiHost as AiHost | undefined;
  const agent = host?.agent;
  const items = AI_CONNECTION_ITEMS;

  useEffect(() => {
    if (connection === "ideAgent" && agent) {
      onAction(MessageType.SETTINGS_FETCH_MODELS, {
        providerId: "ideAgent",
        modelsKey: "_ideAgentModels",
      });
    }
    if (connection === "ollama") {
      onAction(MessageType.SETTINGS_CHECK_OLLAMA);
      onAction(MessageType.SETTINGS_FETCH_MODELS, {
        providerId: "ollama",
        modelsKey: "_ollamaModels",
      });
    }
  }, [connection, agent, onAction]);

  return (
    <>
      <SettingsSection id="ai-connection">
        <SectionHeading title="Connection" />
        <SettingsGroup>
          {renderSetting(items.aiConnection)}
          {connection === "ideAgent" && renderSetting(items.ideAgentModel)}
          {connection === "ollama" && (
            <>
              {renderSetting(items.ollamaEndpoint)}
              {renderSetting(items.ollamaModel)}
            </>
          )}
        </SettingsGroup>
        {connection === "disabled" && (
          <p
            className="ui-setting-note"
            data-testid="ai-connection-disabled-note"
          >
            {AI_DISABLED_NOTE}
          </p>
        )}
        {connection === "ideAgent" && host && (
          <div data-testid="ai-connection-host">
            <InlineStatus
              state="info"
              message={
                agent === "clipboard"
                  ? "No agent chat found in this editor."
                  : "Using VS Code chat models."
              }
            />
          </div>
        )}
      </SettingsSection>
      {connection === "ollama" ? (
        <SettingsSection id="ai-image-analysis">
          <SectionHeading title="Image analysis" />
          <SettingsGroup>
            {renderSetting(items.llmVisionProvider)}
            {settings.llmVisionProvider === "Ollama" &&
              renderSetting(items.ollamaImageModel)}
          </SettingsGroup>
        </SettingsSection>
      ) : (
        connection === "ideAgent" && (
          <p className="ui-setting-note">{VISION_NEEDS_OLLAMA_NOTE}</p>
        )
      )}
    </>
  );
}
