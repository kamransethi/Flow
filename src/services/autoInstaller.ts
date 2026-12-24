/**
 * Author: Flux Software
 *
 * Auto-installer service for public GitHub VSIX releases.
 * Subscribes to UpdateChecker state changes. When a newer release is
 * detected, silently downloads the .vsix via `gh release download`,
 * installs it via the VS Code extension API, writes release notes to
 * the "Flow" output channel, and prompts the user to reload.
 */

import * as vscode from "vscode";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { execFileSync } from "child_process";
import { resolveGhPath } from "./updateChecker";
import type { UpdateChecker } from "./updateChecker";
import type { InstallerState } from "./updateTypes";
import { toErrorMessage } from "../shared/errorUtils";
import { logInfo, logError, getOutputChannel, logWarn } from "../core/logger";
import { PRODUCT } from "../shared/productIdentity";

const LOG_SCOPE = "[Flow][AutoInstall]";

const GH_HOST = "github.com";
const OWNER = "kamransethi";
const REPO = "Flow";
const DOWNLOAD_TIMEOUT_MS = 120_000;

export class AutoInstaller {
  private _state: InstallerState = { state: "idle" };
  private readonly _onStateChange = new vscode.EventEmitter<InstallerState>();
  readonly onStateChange = this._onStateChange.event;

  constructor(
    private readonly context: vscode.ExtensionContext,
    checker: UpdateChecker,
  ) {
    context.subscriptions.push(
      checker.onStateChange((updateState) => {
        if (updateState.state === "available") {
          void this._install(
            updateState.version,
            updateState.releaseUrl,
            updateState.releaseNotes,
          );
        }
      }),
    );
  }

  get state(): InstallerState {
    return this._state;
  }

  dispose(): void {
    this._onStateChange.dispose();
  }

  private async _install(
    version: string,
    releaseUrl?: string,
    releaseNotes?: string,
  ): Promise<void> {
    const currentVersion = this.context.extension.packageJSON.version as string;
    const cleanVersion = version.replace(/^v/, "");
    if (cleanVersion === currentVersion) return;
    if (this._state.state === "installing" || this._state.state === "installed")
      return;

    this._setState({ state: "installing" });

    const tag = version.startsWith("v") ? version : `v${version}`;
    let tmpDir: string | undefined;

    try {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-update-"));
      execFileSync(
        resolveGhPath(),
        [
          "release",
          "download",
          tag,
          "--repo",
          `${GH_HOST}/${OWNER}/${REPO}`,
          "--pattern",
          "*.vsix",
          "--dir",
          tmpDir,
          "--clobber",
        ],
        { timeout: DOWNLOAD_TIMEOUT_MS, stdio: ["pipe", "pipe", "pipe"] },
      );

      const vsixFiles = (fs.readdirSync(tmpDir) as string[]).filter((f) =>
        f.endsWith(".vsix"),
      );
      if (vsixFiles.length === 0) {
        throw new Error("No .vsix file found in downloaded release assets");
      }
      const vsixPath = path.join(tmpDir, vsixFiles[0]);

      await vscode.commands.executeCommand(
        "workbench.extensions.installExtension",
        vscode.Uri.file(vsixPath),
      );

      this._writeReleaseNotes(version, releaseNotes);
      this._setState({ state: "installed", version, releaseUrl });

      const answer = await vscode.window.showInformationMessage(
        `${PRODUCT.shortName} ${version} installed — reload to activate.`,
        "Reload Now",
        "Later",
      );
      if (answer === "Reload Now") {
        await vscode.commands.executeCommand("workbench.action.reloadWindow");
      }
    } catch (err) {
      logWarn("[Flow][AutoInstall]", `Failed: ${err}`);
      this._setState({ state: "error", message: String(err) });
      this._notifyInstallFailure(version, err);
    } finally {
      if (tmpDir) {
        try {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {
          /* ignore cleanup errors */
        }
      }
    }
  }

  /**
   * A failed auto-install was previously silent (console.warn only) — the
   * user had no way to know the update didn't apply. Success already shows
   * a toast, so failure needs one too (Rule 2/3 parity).
   */
  private _notifyInstallFailure(version: string, err: unknown): void {
    logError(
      LOG_SCOPE,
      `${PRODUCT.shortName} ${version} — auto-install failed: ${toErrorMessage(err)}`,
      { toast: false },
    );
    const showDetails = "Show Details";
    void vscode.window
      .showErrorMessage(
        `${PRODUCT.shortName} ${version} could not be installed automatically.`,
        showDetails,
      )
      .then((choice) => {
        if (choice === showDetails) {
          getOutputChannel().show(true);
        }
      });
  }

  private _writeReleaseNotes(version: string, notes?: string): void {
    const date = new Date().toISOString().slice(0, 10);
    const separator = "─".repeat(45);
    logInfo(LOG_SCOPE, separator);
    logInfo(
      LOG_SCOPE,
      `${PRODUCT.shortName} ${version} — Release Notes (${date})`,
    );
    logInfo(LOG_SCOPE, separator);
    if (notes?.trim()) {
      logInfo(LOG_SCOPE, notes.trim());
    }
    logInfo(
      LOG_SCOPE,
      `\nRelease page: https://${GH_HOST}/${OWNER}/${REPO}/releases/tag/${version}`,
    );
    getOutputChannel().show(true);
  }

  private _setState(next: InstallerState): void {
    this._state = next;
    this._onStateChange.fire(next);
  }
}
