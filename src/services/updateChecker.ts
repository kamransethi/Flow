/**
 * Author: Flux Software
 *
 * Auto-update checker for public GitHub releases.
 * Uses the gh CLI (with explicit path resolution to survive VS Code's stripped
 * PATH on macOS/Windows) to query GitHub for the latest release.
 * When a newer version is found the user is shown a notification with a link
 * to the release page — no download or install is attempted by the extension.
 */

import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import { execFileSync } from "child_process";
import type { UpdateState } from "./updateTypes";
import { URLS } from "../shared/urls";
import { getExtensionConfig } from "../config/extensionConfig";
import { registerDoctorCheck, type DoctorCheckResult } from "./doctorChecks";
import { probeTool } from "./toolProbe";
import { PRODUCT } from "../shared/productIdentity";
import { logWarn } from "../core/logger";

const STATE_KEY_DISMISSED = "flow.update.dismissedVersions";
const STATE_KEY_LAST_CHECK = "flow.update.lastCheckTime";
/** First background check, shortly after activation. */
const STARTUP_DELAY_MS = 60_000;
/**
 * How often the background timer wakes up. Each tick only runs a real check
 * once the daily/weekly gate has expired, so a window left open for days
 * still picks up a release, and a failed check is retried on the next tick.
 */
const POLL_INTERVAL_MS = 60 * 60_000;
const API_TIMEOUT_MS = 10_000;
const GH_HOST = "github.com";
const OWNER = "kamransethi";
const REPO = "Flow";

// ---------------------------------------------------------------------------
// Version helpers
//
// Versions are calendar-based (`YYYY.M.D`, e.g. "2026.9.1" — see
// scripts/lib/dateVersion.mjs), but this comparator just treats any version
// as three dot-separated integers and compares them in order, so it works
// unchanged for calendar versions (year, then month, then day) and for the
// older Semantic Versioning releases (up to 3.5.0) it may still encounter.
// ---------------------------------------------------------------------------

function parseVersion(v: string): [number, number, number] {
  const m = v.replace(/^v/, "").match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return [0, 0, 0];
  return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)];
}

function isNewer(current: string, candidate: string): boolean {
  const [ma, mi, pa] = parseVersion(current);
  const [mb, mj, pb] = parseVersion(candidate);
  if (mb !== ma) return mb > ma;
  if (mj !== mi) return mj > mi;
  return pb > pa;
}

// ---------------------------------------------------------------------------
// gh CLI path resolution
//
// VS Code's extension host on macOS and Windows launches without the user's
// shell profile, so /opt/homebrew/bin and similar locations are not on PATH.
// We probe known install locations before falling back to a bare "gh" call.
// ---------------------------------------------------------------------------

export function resolveGhPath(): string {
  const candidates =
    process.platform === "win32"
      ? [
          path.join(
            process.env["ProgramFiles"] ?? "C:\\Program Files",
            "GitHub CLI",
            "gh.exe",
          ),
          path.join(
            process.env["LOCALAPPDATA"] ?? "",
            "Programs",
            "GitHub CLI",
            "gh.exe",
          ),
          path.join(
            process.env["ProgramData"] ?? "C:\\ProgramData",
            "chocolatey",
            "bin",
            "gh.exe",
          ),
        ]
      : [
          "/opt/homebrew/bin/gh", // Apple Silicon Mac
          "/usr/local/bin/gh", // Intel Mac / Linux Homebrew
          "/usr/bin/gh", // Linux package manager
        ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      /* skip inaccessible paths */
    }
  }
  return "gh"; // last resort: rely on whatever PATH the host has
}

export async function checkGhCli(): Promise<DoctorCheckResult> {
  const ghPath = resolveGhPath();
  const probe = probeTool(ghPath);
  if (!probe.found) {
    return {
      status: "warn",
      detail: `gh could not be run: ${probe.output}`,
      fixHint:
        "Install the GitHub CLI (gh) from https://cli.github.com/ to use GitHub-backed features.",
      tools: [{ name: "gh", status: "warn", note: probe.output }],
    };
  }
  return {
    status: "pass",
    detail: `gh ${probe.version ?? "?"}`,
    tools: [
      {
        name: "gh",
        status: "pass",
        version: probe.version,
        path: probe.resolvedPath ?? ghPath,
      },
    ],
  };
}

registerDoctorCheck({
  id: "gh-cli",
  label: "GitHub CLI (gh)",
  description: `Used for GitHub features such as releases and the skills library`,
  priority: 2,
  run: checkGhCli,
});

// ---------------------------------------------------------------------------
// UpdateChecker
// ---------------------------------------------------------------------------

