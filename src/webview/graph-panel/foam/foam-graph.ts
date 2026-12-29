import { LitElement, html, css } from "lit";
import { customElement, property, query, state } from "lit/decorators.js";
import { getDefaultStyle } from "./lib/defaults";
import {
  applySearchDimming,
  createGraphModel,
  computeGraphStates,
  getFocusSubset,
} from "./lib/graph-utils";
import {
  computeAutocompleteOptions,
  computeGroupMatchCounts,
  computePreviewMatchCount,
  computeVisibleGraph,
  deriveNodeTypeFilters,
  type VisibleGraph,
} from "./lib/graph-view-model";
import { mergeStyles, resolveStyle } from "./lib/style";
import {
  assignDirectoryColors,
  buildLegend,
  paletteColor,
  type LegendEntry,
} from "./lib/palette";
import { paletteOf } from "./lib/colors";
import type {
  GraphData,
  GraphStyle,
  GroupMatch,
  GroupRule,
  NodeInfo,
} from "./protocol";
import type {
  GraphModel,
  ResolvedStyle,
  Forces,
  Labels,
  Selection,
  GraphScope,
  LinkAnimation,
  GraphStates,
  ViewMode,
} from "./lib/types";
import type {
  GraphLabelMode,
  GraphViewSettings,
} from "../../../shared/messageTypes";
import { defaultGraphSettings } from "../graphSettings";
import type { GraphCanvas } from "./components/graph-canvas";
import type { GraphCanvas3D } from "./components/graph-canvas-3d";
import "./components/graph-canvas";
import "./components/graph-canvas-3d";

/** Detail of the `visible-graph-change` event (counts, legend, Find node). */
export interface VisibleGraphChangeDetail {
  nodes: NodeInfo[];
  linkCount: number;
  /** Nodes before the Filters were applied. */
  totalNodeCount: number;
  /** Colour legend for the visible nodes (same colours as the canvas). */
  legend: LegendEntry[];
  /** Matching nodes per group id. */
  groupCounts: Record<string, number>;
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** `current` when `next` is equal by value, so Lit sees no change. */
function keep<T>(current: T, next: T): T {
  return sameJson(current, next) ? current : next;
}

/**
 * The graph renderer: data in, 2D or 3D canvas out. All controls (toolbar,
 * Find node, settings sheet, legend) live outside in graphWebview.ts and
 * drive this element through `settings` and the public methods below.
 */
@customElement("foam-graph")
export class FoamGraph extends LitElement {
  static styles = css`
    :host {
      display: block;
      position: relative;
      width: 100%;
      height: 100%;
    }
  `;

  // Public API
  @property({ type: Object }) graphData: GraphData | null = null;
  @property({ type: Object }) graphStyle: GraphStyle | null = null;
  @property({ type: Object }) settings: GraphViewSettings =
    defaultGraphSettings();
  /** Find node: ids to keep bright; every other node is dimmed. `null` = no search. */
  @property({ attribute: false }) searchMatchIds: ReadonlySet<string> | null =
    null;
  @property({ type: String }) focusNodeId: string | null = null;
  @property({ type: Number }) maxFitZoom: number | null = null;
  /** Slow 3D overview orbit (spec 183); ignored by the 2D canvas. */
  @property({ type: Boolean }) autoOrbit = true;

  @query("foam-graph-canvas") private canvas!: GraphCanvas;
  @query("foam-graph-canvas-3d") private canvas3d!: GraphCanvas3D;

  // Derived from `settings` in willUpdate (only reassigned when they change,
  // so a canvas doesn't reheat its simulation on unrelated edits).
  @state() private viewMode: ViewMode = "2d";
  @state() private graphScope: GraphScope = "full";
  @state() private labels: Labels = { fade: 0 };
  @state() private labelMode: GraphLabelMode = "zoom";
  @state() private forces: Forces = {
    collide: 1,
    repel: 10,
    link: 30,
    velocityDecay: 0.4,
  };
  @state() private linkWidthMultiplier = 2;
  @state() private selection: Selection = {
    neighborDepth: 1,
    centerOnSelect: true,
    zoomOnSelect: true,
  };
  @state() private nodeFontSizeMultiplier = 1;
  @state() private nodeSizeMultiplier = 2;
  @state() private animateLinks: LinkAnimation = "forward";
  @state() private reducedMotion = false;
  @state() private groups: GroupRule[] = [];
  @state() private showNodesOfType: Record<string, boolean> = {
    placeholder: true,
    image: false,
    attachment: false,
    note: true,
    tag: true,
  };
  @state() private resolvedStyle: ResolvedStyle = getDefaultStyle();

