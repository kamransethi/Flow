/**
 * Chrome/Chromium/Edge executable discovery shared by the extension's export
 * flow and `flow doctor` (vscode-free). Configuration reads stay in
 * `features/chromeDetection.ts`.
 */

import * as fs from "fs";
import * as path from "path";

export interface ChromeDetectionResult {
  path: string | null;
  detected: boolean;
}

export interface FindChromeOptions {
  configuredPath?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
}

/** Normalize platform-specific Chrome paths (e.g. macOS .app bundles). */
export function resolveChromeExecutable(
  rawPath: string,
  platform: NodeJS.Platform = process.platform,
): string {
  if (platform === "darwin" && rawPath.endsWith(".app")) {
    const candidate = path.posix.join(
      rawPath,
      "Contents",
      "MacOS",
      "Google Chrome",
    );
    if (fs.existsSync(candidate)) return candidate;
    const chromiumCandidate = path.posix.join(
      rawPath,
      "Contents",
      "MacOS",
      "Chromium",
    );
    if (fs.existsSync(chromiumCandidate)) return chromiumCandidate;
  }
  return rawPath;
}

export function findChromeExecutableCore(
  options: FindChromeOptions = {},
): ChromeDetectionResult {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const customChromePathRaw = options.configuredPath?.trim() || undefined;
  const customChromePath = customChromePathRaw
    ? resolveChromeExecutable(customChromePathRaw, platform)
    : undefined;
  if (customChromePath && fs.existsSync(customChromePath)) {
    return { path: customChromePath, detected: false };
  }

  const envCandidates = [env.CHROME_PATH, env.CHROMIUM_PATH].filter(
    Boolean,
  ) as string[];
  for (const candidate of envCandidates) {
    if (fs.existsSync(candidate)) {
      return { path: candidate, detected: true };
    }
  }

  const candidates: string[] = [];
  if (platform === "darwin") {
    candidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    );
  } else if (platform === "win32") {
    candidates.push(
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
      "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
      "C:\\Program Files\\Chromium\\Application\\chrome.exe",
      `${env.LOCALAPPDATA ?? ""}\\Google\\Chrome\\Application\\chrome.exe`,
    );
  } else if (platform === "linux") {
    candidates.push(
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/snap/bin/chromium",
      "/usr/bin/microsoft-edge",
      "/usr/bin/microsoft-edge-stable",
    );
  }

  const pathExecutables =
    platform === "win32"
      ? ["chrome.exe", "msedge.exe", "chromium.exe"]
      : [
          "google-chrome",
          "google-chrome-stable",
          "chromium-browser",
          "chromium",
          "microsoft-edge",
          "microsoft-edge-stable",
        ];
  const delimiter = platform === "win32" ? ";" : ":";
  const pathDirs = (env.PATH || "").split(delimiter).filter(Boolean);
  for (const dir of pathDirs) {
    for (const binary of pathExecutables) {
      candidates.push(path.join(dir, binary));
    }
  }

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return { path: candidate, detected: true };
    }
  }
  return { path: null, detected: false };
}
