export class NodeRangeSelection {}
export const getSelectionRanges = () => [];
export const isNodeRangeSelection = (value: unknown): boolean =>
  value instanceof NodeRangeSelection;