  // Internal app state
  @state() private graphModel: GraphModel | null = null;
  @state() private selectedNodeIds = new Set<string>();
  @state() private hoverNodeId: string | null = null;
  // Pipeline: GraphData -> GraphModel -> VisibleGraph plus GraphStates for rendering.
  @state() private visibleGraph: VisibleGraph | null = null;
  @state() private graphStates: GraphStates | null = null;

  private get activeCanvas(): GraphCanvas | GraphCanvas3D | null {
    return this.viewMode === "3d"
      ? (this.canvas3d ?? null)
      : (this.canvas ?? null);
  }

  private get visibleFocusNodeId(): string | null {
    if (this.focusNodeId) return this.focusNodeId;
    if (this.graphScope === "full") return null;
    return [...this.selectedNodeIds][0] ?? null;
  }

  willUpdate(changed: Map<string, unknown>) {
    if (changed.has("graphData")) {
      this.graphModel = this.graphData
        ? createGraphModel(this.graphData)
        : null;
      this._pruneInteractionState();
    }
    if (changed.has("settings")) this._applySettings(this.settings);
    if (
      changed.has("graphData") ||
      changed.has("graphStyle") ||
      changed.has("settings")
    ) {
      this.resolvedStyle = this._computeResolvedStyle();
    }
  }

  updated(changed: Map<string, unknown>) {
    let shouldRecomputeVisibleGraph = false;
    let shouldRecomputeGraphStates = false;

    if (changed.has("graphData")) {
      shouldRecomputeVisibleGraph = true;
      shouldRecomputeGraphStates = true;
    }

    if (
      (changed.has("graphData") ||
        changed.has("graphStyle") ||
        changed.has("settings")) &&
      this.graphModel
    ) {
      const next = deriveNodeTypeFilters(
        this.graphModel,
        this.resolvedStyle,
        this.showNodesOfType,
      );
      this.showNodesOfType = keep(this.showNodesOfType, next);
      shouldRecomputeVisibleGraph = true;
    }

    if (
      changed.has("focusNodeId") ||
      changed.has("graphScope") ||
      changed.has("showNodesOfType") ||
      changed.has("groups")
    ) {
      shouldRecomputeVisibleGraph = true;
    }

    if (
      changed.has("selection") ||
      changed.has("hoverNodeId") ||
      changed.has("searchMatchIds")
    ) {
      shouldRecomputeGraphStates = true;
    }

    if (shouldRecomputeVisibleGraph) {
      this._recomputeVisibleGraph();
    }
    if (shouldRecomputeGraphStates) {
      this._recomputeGraphStates();
    }
  }

