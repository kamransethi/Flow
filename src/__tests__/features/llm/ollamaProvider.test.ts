import { getExtensionConfig } from "../../../config/extensionConfig";
import { checkOllamaReachable } from "../../../features/llm/ollamaProvider";

jest.mock("../../../config/extensionConfig", () => ({
  getExtensionConfig: jest.fn(),
}));

const mockGetExtensionConfig = getExtensionConfig as jest.Mock;

describe("checkOllamaReachable", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("passes with a skip detail when Ollama isn't the selected provider", async () => {
    mockGetExtensionConfig.mockReturnValue({
      aiConnection: "ideAgent",
      ollamaEndpoint: "http://localhost:11434",
    });

    const result = await checkOllamaReachable();

    expect(result.status).toBe("skip");
    expect(result.detail).toContain("not checked");
  });

  it("passes when Ollama responds successfully", async () => {
    mockGetExtensionConfig.mockReturnValue({
      aiConnection: "ollama",
      ollamaEndpoint: "http://localhost:11434",
    });
    global.fetch = jest.fn().mockResolvedValue({ ok: true });

    const result = await checkOllamaReachable();

    expect(result.status).toBe("pass");
    expect(global.fetch).toHaveBeenCalledWith(
      "http://localhost:11434/api/tags",
      expect.anything(),
    );
  });

  it("warns with a fix hint when Ollama is unreachable", async () => {
    mockGetExtensionConfig.mockReturnValue({
      aiConnection: "ollama",
      ollamaEndpoint: "http://localhost:11434",
    });
    global.fetch = jest.fn().mockRejectedValue(new Error("fetch failed"));

    const result = await checkOllamaReachable();

    expect(result.status).toBe("warn");
    expect(result.fixHint).toContain("ollama.com");
  });

  it("passes the request with a timeout signal", async () => {
    mockGetExtensionConfig.mockReturnValue({
      aiConnection: "ollama",
      ollamaEndpoint: "http://localhost:11434",
    });
    const fetchMock = jest.fn().mockResolvedValue({ ok: true });
    global.fetch = fetchMock;

    await checkOllamaReachable();

    const [, options] = fetchMock.mock.calls[0];
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });
});
