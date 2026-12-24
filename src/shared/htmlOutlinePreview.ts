/**
 * Spec 158 / ADR 0014: the channel between the HTML outline panel and its
 * preview iframe (`srcdoc`, `sandbox="allow-scripts"`, opaque origin).
 *
 * The host injects `htmlOutlinePreviewBridge` into the preview copy of the
 * page as `(${fn.toString()})()`, so the function must stay self-contained:
 * no imports, no references to anything outside its body. It maps every
 * element marked `data-flow-outline-seg="<ids>"` to its non-blank text nodes,
 * patches text in place, reveals and highlights a field's text (moving the
 * deck to its slide by `#N`, or by arrow keys when the deck ignores the hash),
 * steps to the previous or next slide on request, reports which slide is on
 * screen, reports clicks on text, and blocks link navigation inside the preview.
 *
 * This file is a typed send helper for `lint:arch` `raw-post-message`.
 */

export const HTML_OUTLINE_PREVIEW_CHANNEL = "flow-html-outline";

export type PanelToPreviewMessage =
  | {
      channel: typeof HTML_OUTLINE_PREVIEW_CHANNEL;
      type: "init";
      highlight: string;
      scrollY: number;
      /** Spec 163: typing on the slide, hover hints and their colour. */
      edit: boolean;
      hints: boolean;
      hintColor: string;
    }
  | {
      channel: typeof HTML_OUTLINE_PREVIEW_CHANNEL;
      type: "mode";
      edit: boolean;
      hints: boolean;
    }
  | {
      channel: typeof HTML_OUTLINE_PREVIEW_CHANNEL;
      type: "patch";
      changes: Array<{ id: number; text: string }>;
    }
  | {
      channel: typeof HTML_OUTLINE_PREVIEW_CHANNEL;
      type: "reveal";
      id: number;
      anchor: number;
    }
  | {
      channel: typeof HTML_OUTLINE_PREVIEW_CHANNEL;
      type: "step";
      dir: 1 | -1;
    };

export type PreviewToPanelMessage =
  | {
      channel: typeof HTML_OUTLINE_PREVIEW_CHANNEL;
      type: "ready";
      mapped: number;
    }
  /** `fromEdit`: the click put a caret in the slide text; don't steal focus. */
  | {
      channel: typeof HTML_OUTLINE_PREVIEW_CHANNEL;
      type: "select";
      id: number;
      fromEdit?: boolean;
    }
  /** Spec 163: typed text of run `id` (raw `Text.data`). */
  | {
      channel: typeof HTML_OUTLINE_PREVIEW_CHANNEL;
      type: "input";
      id: number;
      text: string;
    }
  /** Spec 163: the caret is in run `id` (-1: left the slide text). */
  | {
      channel: typeof HTML_OUTLINE_PREVIEW_CHANNEL;
      type: "editing";
      id: number;
    }
  | {
      channel: typeof HTML_OUTLINE_PREVIEW_CHANNEL;
      type: "key";
      action: "save" | "undo" | "redo";
    }
  | { channel: typeof HTML_OUTLINE_PREVIEW_CHANNEL; type: "scroll"; y: number }
  /** The slide on screen changed; `anchor` is -1 when none is. */
  | {
      channel: typeof HTML_OUTLINE_PREVIEW_CHANNEL;
      type: "slide";
      anchor: number;
    };

type Body<T> = T extends unknown ? Omit<T, "channel"> : never;

/** Panel → preview. The iframe has an opaque origin, so the target is "*". */
export function postToPreview(
  target: Window,
  message: Body<PanelToPreviewMessage>,
): void {
  target.postMessage(
    { ...message, channel: HTML_OUTLINE_PREVIEW_CHANNEL },
    "*",
  );
}

export function isPreviewMessage(data: unknown): data is PreviewToPanelMessage {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { channel?: unknown }).channel === HTML_OUTLINE_PREVIEW_CHANNEL
  );
}

