/**
 * Spec 158 / ADR 0014: the preview copy of an HTML page for the outline
 * panel's `srcdoc` iframe. Never written to disk.
 *
 * The copy differs from the file only by insertions:
 *  - the panel's CSP nonce on inline and local `<script>` tags. Remote
 *    scripts get none and stay blocked (no remote origins, ADR 0014);
 *  - `data-flow-outline-seg` on each text parent and
 *    `data-flow-outline-group` on each slide or section element;
 *  - the bridge script (`htmlOutlinePreviewBridge`, plus the slide-typing
 *    `htmlOutlineEditBridge`, spec 163), right after the doctype.
 * Local images, stylesheets and scripts are then inlined as `data:` URIs by
 * `htmlOutlineResources.ts`. There is deliberately no `<base>`: relative
 * `#N` URLs (decks call `history.replaceState(…, "#3")`) must resolve
 * against the srcdoc document itself.
 */
import { htmlOutlinePreviewBridge } from "../shared/htmlOutlinePreview";
import {
  htmlOutlineEditBridge,
  htmlOutlineEditGuard,
  htmlOutlineRunParts,
} from "../shared/htmlOutlinePreviewEdit";
import type { ParsedHtmlOutline } from "./htmlOutlineModel";

export interface PreviewOptions {
  nonce: string;
}

function attr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

export function buildPreviewDocument(
  source: string,
  parsed: ParsedHtmlOutline,
  { nonce }: PreviewOptions,
): string {
  const inserts: Array<{ at: number; text: string; order: number }> = [];
  const add = (at: number, text: string) => {
    if (at >= 0) inserts.push({ at, text, order: inserts.length });
  };

  const byParent = new Map<number, number[]>();
  for (const seg of parsed.segments) {
    if (seg.parentNameEnd < 0) continue;
    const ids = byParent.get(seg.parentNameEnd) ?? [];
    ids.push(seg.id);
    byParent.set(seg.parentNameEnd, ids);
  }
  for (const [at, ids] of byParent)
    add(at, ` data-flow-outline-seg="${ids.join(" ")}"`);
  for (const g of parsed.groupElements)
    add(g.nameEnd, ` data-flow-outline-group="${g.anchor}"`);
  for (const s of parsed.scripts)
    if (s.local) add(s.nameEnd, ` nonce="${attr(nonce)}"`);

  const bridge = `<script nonce="${attr(nonce)}">(${htmlOutlinePreviewBridge.toString()})();(${htmlOutlineEditBridge.toString()})(${htmlOutlineEditGuard.toString()},${htmlOutlineRunParts.toString()});</script>`;
  add(parsed.preludeAt, bridge);

  inserts.sort((a, b) => b.at - a.at || b.order - a.order);
  let out = source;
  for (const ins of inserts)
    out = out.slice(0, ins.at) + ins.text + out.slice(ins.at);
  return out;
}
