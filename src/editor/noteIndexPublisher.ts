/**
 * Per-panel publisher for the NOTE_INDEX message (every workspace note with
 * its headings, hundreds of KB). Avoids re-sending it on every index change
 * or visibility flip: READY sends immediately, index changes while visible
 * are coalesced into one trailing send, and a hidden panel is only re-sent
 * to when the index changed since its last send.
 */
export interface NoteIndexPublisherOptions {
  /** Posts the current note index to the webview. */
  send: () => void;
  isVisible: () => boolean;
  /** Trailing debounce for index changes while visible. Default 300 ms. */
  debounceMs?: number;
}

const DEFAULT_DEBOUNCE_MS = 300;

export class NoteIndexPublisher {
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;

  constructor(private readonly options: NoteIndexPublisherOptions) {}

  /** Webview (re)created and ready: always send, mark clean. */
  onReady(): void {
    this.flush();
  }

  /** The workspace note index changed. */
  onIndexChanged(): void {
    if (this.disposed) {
      return;
    }
    this.dirty = true;
    if (!this.options.isVisible()) {
      return;
    }
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.dirty && this.options.isVisible()) {
        this.flush();
      }
    }, this.options.debounceMs ?? DEFAULT_DEBOUNCE_MS);
  }

  /** Hidden to visible transition: catch up only if the index changed. */
  onBecameVisible(): void {
    if (this.dirty && !this.timer) {
      this.flush();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimer();
  }

  private flush(): void {
    if (this.disposed) {
      return;
    }
    this.clearTimer();
    this.dirty = false;
    this.options.send();
  }

  private clearTimer(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }
}
