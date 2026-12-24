/**
 * Playwright harness for the embedded live IronCalc grid.
 *
 * Mounts the *actual* production module (`mountIronCalcEmbed`) used by
 * spreadsheet blocks inside the markdown editor — not a re-implementation —
 * so a real browser click + keystrokes exercise the same autosave/dirty
 * detection path a user hits when editing an embedded spreadsheet in-place.
 *
 * Exposed API:
 *   window.embedHarness.mount(icBase64: string, canEdit?: boolean): void
 *   window.embedHarness.getStatuses(): string[]   // onStatusChange history
 *   window.embedHarness.getSaves(): string[]      // onSave icBase64 history
 *   window.embedHarness.flush(): void
 *   window.embedHarness.destroy(): void
 */

import {
  mountIronCalcEmbed,
  type IronCalcEmbedHandle,
} from "../../../webview/extensions/contentRenderers/ironCalcEmbed";

const container = document.getElementById("embed-root")!;

let handle: IronCalcEmbedHandle | null = null;
const statuses: string[] = [];
const saves: string[] = [];

interface EmbedHarnessAPI {
  mount(icBase64: string, canEdit?: boolean): void;
  getStatuses(): string[];
  getSaves(): string[];
  flush(): void;
  destroy(): void;
}

(window as unknown as { embedHarness: EmbedHarnessAPI }).embedHarness = {
  mount(icBase64: string, canEdit = true): void {
    handle?.destroy();
    statuses.length = 0;
    saves.length = 0;
    container.innerHTML = "";
    handle = mountIronCalcEmbed(container, {
      icBase64,
      canEdit,
      onSave: (b64) => saves.push(b64),
      onStatusChange: (status) => statuses.push(status),
    });
  },

  getStatuses(): string[] {
    return statuses.slice();
  },

  getSaves(): string[] {
    return saves.slice();
  },

  flush(): void {
    handle?.flush();
  },

  destroy(): void {
    handle?.destroy();
    handle = null;
  },
};

document.dispatchEvent(new CustomEvent("embed-harness-ready"));
