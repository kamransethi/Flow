/**
 * Block properties card: a small floating card at the top-right of the callout
 * that holds the cursor (UX review 10.4, spec 125 WP-E).
 *
 * - Callout: Type (Note, Tip, Important, Warning, Caution), Turn into paragraph
 *   (`alert.remove`: unwraps, the content stays). Neither deletes text, so
 *   neither is a danger action (spec 127 L3); both undo in one step.
 * - A code block has no card: its language select, Wrap, Copy and Turn into
 *   paragraph live in the toolbar of the block itself
 *   (`codeBlockShikiWithUi.ts`), so a code block never shows two panels.
 *
 * It shows when the cursor or a node selection is in a callout, hides while
 * typing (back when the cursor moves), while the selection bar is up and when
 * the editor loses focus. Escape closes it until the cursor leaves the block.
 * The `block.properties` editor command (Alt+Enter, block handle, context
 * menu) and the callout's "More" chip open it and move focus into it; for a
 * code block the command moves focus to the toolbar's language select.
 * Rules and edits: blockPropertiesModel.ts.
 */

import { Extension } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import {
  Plugin,
  PluginKey,
  Selection,
  type EditorState,
  type Transaction,
} from "@tiptap/pm/state";
import type { TipTapPlugin } from "../core/tipTapPlugin";
import { unwrapCalloutAt } from "../core/blockUnwrap";
import {
  commandIcon,
  commandLabel,
  registerEditorCommand,
} from "../core/editorCommands";
import { createButton } from "../core/uiDomButtons";
import { createField, createSelect } from "../core/uiDomFields";
import { showFloating } from "../core/uiDomOverlays";
import {
  CALLOUT_TYPE_OPTIONS,
  INITIAL_CARD_STATE,
  OPEN_BLOCK_PROPERTIES_EVENT,
  findBlockPropertiesTarget,
  findCardTarget,
  isCardVisible,
  nextCardState,
  selectionBarCovers,
  setCalloutType,
  type BlockPropertiesCardState,
  type BlockPropertiesMeta,
  type BlockPropertiesTarget,
  type CalloutType,
  type OpenBlockPropertiesDetail,
} from "./blockPropertiesModel";
import { focusCodeBlockLanguage } from "./codeBlockShikiWithUi";

export const blockPropertiesCardKey = new PluginKey<BlockPropertiesCardState>(
  "blockPropertiesCard",
);

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function withMeta(view: EditorView, meta: BlockPropertiesMeta): Transaction {
  return view.state.tr.setMeta(blockPropertiesCardKey, meta);
}

/** Built controls for one block; `sync` refreshes them from the node. */
interface CardContent {
  key: string;
  sync(target: BlockPropertiesTarget): void;
  focusFirst(): void;
  destroy(): void;
}

class BlockPropertiesCardView {
  readonly el: HTMLElement;
  private content: CardContent | null = null;
  private anchor: HTMLElement | null = null;
  private disposeFloat: (() => void) | null = null;
  private target: BlockPropertiesTarget | null = null;
  /** Counts as focused for the update that opens the card from a button. */
  private opening = false;
  private refreshQueued = false;
  /** Editor or card had focus when focus last settled. */
  private focusSettled = false;
  /** A press on a card field is moving focus into it. */
  private pressingField = false;

  constructor(private readonly view: EditorView) {
    this.el = el("div", "ui-popover ui-block-card");
    this.el.setAttribute("role", "dialog");
    this.el.dataset.testid = "block-properties-card";
    this.el.addEventListener("keydown", this.onCardKeydown);
    this.el.addEventListener("mousedown", this.onCardMousedown);
    view.dom.addEventListener(OPEN_BLOCK_PROPERTIES_EVENT, this.onOpenEvent);
    document.addEventListener("focusin", this.queueRefresh);
    document.addEventListener("focusout", this.queueRefresh);
    document.addEventListener("mousedown", this.onDocumentMousedown, true);
    this.update(view);
  }

  private hasFocusWithin(): boolean {
    const active = document.activeElement;
    return (
      this.view.hasFocus() || (active !== null && this.el.contains(active))
    );
  }

  get isShown(): boolean {
    return this.disposeFloat !== null;
  }

