/**
 * Tests for chromeDetection.ts — resolveChromeExecutable and validateChromePath.
 */

import * as fs from "fs";
import { spawn } from "child_process";

jest.mock("fs");
jest.mock("child_process", () => ({ spawn: jest.fn() }));

const mockExistsSync = fs.existsSync as jest.Mock;
const mockSpawn = spawn as jest.Mock;

import {
  resolveChromeExecutable,
  validateChromePath,
} from "../../features/chromeDetection";

// ── resolveChromeExecutable ───────────────────────────────────────────────────

describe("resolveChromeExecutable", () => {
  const originalPlatform = process.platform;

  beforeEach(() => jest.clearAllMocks());

  afterEach(() => {
    Object.defineProperty(process, "platform", {
      value: originalPlatform,
      configurable: true,
    });
  });

  it("returns the raw path unchanged on non-macOS", () => {
    Object.defineProperty(process, "platform", {
      value: "linux",
      configurable: true,
    });
    expect(resolveChromeExecutable("/usr/bin/chromium")).toBe(
      "/usr/bin/chromium",
    );
  });

  it("returns the raw path unchanged on macOS when it does not end with .app", () => {
    Object.defineProperty(process, "platform", {
      value: "darwin",
      configurable: true,
    });
    const p = "/Applications/Google Chrome";
    expect(resolveChromeExecutable(p)).toBe(p);
  });

  it("resolves Google Chrome executable inside .app bundle on macOS", () => {
    Object.defineProperty(process, "platform", {
      value: "darwin",
      configurable: true,
    });
    mockExistsSync.mockImplementation((p: string) =>
      p.endsWith("Google Chrome"),
    );
    const result = resolveChromeExecutable("/Applications/Google Chrome.app");
    expect(result).toContain("Google Chrome");
    expect(result.endsWith(".app")).toBe(false);
  });

  it("falls back to Chromium executable inside .app when Google Chrome not found", () => {
    Object.defineProperty(process, "platform", {
      value: "darwin",
      configurable: true,
    });
    mockExistsSync.mockImplementation((p: string) => p.endsWith("Chromium"));
    const result = resolveChromeExecutable("/Applications/Chromium.app");
    expect(result).toContain("Chromium");
  });

  it("returns raw .app path when neither Google Chrome nor Chromium is found", () => {
    Object.defineProperty(process, "platform", {
      value: "darwin",
      configurable: true,
    });
    mockExistsSync.mockReturnValue(false);
    const raw = "/Applications/Other.app";
    expect(resolveChromeExecutable(raw)).toBe(raw);
  });
});

// ── validateChromePath ────────────────────────────────────────────────────────

function makeChildProcess(opts: {
  exitCode?: number | null;
  errorMsg?: string;
}): Record<string, unknown> {
  const registeredHandlers: Array<{
    event: string;
    cb: (arg: unknown) => void;
  }> = [];
  const proc = {
    once: (event: string, cb: (arg: unknown) => void) => {
      registeredHandlers.push({ event, cb });
      // Fire all handlers once both "error" and "exit" have been registered
      if (registeredHandlers.length === 2) {
        Promise.resolve().then(() => {
          if (opts.errorMsg) {
            const h = registeredHandlers.find((r) => r.event === "error");
            h?.cb(new Error(opts.errorMsg));
          } else if (opts.exitCode !== undefined) {
            const h = registeredHandlers.find((r) => r.event === "exit");
            h?.cb(opts.exitCode);
          }
        });
      }
    },
  };
  return proc;
}

describe("validateChromePath", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns valid=false when executable does not exist on disk", async () => {
    mockExistsSync.mockReturnValue(false);
    const result = await validateChromePath("/no/chrome");
    expect(result.valid).toBe(false);
    expect(result.error).toContain("not found");
  });

  it("returns valid=true when chrome --version exits with code 0", async () => {
    mockExistsSync.mockReturnValue(true);
    mockSpawn.mockReturnValue(makeChildProcess({ exitCode: 0 }));
    const result = await validateChromePath("/usr/bin/chrome");
    expect(result.valid).toBe(true);
  });

  it("returns valid=false when chrome exits with non-zero code", async () => {
    mockExistsSync.mockReturnValue(true);
    mockSpawn.mockReturnValue(makeChildProcess({ exitCode: 1 }));
    const result = await validateChromePath("/usr/bin/chrome");
    expect(result.valid).toBe(false);
  });

  it("returns valid=false when spawn emits an error event", async () => {
    mockExistsSync.mockReturnValue(true);
    mockSpawn.mockReturnValue(makeChildProcess({ errorMsg: "ENOENT" }));
    const result = await validateChromePath("/bad/chrome");
    expect(result.valid).toBe(false);
  });
});