  render() {
    const resolved = this.resolvedStyle;
    return this.viewMode === "3d"
      ? html`<foam-graph-canvas-3d
          .visibleGraph=${this.visibleGraph}
          .graphStates=${this.graphStates}
          .graphStyle=${resolved}
          .groups=${this.groups}
          .forces=${this.forces}
          .labels=${this.labels}
          .labelMode=${this.labelMode}
          .nodeFontSizeMultiplier=${this.nodeFontSizeMultiplier}
          .nodeSizeMultiplier=${this.nodeSizeMultiplier}
          .hoverNodeId=${this.hoverNodeId}
          .linkWidthMultiplier=${this.linkWidthMultiplier}
          .animateLinks=${this.animateLinks}
          .maxFitZoom=${this.maxFitZoom}
          .autoOrbit=${this.autoOrbit}
          @canvas-node-click=${(e: CustomEvent) =>
            this._onCanvasNodeClick(e.detail)}
          @canvas-node-hover=${(e: CustomEvent) =>
            (this.hoverNodeId = e.detail)}
          @canvas-zoom=${(e: CustomEvent) =>
            this.dispatchEvent(
              new CustomEvent("zoom-change", {
                detail: e.detail,
                bubbles: true,
                composed: true,
              }),
            )}
          @canvas-background-click=${(e: CustomEvent) =>
            this._onCanvasBackgroundClick(e.detail)}
          @canvas-lock-change=${(e: CustomEvent) =>
            this._onCanvasLockChange(e.detail)}
        ></foam-graph-canvas-3d>`
      : html`<foam-graph-canvas
          .visibleGraph=${this.visibleGraph}
          .graphStates=${this.graphStates}
          .graphStyle=${resolved}
          .groups=${this.groups}
          .forces=${this.forces}
          .labels=${this.labels}
          .labelMode=${this.labelMode}
          .nodeFontSizeMultiplier=${this.nodeFontSizeMultiplier}
          .nodeSizeMultiplier=${this.nodeSizeMultiplier}
          .hoverNodeId=${this.hoverNodeId}
          .linkWidthMultiplier=${this.linkWidthMultiplier}
          .animateLinks=${this.animateLinks}
          .reducedMotion=${this.reducedMotion}
          .maxFitZoom=${this.maxFitZoom}
          @canvas-node-click=${(e: CustomEvent) =>
            this._onCanvasNodeClick(e.detail)}
          @canvas-node-hover=${(e: CustomEvent) =>
            (this.hoverNodeId = e.detail)}
          @canvas-zoom=${(e: CustomEvent) =>
            this.dispatchEvent(
              new CustomEvent("zoom-change", {
                detail: e.detail,
                bubbles: true,
                composed: true,
              }),
            )}
          @canvas-background-click=${(e: CustomEvent) =>
            this._onCanvasBackgroundClick(e.detail)}
          @canvas-clear-focus=${() => this._onCanvasClearFocus()}
        ></foam-graph-canvas>`;
  }

  /** Zooms the active canvas; factors above 1 zoom in. */
  zoomBy(factor: number) {
    this.activeCanvas?.zoomBy(factor);
  }

  /** Fits the whole graph into the active canvas. */
  fitView() {
    this.activeCanvas?.zoomToFit();
  }

  /** Clears the selection and focus lock, then fits the whole graph. */
  resetView() {
    this.selectedNodeIds = new Set();
    this.hoverNodeId = null;
    this._recomputeGraphStates();
    this._recomputeVisibleGraphIfSelectionAffectsScope();
    this._dispatchSelectionChange();
    this.activeCanvas?.resetView();
  }

  /** Retries loading the lazy 2D engine after a failed load (panel Retry). */
  retry2DEngine(): void {
    this.canvas?.retry2DEngine();
  }

  /** Replays the 2D Bloom entrance from the current home targets. */
  replayEntrance(): void {
    if (this.viewMode !== "2d") return;
    this._clearFocus();
    this.canvas?.replayEntrance();
  }

  /** Re-reads Flow theme tokens after a theme preset change. */
  refreshTheme(): void {
    this.resolvedStyle = this._computeResolvedStyle();
    this._dispatchVisibleGraphChange();
  }

  /** Marks the current note node without rebuilding the graph model. */
  setActiveNode(nodeId: string | null): void {
    if (!this.graphModel) return;
    let changed = false;
    for (const info of Object.values(this.graphModel.nodeInfo)) {
      const isActive = info.id === nodeId;
      if ((info.properties.isActive === true) !== isActive) {
        info.properties = { ...info.properties, isActive };
        changed = true;
      }
    }
    if (!changed) return;
    this._recomputeVisibleGraph();
    this._recomputeGraphStates();
  }

  /** Current 2D zoom percentage, or null in 3D (camera distance has no 100% scale). */
  zoomPercent(): number | null {
    const canvas = this.activeCanvas as unknown as {
      zoomPercent?: () => number;
    } | null;
    return canvas?.zoomPercent?.() ?? null;
  }

  /** The node under the pointer, if any. */
  hoveredNodeId(): string | null {
    return this.hoverNodeId;
  }

  /** The selected nodes. */
  selectedIds(): string[] {
    return [...this.selectedNodeIds];
  }

  /** A PNG data URL of the active canvas (with labels), or null before first paint. */
  exportImage(): string | null {
    return this.activeCanvas?.exportImage() ?? null;
  }

