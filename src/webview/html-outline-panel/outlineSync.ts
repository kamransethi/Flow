/**
 * Spec 158: keeps the outline panel's fields and the file in step.
 *
 * - Typing records a pending value; `flush` sends every pending value that
 *   differs from the file as one `HTML_OUTLINE_EDIT`, with the file's text as
 *   `before`. Only one edit is in flight: more typing waits for the host's
 *   next `HTML_OUTLINE_LOAD`, so `before` is always the text the host has.
 * - An empty value is never sent: a text emptied in the file would no longer
 *   be a field (nor clickable on the slide). `release` drops it, so the field
 *   shows the file's text again.
 * - A typed value the file already matches (a trailing space is trimmed on
 *   write) is kept for display while its field is being typed in, so the
 *   host's echo cannot take the space back; `release` lets it go on blur.
 * - `load` adopts the host's outline: a pending value the file now matches is
 *   done; a refused edit (`notice`) drops every pending value.
 */
import type {
  HtmlOutline,
  HtmlOutlineEdit,
  HtmlOutlineField,
} from "../../shared/htmlOutline";

/** How the host will show `text` once written (see htmlOutlineModel.ts). */
export function normalizeFieldText(text: string, multiline: boolean): string {
  return multiline
    ? text.replace(/\r\n?/g, "\n")
    : text.replace(/[ \t\n\r\f]+/g, " ").trim();
}

export interface OutlineEditBatch {
  version: number;
  edits: HtmlOutlineEdit[];
}

/** An edit that got no answer within this time no longer blocks the next. */
const INFLIGHT_TIMEOUT_MS = 4000;

export class OutlineSync {
  private fields = new Map<number, HtmlOutlineField>();
  private pending = new Map<number, string>();
  private released = new Set<number>();
  private version = -1;
  private inflightSince = 0;

  constructor(
    private readonly send: (batch: OutlineEditBatch) => void,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Adopts a host outline; returns fields whose file text changed (for the preview). */
  load(
    outline: HtmlOutline,
    version: number,
    notice?: string,
  ): Array<{ id: number; text: string }> {
    const previous = this.fields;
    this.fields = new Map();
    for (const g of outline.groups) {
      for (const b of g.blocks)
        for (const f of b.fields) this.fields.set(f.id, f);
    }
    this.version = version;
    this.inflightSince = 0;
    if (notice) this.pending.clear();
    for (const [id, value] of this.pending) {
      const f = this.fields.get(id);
      if (
        !f ||
        (normalizeFieldText(value, f.multiline) === f.text &&
          this.released.has(id))
      )
        this.pending.delete(id);
    }
    const changed: Array<{ id: number; text: string }> = [];
    for (const [id, f] of this.fields) {
      if (previous.get(id)?.text !== f.text && !this.pending.has(id)) {
        changed.push({ id, text: f.text });
      }
    }
    return changed;
  }

  /** The text a field shows: the pending value, else the file's. */
  value(id: number): string {
    return this.pending.get(id) ?? this.fields.get(id)?.text ?? "";
  }

  /** The version of the document the panel last loaded. */
  get loadedVersion(): number {
    return this.version;
  }

  /** True while a typed value differs from what the file will show. */
  hasPending(): boolean {
    for (const [id, value] of this.pending) {
      const f = this.fields.get(id);
      if (
        f &&
        value.trim() !== "" &&
        normalizeFieldText(value, f.multiline) !== f.text
      )
        return true;
    }
    return false;
  }

  input(id: number, value: string): void {
    if (!this.fields.has(id)) return;
    this.pending.set(id, value);
    this.released.delete(id);
  }

  /**
   * The field lost focus: show the file's text once it matches. Returns true
   * when an emptied value was dropped (the field shows the file's text again).
   */
  release(id: number): boolean {
    this.released.add(id);
    const f = this.fields.get(id);
    const value = this.pending.get(id);
    if (!f || value === undefined) return false;
    if (value.trim() === "") {
      this.pending.delete(id);
      return true;
    }
    if (normalizeFieldText(value, f.multiline) === f.text)
      this.pending.delete(id);
    return false;
  }

  /** Sends pending changes unless an edit is still waiting for its answer. */
  flush(): boolean {
    if (
      this.inflightSince &&
      this.now() - this.inflightSince < INFLIGHT_TIMEOUT_MS
    ) {
      return false;
    }
    const edits: HtmlOutlineEdit[] = [];
    for (const [id, value] of this.pending) {
      const f = this.fields.get(id);
      if (!f) continue;
      if (value.trim() === "") continue;
      if (normalizeFieldText(value, f.multiline) === f.text) continue;
      edits.push({ id, before: f.text, after: value });
    }
    if (edits.length === 0) return false;
    this.inflightSince = this.now();
    this.send({ version: this.version, edits });
    return true;
  }
}
