/**
 * Sequential per-key diagram ids (`drawing-0`, `bpmn-1`, `mermaid-0`).
 *
 * The webview capture (collectDocumentPayload), the host pre-render
 * (documentExport) and the serializer walker each number diagram nodes in
 * document order and must produce identical ids, because the id is the
 * lookup key into the captured asset map and diagram asset name.
 * One helper keeps the three schemes from drifting apart.
 */
export function nextDiagramId(
  counts: Map<string, number>,
  key: string,
): string {
  const count = counts.get(key) ?? 0;
  counts.set(key, count + 1);
  return `${key}-${count}`;
}
