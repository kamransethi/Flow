/**
 * Tests for providerErrorMessages.ts — error message generation and display.
 */

import {
  generateProviderErrorMessage,
  showProviderError,
  handleProviderError,
  type ProviderErrorContext,
} from "../../../features/llm/providerErrorMessages";
import { window, workspace } from "vscode";
import { setAiProviders } from "../../helpers/aiProviderConfig";
import { AI_DISABLED_MESSAGE } from "../../../shared/aiAvailability";

// These suites exercise an enabled provider; Disabled is covered at the end.
beforeEach(() => setAiProviders("ideAgent"));
afterEach(() => jest.restoreAllMocks());

const baseAvailability = {
  copilotAvailable: false,
  ollamaAvailable: false,
  environment: "vscode" as const,
};

describe("generateProviderErrorMessage", () => {
  describe("when Copilot is unavailable and Ollama IS available", () => {
    it("returns a message mentioning Ollama is detected", () => {
      const ctx: ProviderErrorContext = {
        availability: { ...baseAvailability, ollamaAvailable: true },
        attemptedProvider: "copilot",
        feature: "Chat",
      };
      const msg = generateProviderErrorMessage(ctx);
      expect(msg).toContain("Ollama detected");
      expect(msg).toContain("Chat");
    });
  });

  describe("when Copilot is unavailable and Ollama is NOT available", () => {
    it("returns setup instructions for vscode environment", () => {
      const ctx: ProviderErrorContext = {
        availability: { ...baseAvailability, environment: "vscode" },
        attemptedProvider: "copilot",
        feature: "AI Refine",
      };
      const msg = generateProviderErrorMessage(ctx);
      expect(msg).toContain("AI Refine");
      expect(msg).toContain("GitHub Copilot");
    });

    it("returns cursor-specific setup guide for cursor environment", () => {
      const ctx: ProviderErrorContext = {
        availability: { ...baseAvailability, environment: "cursor" },
        attemptedProvider: "copilot",
        feature: "AI Explain",
      };
      const msg = generateProviderErrorMessage(ctx);
      expect(msg).toContain("Cursor");
    });

    it("returns the generic setup guide for an unknown environment", () => {
      const ctx: ProviderErrorContext = {
        availability: { ...baseAvailability, environment: "unknown" },
        attemptedProvider: "copilot",
        feature: "AI Explain",
      };
      const msg = generateProviderErrorMessage(ctx);
      expect(msg).toContain("requires an LLM provider");
      expect(msg).not.toContain("Cursor");
    });
  });

  describe("when Ollama is unavailable", () => {
    it("returns an Ollama-specific unavailability message", () => {
      const ctx: ProviderErrorContext = {
        availability: baseAvailability,
        attemptedProvider: "ollama",
        feature: "Chat",
      };
      const msg = generateProviderErrorMessage(ctx);
      expect(msg).toContain("Ollama is not reachable");
    });
  });

  describe("fallback", () => {
    it("returns a generic message when both providers are available but something else failed", () => {
      const ctx: ProviderErrorContext = {
        availability: {
          copilotAvailable: true,
          ollamaAvailable: true,
          environment: "vscode",
        },
        attemptedProvider: "copilot",
        feature: "AI Feature",
      };
      const msg = generateProviderErrorMessage(ctx);
      expect(msg).toContain("no LLM provider available");
    });
  });
});

describe("showProviderError", () => {
  it("calls vscode showErrorMessage with the generated message", async () => {
    const ctx: ProviderErrorContext = {
      availability: baseAvailability,
      attemptedProvider: "ollama",
      feature: "Chat",
    };

    await showProviderError(ctx);

    expect(window.showErrorMessage).toHaveBeenCalled();
    const [msg] = (window.showErrorMessage as jest.Mock).mock.calls[0];
    expect(msg).toContain("Ollama is not reachable");
  });
});

describe("handleProviderError", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns false and shows error when Ollama is not available for copilot attempt", async () => {
    const ctx: ProviderErrorContext = {
      availability: baseAvailability,
      attemptedProvider: "copilot",
      feature: "Chat",
    };

    const result = await handleProviderError(ctx);
    expect(result).toBe(false);
  });

  it("prompts to switch when Copilot unavailable but Ollama available and user declines", async () => {
    (window.showWarningMessage as jest.Mock).mockResolvedValueOnce(
      "No, show setup instructions",
    );

    const ctx: ProviderErrorContext = {
      availability: { ...baseAvailability, ollamaAvailable: true },
      attemptedProvider: "copilot",
      feature: "Chat",
    };

    const result = await handleProviderError(ctx);
    expect(result).toBe(false);
    expect(window.showWarningMessage).toHaveBeenCalled();
  });

  it("switches provider and returns true when user accepts Ollama switch", async () => {
    (window.showWarningMessage as jest.Mock).mockResolvedValueOnce(
      "Yes, switch to Ollama",
    );
    (workspace.getConfiguration as jest.Mock).mockReturnValueOnce({
      get: jest.fn((_key: string, def: unknown) => def),
      update: jest.fn().mockResolvedValue(undefined),
    });

    const ctx: ProviderErrorContext = {
      availability: { ...baseAvailability, ollamaAvailable: true },
      attemptedProvider: "copilot",
      feature: "Chat",
    };

    const result = await handleProviderError(ctx);
    expect(result).toBe(true);
  });
});

describe("with Provider = Disabled (ADR 0016)", () => {
  beforeEach(() => setAiProviders("disabled"));

  const ollamaDetected: ProviderErrorContext = {
    availability: { ...baseAvailability, ollamaAvailable: true },
    attemptedProvider: "copilot",
    feature: "Chat",
  };

  it("generates the plain disabled message, never a switch-to-Ollama link", () => {
    const msg = generateProviderErrorMessage(ollamaDetected);
    expect(msg).toBe(AI_DISABLED_MESSAGE);
    expect(msg).not.toContain("switchToOllamaProvider");
  });

  it("never prompts to switch and shows no notification", async () => {
    const result = await handleProviderError(ollamaDetected);
    expect(result).toBe(false);
    expect(window.showWarningMessage).not.toHaveBeenCalled();
    expect(window.showErrorMessage).not.toHaveBeenCalled();
  });
});
