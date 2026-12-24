/**
 * "Convert to OpenFlowKit…" for Mermaid blocks (spec 168, FR-023, R11).
 *
 * The host converts the Mermaid text (flowchart-family only); unsupported
 * types show a notice and change nothing. A confirm dialog lists the losses,
 * then the block is replaced by an ofk block in a single transaction (one
 * undo step).
 */
import type { Editor } from "@tiptap/core";
import { onExtensionEvent } from "../core/extensionEventBus";
import { DialogSystem } from "../core/dialogSystem";
import { requestMermaidConversion } from "../extensions/ofkConvertClient";
import type { OfkConversion } from "../../shared/ofkTypes";

function showNotice(title: string, message: string): void {
  DialogSystem.openForm({ title, mode: "info", size: "sm", body: message });
}

function lossesBody(conversion: OfkConversion): HTMLElement {
  const root = document.createElement("div");
  const intro = document.createElement("p");
  intro.textContent =
    "The Mermaid diagram will be replaced by an OpenFlowKit diagram. " +
    (conversion.losses.length > 0
      ? "These parts do not carry over:"
      : "Nothing is lost in this conversion.");
  root.appendChild(intro);
  if (conversion.losses.length > 0) {
    const list = document.createElement("ul");
    list.className = "ofk-convert-losses";
    for (const loss of conversion.losses) {
      const li = document.createElement("li");
      li.textContent = `Line ${loss.line}: ${loss.message}`;
      list.appendChild(li);
    }
    root.appendChild(list);
  }
  return root;
}

export async function convertMermaidToOfk(
  editor: Editor,
  getPos: () => number | undefined,
  source: string,
): Promise<boolean> {
  const conversion = await requestMermaidConversion(source);
  if (!conversion.ok || !conversion.dsl) {
    showNotice(
      "Cannot convert to OpenFlowKit",
      conversion.message ?? "This Mermaid diagram type is not supported.",
    );
    return false;
  }
  const handle = DialogSystem.openForm({
    title: "Convert diagram to OpenFlowKit",
    size: "sm",
    body: lossesBody(conversion),
    primary: "Convert to OpenFlowKit",
  });
  if ((await handle.result) === null) return false;

  const pos = getPos();
  if (typeof pos !== "number") return false;
  const { state, dispatch } = editor.view;
  const nodeAt = state.doc.nodeAt(pos);
  if (!nodeAt || nodeAt.type.name !== "mermaid") return false;
  const dsl = conversion.dsl.replace(/\n+$/, "");
  const ofk = state.schema.nodes.ofk.create(
    {},
    dsl ? state.schema.text(dsl) : undefined,
  );
  dispatch(state.tr.replaceWith(pos, pos + nodeAt.nodeSize, ofk));
  return true;
}

onExtensionEvent("mermaid:convert-to-ofk", (d) => {
  void convertMermaidToOfk(d.editor, d.getPos, d.source);
});