  update(view: EditorView): void {
    const state = blockPropertiesCardKey.getState(view.state);
    const target = findCardTarget(view.state.selection);
    // Focus is read once it settles (queueRefresh): during a blur the next
    // element is not active yet, so moving into the card must not hide it.
    const focused =
      this.opening ||
      this.pressingField ||
      view.hasFocus() ||
      this.focusSettled;
    const visible =
      !!state &&
      !!target &&
      isCardVisible(state, view.state.selection, {
        editable: view.editable,
        focused,
      });
    if (!visible || !target) {
      this.hide();
      return;
    }
    this.show(target);
  }

  /** Open for the block at `pos` and move focus into the card. */
  open(pos: number): void {
    const { view } = this;
    let tr = withMeta(view, { action: "open" });
    const { selection } = view.state;
    const current = findCardTarget(selection);
    if (current?.pos === pos && selectionBarCovers(selection)) {
      // Asked for explicitly: collapse the range so the selection bar steps aside.
      tr = tr.setSelection(Selection.near(selection.$from));
    } else if (current?.pos !== pos) {
      const node = view.state.doc.nodeAt(pos);
      if (!node) return;
      tr = tr.setSelection(Selection.near(view.state.doc.resolve(pos + 1)));
    }
    this.opening = true;
    try {
      view.dispatch(tr);
    } finally {
      this.opening = false;
    }
    if (this.isShown) {
      // Focus is moving into the card; the blur on the way must not hide it.
      this.focusSettled = true;
      this.content?.focusFirst();
    }
  }

  /** Close until the cursor leaves the block; focus goes back to the text. */
  close(): void {
    const hadFocus = this.el.contains(document.activeElement);
    this.view.dispatch(withMeta(this.view, { action: "close" }));
    if (hadFocus) this.view.focus();
  }

  destroy(): void {
    this.hide();
    this.content?.destroy();
    this.content = null;
    this.el.remove();
    this.el.removeEventListener("keydown", this.onCardKeydown);
    this.el.removeEventListener("mousedown", this.onCardMousedown);
    this.view.dom.removeEventListener(
      OPEN_BLOCK_PROPERTIES_EVENT,
      this.onOpenEvent,
    );
    document.removeEventListener("focusin", this.queueRefresh);
    document.removeEventListener("focusout", this.queueRefresh);
    document.removeEventListener("mousedown", this.onDocumentMousedown, true);
  }

  private show(target: BlockPropertiesTarget): void {
    this.target = target;
    const key = `callout:${target.pos}`;
    if (this.content?.key !== key) {
      this.content?.destroy();
      this.content = this.buildCallout(key);
      this.el.setAttribute("aria-label", "Callout properties");
    }
    this.content.sync(target);

    const anchor = this.view.nodeDOM(target.pos);
    if (!(anchor instanceof HTMLElement)) {
      this.hide();
      return;
    }
    if (anchor !== this.anchor || !this.disposeFloat) {
      this.disposeFloat?.();
      this.anchor = anchor;
      this.disposeFloat = showFloating(this.el, anchor, {
        placement: "top-end",
        offset: 4,
      });
    }
  }

  private hide(): void {
    const hadFocus = this.el.contains(document.activeElement);
    this.disposeFloat?.();
    this.disposeFloat = null;
    this.anchor = null;
    this.target = null;
    if (hadFocus && this.view.editable) this.view.focus();
  }

  private readonly queueRefresh = (): void => {
    if (this.refreshQueued) return;
    this.refreshQueued = true;
    // Wait for focus to settle: focusout fires before the next element is active.
    queueMicrotask(() => {
      this.refreshQueued = false;
      if (this.view.isDestroyed) return;
      this.focusSettled = this.hasFocusWithin();
      if (this.el.contains(document.activeElement)) this.pressingField = false;
      this.update(this.view);
    });
  };

  private readonly onOpenEvent = (event: Event): void => {
    const detail = (event as CustomEvent<OpenBlockPropertiesDetail>).detail;
    if (typeof detail?.pos === "number") this.open(detail.pos);
  };