export class UpdateChecker {
  private _state: UpdateState = { state: "idle" };
  private readonly _onStateChange = new vscode.EventEmitter<UpdateState>();
  readonly onStateChange = this._onStateChange.event;
  private _timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly context: vscode.ExtensionContext) {}

  get state(): UpdateState {
    return this._state;
  }

  /**
   * Call from extension activate(). Runs a background check after
   * STARTUP_DELAY_MS, then wakes every POLL_INTERVAL_MS; the daily/weekly
   * gate inside `check(true)` decides whether a tick does any work. The
   * setting is read on every tick, so toggling it takes effect without a
   * reload.
   */
  start(): void {
    this._schedule(STARTUP_DELAY_MS);
  }

  private _schedule(delayMs: number): void {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      void this._tick();
    }, delayMs);
  }

  private async _tick(): Promise<void> {
    try {
      if (getExtensionConfig().autoUpdateEnabled) await this.check(true);
    } catch (err) {
      // check() reports its own failures; this guards the timer chain so
      // an unexpected throw can never stop future checks.
      logWarn("[Flow Update]", `Background tick failed: ${String(err)}`);
    } finally {
      this._schedule(POLL_INTERVAL_MS);
    }
  }

  dispose(): void {
    clearTimeout(this._timer);
    this._onStateChange.dispose();
  }

  /** Check for a newer release. Pass silent=false for manual invocations. */
  async check(silent = true): Promise<boolean> {
    if (!getExtensionConfig().autoUpdateEnabled) {
      this._setState({ state: "idle" });
      return false;
    }
    if (this._state.state === "checking") return false;

    // Rate-gate background checks so repeated extension reloads don't hammer gh.
    if (silent) {
      const freq = getExtensionConfig().autoUpdateCheckFrequency;
      const intervalMs = freq === "weekly" ? 604_800_000 : 86_400_000;
      const lastCheck = this.context.globalState.get<number>(
        STATE_KEY_LAST_CHECK,
        0,
      );
      if (Date.now() - lastCheck < intervalMs) return false;
    }

    this._setState({ state: "checking" });

    try {
      const ghPath = resolveGhPath();
      const raw = execFileSync(
        ghPath,
        [
          "release",
          "view",
          "--repo",
          `${GH_HOST}/${OWNER}/${REPO}`,
          "--json",
          "tagName,isDraft,isPrerelease,body,assets",
        ],
        {
          encoding: "utf8",
          timeout: API_TIMEOUT_MS,
          stdio: ["pipe", "pipe", "pipe"],
        },
      ).trim();

      const data = JSON.parse(raw) as {
        tagName: string;
        isDraft: boolean;
        isPrerelease: boolean;
        body: string | null;
        assets: Array<{ name: string }>;
      };

      // The gate only advances on a completed check: a failure (VPN down,
      // gh not signed in yet) is retried on the next tick, not in 24 hours.
      await this.context.globalState.update(STATE_KEY_LAST_CHECK, Date.now());

      if (data.isDraft || data.isPrerelease) {
        this._setState({ state: "idle" });
        return false;
      }

      const currentVersion = this.context.extension.packageJSON
        .version as string;
      const latestVersion = data.tagName.replace(/^v/, "");

      if (!isNewer(currentVersion, latestVersion)) {
        this._setState({ state: "up-to-date" });
        if (!silent) {
          vscode.window.setStatusBarMessage(
            `$(check) ${PRODUCT.name} is up to date (v${currentVersion}).`,
            3000,
          );
        }
        return false;
      }

      // Skip silently if the user already dismissed this exact version.
      const dismissed = this.context.globalState.get<string[]>(
        STATE_KEY_DISMISSED,
        [],
      );
      if (silent && dismissed.includes(latestVersion)) {
        this._setState({ state: "idle" });
        return false;
      }

      const releaseUrl = `${URLS.releases}/tag/${data.tagName}`;
      this._setState({
        state: "available",
        version: `v${latestVersion}`,
        releaseUrl,
        releaseNotes: data.body ?? undefined,
      });
      return true;
    } catch (err) {
      logWarn("[Flow Update]", `Check failed: ${err}`);
      this._setState({ state: "error", message: String(err) });
      if (!silent) {
        const retryLabel = "Retry";
        void vscode.window
          .showWarningMessage(
            `${PRODUCT.shortName}: Could not check for updates. Ensure \`gh\` CLI is installed and authenticated to github.com.`,
            retryLabel,
          )
          .then((choice) => {
            if (choice === retryLabel) {
              void this.check(false);
            }
          });
      }
      return false;
    }
  }

  /** Remember this version so the background check doesn't re-notify. */
  async dismiss(): Promise<void> {
    if (this._state.state !== "available") return;
    const version = this._state.version.replace(/^v/, "");
    const dismissed = this.context.globalState.get<string[]>(
      STATE_KEY_DISMISSED,
      [],
    );
    if (!dismissed.includes(version)) {
      await this.context.globalState.update(STATE_KEY_DISMISSED, [
        ...dismissed,
        version,
      ]);
    }
    this._setState({ state: "idle" });
  }

  /** Open the GitHub release page in the user's browser. */
  openReleasePage(): void {
    if (this._state.state === "available") {
      void vscode.env.openExternal(vscode.Uri.parse(this._state.releaseUrl));
    }
  }

  private _setState(next: UpdateState): void {
    this._state = next;
    this._onStateChange.fire(next);
  }
}
