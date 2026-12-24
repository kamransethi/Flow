import type { PageDef, SettingDef } from "../settingsPageTypes";
import {
  AI_CONNECTIONS,
  AI_CONNECTION_LABELS,
} from "../../../shared/aiConnection";
import { PRODUCT } from "../../../shared/productIdentity";

/**
 * The AI connection rows (spec 129). `AiConnectionSection` renders them,
 * because which rows show depends on the connection and on the host; they
 * are listed here so search and anchors find them.
 */
export const AI_CONNECTION_ITEMS = {
  aiConnection: {
    key: "aiConnection",
    label: "AI connection",
    description: `Where ${PRODUCT.shortName}'s AI actions send their requests. Disabled hides every AI action in the editor.`,
    type: "select",
    options: AI_CONNECTIONS.map((value) => ({
      value,
      label: AI_CONNECTION_LABELS[value],
    })),
  },
  ideAgentModel: {
    key: "ideAgentModel",
    label: "Model",
    description:
      "Chat model for Refine, Explain and table naming. The @flow chat participant uses the model picked in the Chat view.",
    type: "model-select",
    providerId: "ideAgent",
    modelsKey: "_ideAgentModels",
    emptyOptionLabel: "Host default",
    placeholder: "Host default",
  },
  ollamaEndpoint: {
    key: "ollamaEndpoint",
    label: "Endpoint",
    description: "URL of an Ollama-compatible server.",
    type: "text",
    format: "url",
    placeholder: "http://localhost:11434",
  },
  ollamaModel: {
    key: "ollamaModel",
    label: "Model",
    description: "Text model for Refine, Explain and table naming.",
    type: "model-select",
    providerId: "ollama",
    modelsKey: "_ollamaModels",
    placeholder: "e.g., llama3.2:3b, mistral",
  },
  llmVisionProvider: {
    key: "llmVisionProvider",
    label: "Image analysis",
    description:
      "Ask AI on images, through the same endpoint. Off hides Ask AI on images.",
    type: "select",
    options: [
      { value: "Disabled", label: "Off" },
      { value: "Ollama", label: "On" },
    ],
  },
  ollamaImageModel: {
    key: "ollamaImageModel",
    label: "Vision model",
    description: "Model for image analysis.",
    type: "model-select",
    providerId: "ollama",
    modelsKey: "_ollamaModels",
    placeholder: "e.g., llama3.2-vision:latest, llava",
  },
} satisfies Record<string, SettingDef>;

export const aiPage: PageDef = {
  id: "ai",
  label: "AI (Beta)",
  icon: "sparkle",
  title: "AI and models (Beta)",
  description: `Choose how ${PRODUCT.shortName} reaches a language model for writing help and image analysis.`,
  keywords: [
    "llm",
    "copilot",
    "agent",
    "ollama",
    "model",
    "prompt",
    "connection",
  ],
  groups: [
    {
      title: "AI agents and Markdown syntax",
      items: [
        {
          key: "agentMarkdown.validation.enabled",
          label: "Markdown syntax problems",
          description:
            "Show extended-Markdown mistakes (flow-markdown) in the Problems panel for every .md file.",
          type: "toggle",
        },
        {
          key: "agentMarkdown.skillFolders",
          label: "Skill folders",
          description:
            "Workspace-relative folders where the Markdown skill (flow-markdown/SKILL.md) is written. Leave empty to hide the status bar button.",
          type: "text",
          format: "list",
          placeholder: ".opencode/skills, .github/skills",
        },
      ],
    },
  ],
  extraEntries: Object.values(AI_CONNECTION_ITEMS).map((def) => ({
    key: def.key,
    label:
      def.key === "ideAgentModel"
        ? "Local IDE agent model"
        : def.key === "ollamaModel"
          ? "Ollama model"
          : def.label,
    description: def.description,
    section:
      def.key === "llmVisionProvider" || def.key === "ollamaImageModel"
        ? "Image analysis"
        : "Connection",
    keywords:
      def.key === "aiConnection"
        ? ["provider", "copilot", "ollama", "disabled"]
        : undefined,
  })),
};