  /**
   * A press on a button or the card's padding would move focus to the body;
   * the editor then blurs, the card hides, and the click never lands. Fields
   * keep their default so they can take focus, but the editor's blur arrives
   * before the field's focus, so the card counts as focused until it lands
   * (or the next press outside the card).
   */
  private readonly onCardMousedown = (event: MouseEvent): void => {
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest("input, select, textarea")
    ) {
      this.pressingField = true;
      return;
    }
    event.preventDefault();
  };

  private readonly onDocumentMousedown = (event: MouseEvent): void => {
    if (!this.pressingField) return;
    if (!(event.target instanceof Node) || !this.el.contains(event.target)) {
      this.pressingField = false;
    }
  };

  private readonly onCardKeydown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  };

  /** Apply an edit from a card control; the card stays up. */
  private edit(change: (tr: Transaction, pos: number) => boolean): void {
    const target = this.target;
    if (!target) return;
    const tr = withMeta(this.view, { action: "keep" });
    if (change(tr, target.pos)) this.view.dispatch(tr);
  }

  /** Unwrap the block (shared with the `*.remove` commands); the card closes. */
  private unwrap(change: (tr: Transaction, pos: number) => boolean): void {
    const target = this.target;
    if (!target) return;
    const tr = this.view.state.tr;
    if (change(tr, target.pos)) {
      this.view.dispatch(tr);
      this.view.focus();
    }
  }

  private frame(title: string): {
    body: HTMLElement;
    actions: HTMLElement;
  } {
    const heading = el("div", "ui-block-card-title", title);
    const body = el("div", "ui-block-card-body");
    const actions = el("div", "ui-block-card-actions");
    this.el.replaceChildren(heading, body, actions);
    return { body, actions };
  }

  private buildCallout(key: string): CardContent {
    const { body, actions } = this.frame("Callout");

    const type = createSelect({
      size: "sm",
      ariaLabel: "Type",
      options: CALLOUT_TYPE_OPTIONS.map((o) => ({
        value: o.value,
        label: o.label,
      })),
    });
    type.dataset.role = "type";
    type.addEventListener("change", () =>
      this.edit((tr, pos) =>
        setCalloutType(tr, pos, type.value as CalloutType),
      ),
    );
    body.appendChild(createField({ label: "Type", control: type }));

    const remove = createButton({
      label: commandLabel("alert.remove"),
      variant: "ghost",
      size: "sm",
      iconStart: commandIcon("alert.remove"),
      onClick: () => this.unwrap(unwrapCalloutAt),
    });
    remove.dataset.role = "remove";
    actions.append(remove);

    return {
      key,
      sync: (target) => {
        type.value = String(target.node.attrs.alertType ?? "NOTE");
      },
      focusFirst: () => type.focus(),
      destroy: () => {},
    };
  }
}

const cardViews = new WeakMap<EditorView, BlockPropertiesCardView>();

function isAltEnter(event: KeyboardEvent): boolean {
  return (
    event.key === "Enter" &&
    event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey
  );
}

/**
 * `block.properties`: opens the card for the callout holding the selection and
 * moves focus into it; for a code block, moves focus to the language select
 * in the block's own toolbar. False when there is no such block.
 */
export function openBlockProperties(view: EditorView): boolean {
  const card = cardViews.get(view);
  const target = findBlockPropertiesTarget(view.state.selection);
  if (!card || !target) return false;
  if (target.kind === "codeBlock") {
    const dom = view.nodeDOM(target.pos);
    return dom instanceof HTMLElement && focusCodeBlockLanguage(dom);
  }
  card.open(target.pos);
  return true;
}

registerEditorCommand({
  id: "block.properties",
  isEnabled: (editor) =>
    findBlockPropertiesTarget(editor.state.selection) !== null,
  run: (editor) => {
    openBlockProperties(editor.view);
  },
});

export const BlockPropertiesCard = Extension.create({
  name: "blockPropertiesCard",

  addProseMirrorPlugins() {
    return [
      new Plugin<BlockPropertiesCardState>({
        key: blockPropertiesCardKey,
        state: {
          init: () => INITIAL_CARD_STATE,
          apply: (tr, prev, _old, next: EditorState) =>
            nextCardState(prev, {
              docChanged: tr.docChanged,
              selectionSet: tr.selectionSet,
              meta: tr.getMeta(blockPropertiesCardKey) as
                BlockPropertiesMeta | undefined,
              targetPos: findCardTarget(next.selection)?.pos ?? null,
            }),
        },
        view: (view) => {
          const card = new BlockPropertiesCardView(view);
          cardViews.set(view, card);
          return {
            update: (v) => card.update(v),
            destroy: () => {
              cardViews.delete(view);
              card.destroy();
            },
          };
        },
        props: {
          handleKeyDown: (view, event) => {
            const card = cardViews.get(view);
            if (!card) return false;
            if (isAltEnter(event)) return openBlockProperties(view);
            if (event.key === "Escape" && card.isShown) {
              card.close();
              return true;
            }
            return false;
          },
        },
      }),
    ];
  },
});

export const plugin: TipTapPlugin = {
  name: "blockPropertiesCard",
  build() {
    return BlockPropertiesCard;
  },
};