  /** How many nodes a group rule would match (the "Add group" preview). */
  previewGroupMatchCount(property: GroupMatch["property"], value: string) {
    return this.graphModel
      ? computePreviewMatchCount(this.graphModel, property, value)
      : 0;
  }

  /** Suggestions for a group rule's value (types and tags). */
  groupValueOptions(property: GroupMatch["property"]): string[] {
    return this.graphModel
      ? computeAutocompleteOptions(this.graphModel, property)
      : [];
  }

  /** Selects a node and centres on it without opening it (Find node). */
  focusNode(noteId: string) {
    if (!this.visibleGraph?.nodeInfo[noteId]) return;
    this._selectNode(noteId, false);
    const neighborIds = this.graphModel
      ? [
          ...getFocusSubset(
            this.graphModel,
            noteId,
            this.selection.neighborDepth,
          ),
        ]
      : undefined;
    this.activeCanvas?.centerOnNode(noteId, 3, 300, neighborIds);
  }

  selectNote(noteId: string) {
    this._selectNode(noteId, false);
    if (!this.visibleGraph?.nodeInfo[noteId]) return;
    if (this.selection.centerOnSelect) {
      // Computed here (rather than read back from graphStates) because
      // Lit's state/property updates are asynchronous: graphStates set by
      // _selectNode() above wouldn't yet be visible to the canvas
      // component's own internal state if it read it during this
      // synchronous call chain.
      const neighborIds = this.graphModel
        ? [
            ...getFocusSubset(
              this.graphModel,
              noteId,
              this.selection.neighborDepth,
            ),
          ]
        : undefined;
      this.activeCanvas?.centerOnNode(
        noteId,
        this.selection.zoomOnSelect ? 3 : undefined,
        300,
        neighborIds,
      );
    } else if (this.selection.zoomOnSelect) {
      this.activeCanvas?.zoom(3, 300);
    }
  }

  private _applySettings(s: GraphViewSettings) {
    this.viewMode = keep(this.viewMode, s.viewMode);
    this.autoOrbit = s.autoOrbit;
    this.graphScope = keep(
      this.graphScope,
      s.display.localGraph ? { depth: s.display.localDepth } : "full",
    );
    this.labels = keep(this.labels, { fade: s.display.labelFade });
    this.labelMode = s.labels;
    this.forces = keep(this.forces, {
      collide: s.forces.spacing,
      repel: s.forces.repel,
      link: s.forces.linkDistance,
      velocityDecay: s.forces.damping,
    });
    this.linkWidthMultiplier = s.display.linkWidth;
    this.selection = keep(this.selection, {
      neighborDepth: s.display.neighborDepth,
      centerOnSelect: s.display.centerOnSelect,
      zoomOnSelect: s.display.zoomOnSelect,
    });
    this.nodeFontSizeMultiplier = s.display.labelSize;
    this.nodeSizeMultiplier = s.display.nodeSize;
    this.animateLinks = s.display.linkFlow;
    this.reducedMotion = s.display.reducedMotion;
    this.showNodesOfType = keep(this.showNodesOfType, {
      ...this.showNodesOfType,
      note: true,
      // The Folders view (spec 171) has "contains" edges only: no tag nodes.
      tag: s.show.tags && s.structure !== "folders",
      attachment: s.show.attachments,
      image: s.show.images,
      placeholder: s.show.missingNotes,
    });
  }

  private _computeResolvedStyle(): ResolvedStyle {
    const merged = mergeStyles(this.graphStyle, {
      colorMode: this.settings.colorBy,
    });
    const resolved = resolveStyle(merged, getDefaultStyle());
    const palette = paletteOf(resolved);
    const groups: GroupRule[] = this.settings.groups.map((g) => ({
      id: g.id,
      label: g.label,
      enabled: g.enabled,
      match: g.match,
      color: paletteColor(palette, g.colorIndex),
    }));
    this.groups = keep(this.groups, groups);
    return {
      ...resolved,
      groups: this.groups,
      directoryColors: assignDirectoryColors(
        Object.values(this.graphModel?.nodeInfo ?? {}),
        palette,
      ),
    };
  }

