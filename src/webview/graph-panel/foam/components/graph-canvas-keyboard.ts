/**
 * Keyboard navigation for the 2D graph canvas: one focusable canvas, arrow
 * keys move the keyboard focus ring between visible nodes, Enter/Space
 * selects, and F/0 fit/reset only while the canvas itself has focus.
 */
import { nextKeyboardNode } from "./graph-canvas-shared";

export interface GraphCanvasKeyboardOptions {
  getNodes(): Array<{ id: string; x?: number; y?: number }>;
  getVisibleIds(): ReadonlySet<string>;
  getFocusId(): string | null;
  setFocusId(id: string | null): void;
  centerNode(node: { x?: number; y?: number }): void;
  emit(eventName: string, detail: unknown): void;
  fit(): void;
  reset(): void;
}

export function attachGraphCanvasKeyboard(
  container: HTMLElement,
  opts: GraphCanvasKeyboardOptions,
): () => void {
  container.tabIndex = 0;
  container.setAttribute("role", "application");
  container.setAttribute(
    "aria-label",
    "Knowledge graph canvas. Arrow keys move between nodes, Enter or Space selects, F fits and 0 resets the view.",
  );

  const onKey = (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (
      event.key.startsWith("Arrow") ||
      event.key === "Home" ||
      event.key === "End"
    ) {
      const nextId = nextKeyboardNode(
        opts.getNodes(),
        opts.getFocusId(),
        event.key,
        opts.getVisibleIds(),
      );
      if (!nextId) return;
      event.preventDefault();
      opts.setFocusId(nextId);
      opts.emit("canvas-node-hover", nextId);
      const node = opts.getNodes().find((n) => n.id === nextId);
      if (node) opts.centerNode(node);
    } else if (event.key === "Enter" || event.key === " ") {
      const focused = opts.getFocusId();
      if (!focused) return;
      event.preventDefault();
      opts.emit("canvas-node-click", { nodeId: focused, append: false });
    } else if (event.key === "f" || event.key === "F") {
      event.preventDefault();
      opts.fit();
    } else if (event.key === "0") {
      event.preventDefault();
      opts.reset();
    }
  };
  const onBlur = (): void => {
    opts.setFocusId(null);
    opts.emit("canvas-node-hover", null);
  };
  container.addEventListener("keydown", onKey);
  container.addEventListener("blur", onBlur);
  return () => {
    container.removeEventListener("keydown", onKey);
    container.removeEventListener("blur", onBlur);
  };
}
