/**
 * Author: Flux Software
 *
 * Type definitions for the auto-update service.
 */

export type UpdateState =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "up-to-date" }
  | {
      state: "available";
      version: string;
      releaseUrl: string;
      releaseNotes?: string;
    }
  | { state: "error"; message: string };

export type InstallerState =
  | { state: "idle" }
  | { state: "installing" }
  | { state: "installed"; version: string; releaseUrl?: string }
  | { state: "error"; message: string };
