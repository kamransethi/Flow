/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * Flow feature entry point — re-exports from focused service modules.
 * Import from this file to maintain backward compatibility with all callers.
 *
 * Internal split (084-3):
 *   flowState.ts          — _state object + shared types
 *   flowInit.ts           — initialize, initializeForWikilinks, deactivate
 *   flowIndexer.ts        — fullIndex, scheduleBackgroundReindex, handleDocumentRename
 *   flowIndexService.ts   — single coordinated file-watcher + change dispatch owner
 *   flowWikilinkQueries.ts — wikilink query functions
 *   flowCallbacks.ts      — progress/error callbacks + indexer/graph callback objects
 *   commands.ts           — registerFlowCommands + registerCommands
 */

export * from "./flowState";
export * from "./flowInit";
export * from "./flowIndexer";
export * from "./flowIndexService";
export * from "./flowWikilinkQueries";
export * from "./flowCallbacks";

export { registerCommands } from "./commands";
export { isGraphPathExcluded } from "./config";