/* istanbul ignore next -- serialised into the preview; covered by its own tests */
export function htmlOutlinePreviewBridge(): void {
  const CHANNEL = "flow-html-outline";
  const SEG = "data-flow-outline-seg";
  const GROUP = "data-flow-outline-group";
  const byId = new Map<number, Text>();
  const byNode = new Map<Text, number>();
  let scrollTimer = 0;

  const send = (message: Record<string, unknown>): void => {
    window.parent.postMessage({ ...message, channel: CHANNEL }, "*");
  };

  const map = (): void => {
    byId.clear();
    byNode.clear();
    document.querySelectorAll(`[${SEG}]`).forEach((el) => {
      const ids = (el.getAttribute(SEG) ?? "").split(" ").map(Number);
      const texts: Text[] = [];
      el.childNodes.forEach((n) => {
        if (n.nodeType === 3 && (n as Text).data.trim() !== "")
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

  const laidOut = (el: Element): boolean => el.getClientRects().length > 0;

  /** Laid out, not `visibility: hidden`, and inside the window. */
  const shown = (el: Element): boolean => {
    if (!laidOut(el)) return false;
    if (getComputedStyle(el).visibility === "hidden") return false;
    const r = el.getBoundingClientRect();
    return (
      r.right > 0 &&
      r.bottom > 0 &&
      r.left < window.innerWidth &&
      r.top < window.innerHeight
    );
  };

  const groupEls = (): Element[] =>
    Array.from(document.querySelectorAll(`[${GROUP}]`));

  /** The anchor of the first slide on screen, or -1. */
  const currentAnchor = (): number => {
    for (const g of groupEls()) {
      if (shown(g)) return Number(g.getAttribute(GROUP));
    }
    return -1;
  };

  const press = (key: "ArrowRight" | "ArrowLeft"): void => {
    const code = key === "ArrowRight" ? 39 : 37;
    const target = document.body ?? document.documentElement;
    for (const type of ["keydown", "keyup"]) {
      const ev = new KeyboardEvent(type, {
        key,
        code: key,
        bubbles: true,
        cancelable: true,
      });
      // Older deck scripts read the legacy key codes.
      Object.defineProperty(ev, "keyCode", { get: () => code });
      Object.defineProperty(ev, "which", { get: () => code });
      target.dispatchEvent(ev);
    }
  };

  /**
   * Decks that read `#N` only at load step with the arrow keys instead. Stop
   * as soon as a key doesn't change the slide on screen (no keyboard nav).
   */
  const stepTo = (anchor: number, el: Element): void => {
    const limit = groupEls().length;
    for (let i = 0; i < limit && !shown(el); i++) {
      const cur = currentAnchor();
      if (cur < 0 || cur === anchor) return;
      press(anchor > cur ? "ArrowRight" : "ArrowLeft");
      if (currentAnchor() === cur) return;
    }
  };

  /**
   * Brings `el` (on slide `anchor`) on screen: by `#N`, then by arrow keys
   * for decks that ignore the hash. `current` says whether the request is
   * still the latest; `after` runs once the deck has had its turn.
   */
  const goTo = (
    anchor: number,
    el: Element,
    current: () => boolean,
    after: () => void,
  ): void => {
    if (shown(el)) {
      after();
      return;
    }
    const hash = `#${anchor + 1}`;
    if (location.hash === hash) {
      stepTo(anchor, el);
      after();
      return;
    }
    // `hashchange` is dispatched as a task; give the deck its turn before
    // falling back to the keyboard, so a hash-aware deck moves only once.
    location.hash = hash;
    window.setTimeout(() => {
      if (!current()) return;
      if (!shown(el)) stepTo(anchor, el);
      after();
    }, 50);
  };

  let lastSlide = -2;
  const reportSlide = (): void => {
    const a = currentAnchor();
    if (a === lastSlide) return;
    lastSlide = a;
    send({ type: "slide", anchor: a });
  };

  let stepSeq = 0;
  /** The slide a step is still heading to; quick clicks build on it. */
  let stepTarget = -1;
  const step = (dir: number): void => {
    const slides = groupEls();
    const anchors = slides.map((g) => Number(g.getAttribute(GROUP)));
    const at = anchors.indexOf(stepTarget >= 0 ? stepTarget : currentAnchor());
    const next = at < 0 ? (dir > 0 ? 0 : -1) : at + dir;
    const el = slides[next];
    if (!el) return;
    const seq = ++stepSeq;
    stepTarget = anchors[next];
    goTo(
      anchors[next],
      el,
      () => seq === stepSeq,
      () => {
        stepTarget = -1;
        // Decks that stack their slides scroll to the one asked for.
        if (laidOut(el) && typeof el.scrollIntoView === "function") {
          el.scrollIntoView({ block: "start", inline: "nearest" });
        }
        reportSlide();
      },
    );
  };

  let revealSeq = 0;
  const reveal = (id: number, anchor: number): void => {
    const text = byId.get(id);
    const el = text?.parentElement;
    if (!el) return;
    // The box itself is drawn around the run by the edit bridge.
    const seq = ++revealSeq;
    const finish = (): void => {
      requestAnimationFrame(() => {
        if (
          seq === revealSeq &&
          laidOut(el) &&
          typeof el.scrollIntoView === "function"
        ) {
          el.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
      });
    };
    if (anchor < 0) {
      finish();
      return;
    }
    goTo(
      anchor,
      el,
      () => seq === revealSeq,
      () => {
        finish();
        reportSlide();
      },
    );
  };

  const textAtPoint = (x: number, y: number): Text | null => {
    const doc = document as Document & {
      caretRangeFromPoint?: (x: number, y: number) => Range | null;
    };
    const range = doc.caretRangeFromPoint?.(x, y);
    const node = range?.startContainer;
    return node && node.nodeType === 3 ? (node as Text) : null;
  };

  window.addEventListener(
    "click",
    (e) => {
      const text = textAtPoint(e.clientX, e.clientY);
      const id = text ? byNode.get(text) : undefined;
      if (id !== undefined) {
        e.preventDefault();
        e.stopPropagation();
        send({
          type: "select",
          id,
          fromEdit: document.documentElement.hasAttribute(
            "data-flow-outline-edit",
          ),
        });
        return;
      }
      const target = e.target as Element | null;
      if (
        target &&
        typeof target.closest === "function" &&
        target.closest("a[href]")
      ) {
        e.preventDefault();
      }
    },
    true,
  );

  window.addEventListener("scroll", () => {
    window.clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(
      () => send({ type: "scroll", y: window.scrollY }),
      150,
    );
  });

  window.addEventListener("message", (e: MessageEvent) => {
    if (e.source !== window.parent) return;
    const m = e.data as {
      channel?: string;
      type?: string;
      highlight?: string;
      scrollY?: number;
      changes?: Array<{ id: number; text: string }>;
      id?: number;
      anchor?: number;
      dir?: number;
    };
    if (!m || m.channel !== CHANNEL) return;
    if (m.type === "init") {
      if (m.scrollY) window.scrollTo(0, m.scrollY);
      // Pages that size themselves from the window (decks that scale a
      // stage) may have measured a not-yet-laid-out frame; let them re-measure.
      window.requestAnimationFrame(() =>
        window.dispatchEvent(new Event("resize")),
      );
    } else if (m.type === "patch") {
      for (const c of m.changes ?? []) {
        const t = byId.get(c.id);
        if (!t) continue;
        // The run's own spaces stay: they separate it from its neighbours.
        const pre = !!t.parentElement?.closest("pre,textarea,listing");
        const m2 = pre ? null : /^(\s*)[\s\S]*?(\s*)$/.exec(t.data);
        const next = m2 ? m2[1] + c.text + m2[2] : c.text;
        if (t.data !== next) t.data = next;
      }
    } else if (m.type === "reveal" && typeof m.id === "number") {
      reveal(m.id, m.anchor ?? -1);
    } else if (m.type === "step") {
      step(m.dir === -1 ? -1 : 1);
    }
  });

  const start = (): void => {
    map();
    send({ type: "ready", mapped: byId.size });
    // Decks move on their own buttons and keys too; watch for any change.
    reportSlide();
    window.setInterval(reportSlide, 300);
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
}
