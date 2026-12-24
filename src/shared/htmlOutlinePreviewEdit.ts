/**
 * Spec 163: typing on the slide. `htmlOutlineEditBridge` runs inside the
 * preview iframe next to `htmlOutlinePreviewBridge` (same script tag, same
 * channel). Like the preview bridge it is serialised with `fn.toString()`, so
 * it must stay self-contained; its pure helpers are handed in as arguments
 * (`htmlOutlineEditGuard`, `htmlOutlineRunParts`) so Jest can test them.
 *
 * One text at a time is the "active run": its text node is wrapped in a
 * `<span data-flow-outline-hl>` (the box), with the run's leading and trailing
 * spaces left outside. With editing on, the span is the editing host
 * (`contenteditable="plaintext-only"`), so the caret, select-all and every
 * delete stay inside exactly the text the file will change. Only the active
 * run is wrapped; the rest of the page's DOM is untouched. Hover hints use the
 * CSS Custom Highlight API, which paints without changing the DOM.
 *
 * Messages (see `htmlOutlinePreview.ts`): panel → preview `init` / `mode`
 * (`edit`, `hints`, `hintColor`), `reveal`, `patch`; preview → panel `input`,
 * `editing`, `key`.
 */

export type EditGuardVerdict = "allow" | "plain" | "newline" | "block";

/** What to do with an `InputEvent` in the active run's box. */
export function htmlOutlineEditGuard(
  inputType: string,
  multiline: boolean,
): EditGuardVerdict {
  switch (inputType) {
    case "insertText":
    case "insertReplacementText":
    case "insertCompositionText":
    case "insertFromComposition":
    case "deleteCompositionText":
    case "deleteContent":
    case "deleteContentBackward":
    case "deleteContentForward":
    case "deleteWordBackward":
    case "deleteWordForward":
    case "deleteSoftLineBackward":
    case "deleteSoftLineForward":
    case "deleteHardLineBackward":
    case "deleteHardLineForward":
    case "deleteEntireSoftLine":
    case "deleteByCut":
      return "allow";
    case "insertFromPaste":
    case "insertFromPasteAsQuotation":
      return "plain";
    case "insertParagraph":
    case "insertLineBreak":
      return multiline ? "newline" : "block";
    default:
      return "block";
  }
}

/**
 * A run's text as [leading spaces, text, trailing spaces]. The spaces stay
 * outside the box: they separate the run from its neighbours and the file
 * keeps them whatever is typed. Preformatted text is never split.
 */
export function htmlOutlineRunParts(
  data: string,
  multiline: boolean,
): [string, string, string] {
  if (multiline || data.trim() === "") return ["", data, ""];
  const lead = /^\s*/.exec(data)?.[0] ?? "";
  const trail = /\s*$/.exec(data)?.[0] ?? "";
  return [lead, data.slice(lead.length, data.length - trail.length), trail];
}

