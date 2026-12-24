/**
 * Spec 124 FR-015: no Copilot or Ollama probe runs while both providers are
 * Disabled.
 */

import {
  getProviderAvailability,
  getProviderAvailabilityCached,
  invalidateProviderCache,
} from "../../../features/llm/providerAvailability";
import { getProviderDescriptor } from "../../../features/llm/providerRegistry";
import { setAiProviders } from "../../helpers/aiProviderConfig";

jest.mock("../../../features/llm/providerRegistry", () => ({
  getProviderDescriptor: jest.fn(),
}));

const probe = jest.fn();
const descriptorMock = jest.mocked(getProviderDescriptor);

beforeEach(() => {
  invalidateProviderCache();
  probe.mockReset().mockResolvedValue(true);
  descriptorMock.mockReset().mockReturnValue({ isAvailable: probe } as never);
});
afterEach(() => jest.restoreAllMocks());

describe("provider availability probing", () => {
  it("probes nothing while both providers are Disabled", async () => {
    setAiProviders("disabled", "Disabled");
    const result = await getProviderAvailability();
    const cached = await getProviderAvailabilityCached();
    expect(probe).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      copilotAvailable: false,
      ollamaAvailable: false,
    });
    expect(cached).toMatchObject({
      copilotAvailable: false,
      ollamaAvailable: false,
    });
  });

  it("does not cache the disabled result, so enabling probes at once", async () => {
    setAiProviders("disabled", "Disabled");
    await getProviderAvailabilityCached();
    jest.restoreAllMocks();
    setAiProviders("ideAgent");
    const result = await getProviderAvailabilityCached();
    expect(probe).toHaveBeenCalled();
    expect(result.copilotAvailable).toBe(true);
  });

  it.each([
    ["ideAgent", "Disabled"],
    ["ollama", "Ollama"],
  ] as const)("probes when connection=%s, vision=%s", async (text, vision) => {
    setAiProviders(text, vision);
    await getProviderAvailability();
    expect(probe).toHaveBeenCalledTimes(2);
  });
});
