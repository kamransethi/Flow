/**
 * linkGuardianMarks — marks, in the text, every link the Link Guardian report
 * lists as broken (spec 155). The mark is a ProseMirror decoration, so it is
 * never part of the document model and never saved.
 *
 * The host's LINK_HEALTH_DOCUMENT_REPORT is the single source of truth: this
 * extension marks exactly the report's entries and nothing it merely guesses.
 * Until the first report arrives nothing is marked.
 */

import { Extension } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { MessageType } from "../../shared/messageTypes";
import type {
  BrokenLinkEntry,
  LinkHealthDocumentReportPayload,
} from "../../shared/payloads/linkHealthPayloads";
import { onHostMessage } from "../core/hostMessageRouter";
import type { TipTapPlugin } from "../core/tipTapPlugin";
import {
  findReportedLinkPosition,
  linkMark,
  linkRunEnd,
} from "../utils/findReportedLink";
import { REASON_LABELS } from "../utils/linkHealthLabels";

export const BROKEN_LINK_CLASS = "link-guardian-broken";

const linkGuardianKey = new PluginKey<DecorationSet>("linkGuardianMarks");

function attrsFor(entry: BrokenLinkEntry): Record<string, string> {
  const attrs: Record<string, string> = { class: BROKEN_LINK_CLASS };
  if (entry.reason) {
    attrs["data-link-guardian-reason"] = entry.reason;
    attrs.title = REASON_LABELS[entry.reason];
  }
  return attrs;
}

function decorationFor(
  doc: PmNode,
  pos: number,
  entry: BrokenLinkEntry,
): Decoration | null {
  const node = doc.resolve(pos).nodeAfter;
  if (!node) return null;
  const attrs = attrsFor(entry);
  if (!node.isText) return Decoration.node(pos, pos + node.nodeSize, attrs);
  const mark = linkMark(node);
  if (!mark) return null;
  return Decoration.inline(pos, linkRunEnd(doc, pos, mark.attrs.href), attrs);
}

function buildDecorations(
  doc: PmNode,
  report: LinkHealthDocumentReportPayload,
): DecorationSet {
  const decorations: Decoration[] = [];
  // An ignored note is not marked at all (spec 155 FR-004).
  if (report.ignored) return DecorationSet.empty;
  for (const entry of report.entries) {
    const pos = findReportedLinkPosition(
      doc,
      report,
      entry.lineNumber,
      entry.rawTarget,
    );
    if (pos === null) continue;
    const decoration = decorationFor(doc, pos, entry);
    if (decoration) decorations.push(decoration);
  }
  return DecorationSet.create(doc, decorations);
}

export const LinkGuardianMarks = Extension.create({
  name: "linkGuardianMarks",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: linkGuardianKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old) {
            const report = tr.getMeta(linkGuardianKey) as
              LinkHealthDocumentReportPayload | undefined;
            if (report) return buildDecorations(tr.doc, report);
            return tr.docChanged ? old.map(tr.mapping, tr.doc) : old;
          },
        },
        props: {
          decorations: (state) => linkGuardianKey.getState(state),
        },
      }),
    ];
  },
});

// The host sends the slice for this document; hand it to the plugin.
onHostMessage(MessageType.LINK_HEALTH_DOCUMENT_REPORT, (message, ctx) => {
  const editor = ctx.getEditor();
  if (!editor) return;
  const report: LinkHealthDocumentReportPayload = {
    entries: message.entries,
    ambiguous: message.ambiguous,
    ...(message.ignored ? { ignored: message.ignored } : {}),
  };
  // The stylesheet neutralises node-level broken styling off this flag.
  editor.view.dom.toggleAttribute(
    "data-link-guardian-ignored",
    !!report.ignored,
  );
  editor.view.dispatch(
    editor.state.tr
      .setMeta(linkGuardianKey, report)
      .setMeta("addToHistory", false),
  );
});

export const plugin: TipTapPlugin = {
  name: "linkGuardianMarks",
  build() {
    return LinkGuardianMarks;
  },
};