/* istanbul ignore next -- serialised into the preview; covered by Playwright */
export function htmlOutlineEditBridge(
  guard: (inputType: string, multiline: boolean) => EditGuardVerdict,
  parts: (data: string, multiline: boolean) => [string, string, string],
): void {
  const CHANNEL = "flow-html-outline";
  const SEG = "data-flow-outline-seg";
  const GROUP = "data-flow-outline-group";
  const HL = "data-flow-outline-hl";
  const EDITING = "data-flow-outline-editing";
  const EMPTY = "data-flow-outline-empty";
  const EDIT_ON = "data-flow-outline-edit";
  const HINTS_ON = "data-flow-outline-hints";
  const OVER = "data-flow-outline-over";
  const HOVER = "flow-outline-hover";
  const root = document.documentElement;
  const byId = new Map<number, Text>();
  const byNode = new Map<Text, number>();
  let edit = false;
  let hints = false;
  let style: HTMLStyleElement | null = null;

  interface Active {
    id: number;
    /** The mapped text node; it holds the run's text while wrapped. */
    t: Text;
    span: HTMLSpanElement;
    lead: Text | null;
    trail: Text | null;
    multiline: boolean;
    /** Text when the caret came in (Esc puts it back). */
    snap: string;
    /** Last non-empty text (an emptied box gets it back on leaving). */
    keep: string;
    /** Last text reported to the panel. */
    sent: string;
  }
  let active: Active | null = null;
  let focused = false;
  /** The run the last pointer press landed on. */
  let pressed = -1;

  const send = (message: Record<string, unknown>): void => {
    window.parent.postMessage({ ...message, channel: CHANNEL }, "*");
  };

  const isMultiline = (el: Element | null): boolean =>
    !!el && !!el.closest("pre,textarea,listing");

  const norm = (s: string, multiline: boolean): string =>
    multiline ? s : s.replace(/\s+/g, " ").trim();

  const map = (): void => {
    byId.clear();
    byNode.clear();
    document.querySelectorAll(`[${SEG}]`).forEach((el) => {
      const ids = (el.getAttribute(SEG) ?? "").split(" ").map(Number);
      const texts: Text[] = [];
      el.childNodes.forEach((n) => {
        if (active && n === active.span) texts.push(active.t);
        else if (n.nodeType === 3 && (n as Text).data.trim() !== "")
          texts.push(n as Text);
      });
      ids.forEach((id, i) => {
        const t = texts[i];
        if (t && Number.isFinite(id)) {
          byId.set(id, t);
          byNode.set(t, id);
        }
      });
    });
  };

  /** Re-maps when a page script replaced the marked text. */
  const ensureMap = (): void => {
    if (active) return;
    let stale = byId.size === 0;
    if (!stale) {
      for (const t of byId.values()) {
        if (!t.isConnected) {
          stale = true;
          break;
        }
      }
    }
    if (stale) map();
  };

  const textAtPoint = (x: number, y: number): Text | null => {
    const doc = document as Document & {
      caretRangeFromPoint?: (x: number, y: number) => Range | null;
    };
    const node = doc.caretRangeFromPoint?.(x, y)?.startContainer;
    return node && node.nodeType === 3 ? (node as Text) : null;
  };

  /** The run under the pointer, or -1. */
  const runAt = (x: number, y: number): number => {
    const t = textAtPoint(x, y);
    if (!t) return -1;
    if (active && active.span.contains(t)) return active.id;
    return byNode.get(t) ?? -1;
  };

  const select = (node: Node, from: number, to: number): void => {
    const sel = window.getSelection();
    if (!sel) return;
    const r = document.createRange();
    r.setStart(node, from);
    r.setEnd(node, to);
    sel.removeAllRanges();
    sel.addRange(r);
  };

  /** Puts `text` in the box as its single text node (the mapped one). */
  const setText = (a: Active, text: string, caret?: number): void => {
    a.t.data = text;
    if (a.span.childNodes.length !== 1 || a.span.firstChild !== a.t) {
      a.span.replaceChildren(a.t);
    }
    a.span.toggleAttribute(EMPTY, text.trim() === "");
    if (caret !== undefined) {
      const at = Math.min(caret, text.length);
      select(a.t, at, at);
    }
  };

  /** Posts the box's text when it changed; an empty box is never posted. */
  const report = (): void => {
    const a = active;
    if (!a) return;
    const raw = a.span.textContent ?? "";
    const empty = raw.trim() === "";
    a.span.toggleAttribute(EMPTY, empty);
    if (empty) return;
    a.keep = raw;
    const text = norm(raw, a.multiline);
    if (text === a.sent) return;
    a.sent = text;
    send({ type: "input", id: a.id, text });
  };

  const setEditable = (): void => {
    const a = active;
    if (!a) return;
    if (edit) {
      a.span.setAttribute("contenteditable", "plaintext-only");
      a.span.setAttribute("spellcheck", "true");
    } else {
      if (document.activeElement === a.span) a.span.blur();
      a.span.removeAttribute("contenteditable");
      a.span.removeAttribute("spellcheck");
    }
  };

  /** Puts the active run's text back as one plain text node. */
  const unwrap = (): void => {
    const a = active;
    if (!a) return;
    if (document.activeElement === a.span) a.span.blur();
    active = null;
    focused = false;
    const raw = a.span.textContent ?? "";
    const body = raw.trim() === "" ? a.keep : raw;
    a.t.data = (a.lead?.data ?? "") + body + (a.trail?.data ?? "");
    const parent = a.span.parentNode;
    if (parent) parent.insertBefore(a.t, a.span);
    a.span.remove();
    a.lead?.remove();
    a.trail?.remove();
  };

  /** Wraps run `id` in the box (unwrapping the previous one). */
  const activate = (id: number): Active | null => {
    if (active?.id === id) return active;
    unwrap();
    ensureMap();
    const t = byId.get(id);
    const parent = t?.parentNode;
    if (!t || !parent || !t.isConnected) return null;
    const multiline = isMultiline(t.parentElement);
    const [lead, core, trail] = parts(t.data, multiline);
    const span = document.createElement("span");
    span.setAttribute(HL, "");
    parent.insertBefore(span, t);
    const leadNode = lead ? document.createTextNode(lead) : null;
    const trailNode = trail ? document.createTextNode(trail) : null;
    if (leadNode) parent.insertBefore(leadNode, span);
    if (trailNode) parent.insertBefore(trailNode, span.nextSibling);
    t.data = core;
    span.appendChild(t);
    active = {
      id,
      t,
      span,
      lead: leadNode,
      trail: trailNode,
      multiline,
      snap: core,
      keep: core,
      sent: norm(core, multiline),
    };
    setEditable();
    return active;
  };

  /** Inserts `text` over the selection, inside the box. */
  const insert = (text: string): void => {
    const a = active;
    const sel = window.getSelection();
    if (!a || !sel || sel.rangeCount === 0) return;
    const r = sel.getRangeAt(0);
    if (!a.span.contains(r.startContainer) || !a.span.contains(r.endContainer))
      return;
    const before = document.createRange();
    before.selectNodeContents(a.span);
    before.setEnd(r.startContainer, r.startOffset);
    const start = before.toString().length;
    before.setEnd(r.endContainer, r.endOffset);
    const end = before.toString().length;
    const full = a.span.textContent ?? "";
    setText(
      a,
      full.slice(0, start) + text + full.slice(end),
      start + text.length,
    );
    report();
  };

  // ── hover hints ────────────────────────────────────────────────────────
  const registry = (): Map<string, unknown> | null => {
    const reg = (CSS as unknown as { highlights?: Map<string, unknown> })
      .highlights;
    return reg ?? null;
  };
  const HighlightCtor = (
    window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }
  ).Highlight;
  let hoverId = -1;
  let px = 0;
  let py = 0;
  let frame = 0;

  const paintHover = (): void => {
    const reg = registry();
    if (!reg || !HighlightCtor) return;
    const t = byId.get(hoverId);
    if (!edit || !hints || hoverId < 0 || hoverId === active?.id || !t) {
      reg.delete(HOVER);
      return;
    }
    const [lead, core] = parts(t.data, isMultiline(t.parentElement));
    const r = document.createRange();
    r.setStart(t, lead.length);
    r.setEnd(t, lead.length + core.length);
    reg.set(HOVER, new HighlightCtor(r));
  };

  const setHover = (id: number): void => {
    root.toggleAttribute(OVER, edit && id >= 0);
    if (id === hoverId) return;
    hoverId = id;
    paintHover();
  };

  window.addEventListener(
    "pointermove",
    (e) => {
      if (!edit) return;
      px = e.clientX;
      py = e.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        ensureMap();
        setHover(runAt(px, py));
      });
    },
    true,
  );
  root.addEventListener("mouseleave", () => setHover(-1));

  // ── pointer: put the box on the run under the pointer ──────────────────
  window.addEventListener(
    "pointerdown",
    (e) => {
      pressed = -1;
      if (!edit || e.button !== 0) return;
      ensureMap();
      const id = runAt(e.clientX, e.clientY);
      if (id < 0) return;
      pressed = id;
      activate(id);
      setHover(-1);
    },
    true,
  );

  // The browser normally places the caret itself; make sure it did (some
  // controls, a `<button>` say, keep the caret out of their content).
  window.addEventListener(
    "mouseup",
    (e) => {
      const a = active;
      if (!edit || !a || e.button !== 0 || pressed !== a.id) return;
      pressed = -1;
      const sel = window.getSelection();
      if (
        document.activeElement === a.span &&
        sel?.anchorNode &&
        a.span.contains(sel.anchorNode)
      )
        return;
      a.span.focus();
      const t = textAtPoint(e.clientX, e.clientY);
      const doc = document as Document & {
        caretRangeFromPoint?: (x: number, y: number) => Range | null;
      };
      const at =
        t && a.span.contains(t)
          ? (doc.caretRangeFromPoint?.(e.clientX, e.clientY)?.startOffset ?? 0)
          : a.t.data.length;
      if (t && a.span.contains(t)) select(t, at, at);
      else if (a.span.contains(a.t)) select(a.t, at, at);
    },
    true,
  );

  // Clicks on the box never reach the page: no link, no deck advance, and
  // no button pressed by Space or Enter while typing.
  window.addEventListener(
    "click",
    (e) => {
      const a = active;
      if (!edit || !a || !(e.target instanceof Node)) return;
      if (a.span.contains(e.target) || (focused && e.detail === 0)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );

  window.addEventListener(
    "focusin",
    (e) => {
      const a = active;
      if (!a || e.target !== a.span) return;
      focused = true;
      a.snap = a.span.textContent ?? "";
      a.span.setAttribute(EDITING, "");
      send({ type: "editing", id: a.id });
    },
    true,
  );

  window.addEventListener(
    "focusout",
    (e) => {
      const a = active;
      if (!a || e.target !== a.span) return;
      focused = false;
      a.span.removeAttribute(EDITING);
      // An emptied text is put back: the file never loses a text node.
      if ((a.span.textContent ?? "").trim() === "") setText(a, a.keep);
      send({ type: "editing", id: -1 });
    },
    true,
  );

  window.addEventListener(
    "beforeinput",
    (e) => {
      const a = active;
      if (!a || e.target !== a.span || !(e instanceof InputEvent)) return;
      const verdict = guard(e.inputType, a.multiline);
      if (verdict === "allow") return;
      e.preventDefault();
      if (verdict === "newline") insert("\n");
      else if (verdict === "plain") {
        const raw = e.dataTransfer?.getData("text/plain") ?? "";
        const text = a.multiline
          ? raw.replace(/\r\n?/g, "\n")
          : raw.replace(/\s*[\r\n]+\s*/g, " ");
        if (text) insert(text);
      }
    },
    true,
  );

  window.addEventListener(
    "input",
    (e) => {
      if (active && e.target === active.span) report();
    },
    true,
  );

  for (const type of ["dragstart", "drop"]) {
    window.addEventListener(
      type,
      (e) => {
        const a = active;
        const target = e.target;
        if (
          a &&
          edit &&
          target instanceof Node &&
          (a.span.contains(target) || target.contains(a.span))
        )
          e.preventDefault();
      },
      true,
    );
  }

  /** Tab / Shift+Tab: the next or previous text on the same slide, selected. */
  const stepRun = (dir: 1 | -1): void => {
    const a = active;
    if (!a) return;
    const groupOf = (n: Node): Element | null =>
      n.parentElement?.closest(`[${GROUP}]`) ?? null;
    const group = groupOf(a.span);
    const all = Array.from(byId.entries())
      .filter(
        ([id, t]) =>
          id === a.id ||
          (t.isConnected &&
            groupOf(t) === group &&
            (t.parentElement?.getClientRects().length ?? 0) > 0),
      )
      .sort(([, x], [, y]) =>
        x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING
          ? -1
          : 1,
      );
    const at = all.findIndex(([id]) => id === a.id);
    const next = all[at + dir];
    if (!next) return;
    const b = activate(next[0]);
    if (!b) return;
    b.span.focus();
    select(b.t, 0, b.t.data.length);
  };

  const onKey = (e: KeyboardEvent): void => {
    const a = active;
    if (!a || !focused) return;
    // The deck's own keys (arrows, Space) must not move the slides.
    e.stopImmediatePropagation();
    if (e.type !== "keydown") return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    let action: string | null = null;
    if (mod && k === "s") action = "save";
    else if (mod && k === "z") action = e.shiftKey ? "redo" : "undo";
    else if (e.ctrlKey && !e.metaKey && k === "y") action = "redo";
    if (action) {
      e.preventDefault();
      send({ type: "key", action });
    } else if (e.key === "Escape") {
      e.preventDefault();
      if ((a.span.textContent ?? "") !== a.snap) {
        setText(a, a.snap, a.snap.length);
        report();
      }
    } else if (e.key === "Tab" && !mod && !e.altKey) {
      e.preventDefault();
      stepRun(e.shiftKey ? -1 : 1);
    } else if (
      !a.multiline &&
      !e.altKey &&
      (((e.key === "Home" || e.key === "End") && !e.metaKey) ||
        (e.metaKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")))
    ) {
      // The line's end can sit outside an inline box (a chip, a link), where
      // the browser won't move the caret: go to the box's own start or end.
      e.preventDefault();
      const sel = window.getSelection();
      const end = e.key === "End" || e.key === "ArrowRight";
      const at = end ? a.span.childNodes.length : 0;
      if (!sel) return;
      if (e.shiftKey && sel.anchorNode) sel.extend(a.span, at);
      else sel.collapse(a.span, at);
    }
  };
  for (const type of ["keydown", "keyup", "keypress"]) {
    window.addEventListener(type, onKey as EventListener, true);
  }

  const applyMode = (): void => {
    root.toggleAttribute(EDIT_ON, edit);
    root.toggleAttribute(HINTS_ON, edit && hints);
    setEditable();
    if (!edit) setHover(-1);
    else paintHover();
  };

  const setStyle = (color: string | undefined): void => {
    if (!style) {
      style = document.createElement("style");
      (document.head ?? root).appendChild(style);
    }
    const c = color ?? "currentColor";
    style.textContent =
      `[${HL}]{outline:2px solid ${c} !important;outline-offset:2px !important;border-radius:2px;}` +
      `[${HL}][contenteditable]{-webkit-user-select:text;user-select:text;cursor:text;}` +
      `[${HL}][${EMPTY}]::before{content:"Type new text";opacity:.55;}` +
      `html[${OVER}],html[${OVER}] *{cursor:text !important;}` +
      `::highlight(${HOVER}){background-color:color-mix(in srgb,${c} 14%,transparent);text-decoration:underline dashed ${c};text-underline-offset:3px;}`;
  };

  window.addEventListener("message", (e: MessageEvent) => {
    if (e.source !== window.parent) return;
    const m = e.data as {
      channel?: string;
      type?: string;
      edit?: boolean;
      hints?: boolean;
      hintColor?: string;
      id?: number;
      changes?: Array<{ id: number; text: string }>;
    };
    if (!m || m.channel !== CHANNEL) return;
    if (m.type === "init") {
      setStyle(m.hintColor);
      edit = m.edit === true;
      hints = m.hints === true;
      applyMode();
    } else if (m.type === "mode") {
      edit = m.edit === true;
      hints = m.hints === true;
      applyMode();
    } else if (m.type === "reveal" && typeof m.id === "number") {
      // The field picked in the outline gets the box on the slide.
      if (!focused) activate(m.id);
    } else if (m.type === "patch" && active) {
      const a = active;
      const c = (m.changes ?? []).find((x) => x.id === a.id);
      if (c && c.text.trim() !== "") {
        if (norm(a.span.textContent ?? "", a.multiline) !== c.text) {
          setText(a, c.text, focused ? c.text.length : undefined);
        }
        a.keep = a.span.textContent ?? c.text;
        a.sent = c.text;
      }
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", map);
  } else {
    map();
  }
}