  private _onCanvasNodeClick(detail: { nodeId: string; append: boolean }) {
    if (detail.append) this._selectNode(detail.nodeId, true);
    else this.selectNote(detail.nodeId);
    this.dispatchEvent(
      new CustomEvent("node-click", {
        detail: detail.nodeId,
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onCanvasBackgroundClick(detail: { append: boolean }) {
    if (detail.append) return;
    const hadFocus = this.selectedNodeIds.size > 0 || this.hoverNodeId !== null;
    this._clearFocus();
    if (hadFocus && this.viewMode === "2d") this.canvas?.zoomToFit();
  }

  private _onCanvasClearFocus() {
    this._clearFocus();
  }

  private _clearFocus() {
    if (this.selectedNodeIds.size === 0 && this.hoverNodeId === null) return;
    this.selectedNodeIds = new Set();
    this.hoverNodeId = null;
    this._recomputeGraphStates();
    this._recomputeVisibleGraphIfSelectionAffectsScope();
    this._dispatchSelectionChange();
    this.dispatchEvent(
      new CustomEvent("clear-focus", { bubbles: true, composed: true }),
    );
  }

  /** Re-dispatches the 3D canvas's focus-lock state as a `lock-change`
   * event on this element, for graphWebview.ts to surface in its header.
   *
   * When the lock releases (ESC in 3D view), also clears the selection so
   * the graph returns to a fully-neutral "full graph" view. */
  private _onCanvasLockChange(detail: { locked: boolean; title?: string }) {
    if (!detail.locked) {
      this.selectedNodeIds = new Set();
      this._recomputeGraphStates();
      this._dispatchSelectionChange();
    }
    this.dispatchEvent(
      new CustomEvent("lock-change", {
        detail,
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _selectNode(nodeId: string, append: boolean) {
    const next = append ? new Set(this.selectedNodeIds) : new Set<string>();
    next.add(nodeId);
    this.selectedNodeIds = next;
    this._recomputeGraphStates();
    this._recomputeVisibleGraphIfSelectionAffectsScope();
    this._dispatchSelectionChange();
  }

  private _dispatchSelectionChange(): void {
    this.dispatchEvent(
      new CustomEvent<{ selectedIds: string[] }>("selection-change", {
        detail: { selectedIds: this.selectedIds() },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _pruneInteractionState() {
    const model = this.graphModel;
    if (!model) {
      this.selectedNodeIds = new Set();
      this.hoverNodeId = null;
      return;
    }
    this.selectedNodeIds = new Set(
      [...this.selectedNodeIds].filter((id) => model.nodeInfo[id] != null),
    );
    if (this.hoverNodeId && !model.nodeInfo[this.hoverNodeId]) {
      this.hoverNodeId = null;
    }
  }

  private _recomputeVisibleGraph() {
    this.visibleGraph = this.graphModel
      ? computeVisibleGraph(
          this.graphModel,
          this.showNodesOfType,
          this.groups,
          this.visibleFocusNodeId,
          this.graphScope,
        )
      : null;
    this._dispatchVisibleGraphChange();
  }

  private _dispatchVisibleGraphChange() {
    this.dispatchEvent(
      new CustomEvent<VisibleGraphChangeDetail>("visible-graph-change", {
        detail: {
          nodes: Object.values(this.visibleGraph?.nodeInfo ?? {}),
          linkCount: this.visibleGraph?.links.length ?? 0,
          totalNodeCount: Object.keys(this.graphModel?.nodeInfo ?? {}).length,
          legend: buildLegend(
            Object.values(this.visibleGraph?.nodeInfo ?? {}),
            {
              colorBy: this.resolvedStyle.colorMode,
              palette: paletteOf(this.resolvedStyle),
              directoryColors: this.resolvedStyle.directoryColors ?? new Map(),
              groups: this.groups,
            },
          ),
          groupCounts: this.graphModel
            ? computeGroupMatchCounts(this.graphModel, this.groups)
            : {},
        },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _recomputeGraphStates() {
    this.graphStates = this.graphModel
      ? applySearchDimming(
          computeGraphStates(
            this.graphModel,
            this.selectedNodeIds,
            this.hoverNodeId,
            this.selection.neighborDepth,
          ),
          this.searchMatchIds,
        )
      : null;
  }

  private _recomputeVisibleGraphIfSelectionAffectsScope() {
    if (!this.focusNodeId && this.graphScope !== "full") {
      this._recomputeVisibleGraph();
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "foam-graph": FoamGraph;
  }
}
