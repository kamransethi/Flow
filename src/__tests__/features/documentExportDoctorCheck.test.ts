import { checkWordExportDeps } from "../../features/documentExport";
import * as chromeDetection from "../../features/chromeDetection";
import * as toolProbe from "../../services/toolProbe";

describe("checkWordExportDeps", () => {
  afterEach(() => jest.restoreAllMocks());

  it("passes when Chrome/Chromium is detected", async () => {
    jest.spyOn(chromeDetection, "findChromeExecutable").mockResolvedValue({
      path: "/usr/bin/google-chrome",
      detected: true,
    });
    jest.spyOn(toolProbe, "probeTool").mockReturnValue({
      found: true,
      version: "126.0",
      output: "Google Chrome 126.0.6478.62",
    });

    const result = await checkWordExportDeps();

    expect(result.status).toBe("pass");
    expect(result.tools?.[0].version).toBe("126.0");
  });

  it("warns when the detected Chrome binary fails to run", async () => {
    jest.spyOn(chromeDetection, "findChromeExecutable").mockResolvedValue({
      path: "/usr/bin/google-chrome",
      detected: true,
    });
    jest
      .spyOn(toolProbe, "probeTool")
      .mockReturnValue({ found: false, output: "exited with code 1" });

    const result = await checkWordExportDeps();

    expect(result.status).toBe("warn");
    expect(result.detail).toContain("failed to run");
  });

  it("warns with a fix hint when Chrome/Chromium is not found", async () => {
    jest
      .spyOn(chromeDetection, "findChromeExecutable")
      .mockResolvedValue({ path: null, detected: false });

    const result = await checkWordExportDeps();

    expect(result.status).toBe("warn");
    expect(result.fixHint).toBeDefined();
  });
});
