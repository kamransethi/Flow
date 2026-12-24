/**
 * Minimal structural types for the dmn-js API surface Flow touches. dmn-js
 * ships no TypeScript declarations; these keep the adapter strictly typed.
 */
export interface DmnViewbox {
  x: number;
  y: number;
  width: number;
  height: number;
  scale?: number;
}

export interface DmnCanvasLike {
  zoom(level?: string | number): unknown;
  viewbox(box?: DmnViewbox): DmnViewbox;
  resized?(): void;
  focus?(): void;
}

export interface DmnElementLike {
  id: string;
}

export interface DmnSelectionLike {
  get(): DmnElementLike[];
  select(elements: DmnElementLike[]): void;
}

export interface DmnElementRegistryLike {
  get(id: string): DmnElementLike | undefined;
}

export interface DmnCommandStackLike {
  canUndo(): boolean;
  canRedo(): boolean;
  undo(): void;
  redo(): void;
}

export interface DmnEditorActionsLike {
  trigger(action: string, options?: Record<string, unknown>): unknown;
}

export interface DmnEventBusLike {
  on(event: string, callback: () => void): void;
  off(event: string, callback: () => void): void;
}

export interface DmnViewerLike {
  get<T>(service: string): T;
  saveSVG?(): Promise<{ svg: string }>;
  destroy?(): void;
}

export interface DmnViewInfo {
  id: string;
  name?: string;
  type: string;
  element: unknown;
}

export interface DmnManagerLike {
  importXML(xml: string): Promise<unknown>;
  saveXML(options?: { format?: boolean }): Promise<{ xml?: string }>;
  destroy(): void;
  getActiveViewer(): DmnViewerLike | undefined;
  getActiveView(): DmnViewInfo | undefined;
  getViews(): DmnViewInfo[];
  open(view: DmnViewInfo): Promise<unknown>;
  on(event: string, callback: (event?: unknown) => void): void;
  off(event: string, callback: (event?: unknown) => void): void;
}
