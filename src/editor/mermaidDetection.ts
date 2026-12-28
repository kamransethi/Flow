/**
 * True when Markdown content already has a Mermaid diagram to render: a
 * ```mermaid / ~~~mermaid fence or a linked `.mmd` image/link. Host uses this
 * to include the Mermaid script only for notes that need it (spec 235 P0);
 * the webview loader covers later insertions and requests.
 */

const MERMAID_FENCE = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*mermaid(?:[ \t]|$)/im;
const LINKED_MMD = /!?\[[^\]\n]*\]\(\s*<?[^)\n]*\.mmd(?:[?#][^)\n]*)?>?\s*\)/i;
const WIKILINK_MMD = /!?\[\[[^\]\n|]*\.mmd(?:\|[^\]\n]*)?\]\]/i;

export function noteNeedsMermaid(markdown: string): boolean {
  if (!markdown) return false;
  return (
    MERMAID_FENCE.test(markdown) ||
    LINKED_MMD.test(markdown) ||
    WIKILINK_MMD.test(markdown)
  );
}
