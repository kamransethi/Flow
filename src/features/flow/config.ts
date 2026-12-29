/**
 * VS Code adapter for the shared vault file-selection rules (ADR 0022):
 * reads settings through getExtensionConfig and delegates the pure logic to
 * src/core/graph/vaultConfig.ts, which the CLI also uses.
 */

import { getExtensionConfig } from "../../config/extensionConfig";
import {
  DEFAULT_INDEXED_FILE_TYPES,
  DEFAULT_SKIP_HIDDEN_FOLDERS,
  EXCLUDED_BUILD_DIRS,
  isVaultPathExcluded,
  resolveIndexedFileTypes,
} from "../../core/graph/vaultConfig";
import { PRODUCT } from "../../shared/productIdentity";

export { normalizeGraphFileTypes } from "../../core/graph/vaultConfig";

export function getConfiguredGraphFileTypes(): string[] {
  return resolveIndexedFileTypes(
    getExtensionConfig().indexerIndexedFileTypes ?? DEFAULT_INDEXED_FILE_TYPES,
  );
}

export const DEFAULT_GRAPH_INDEX_EXCLUDE_GLOB = `**/{node_modules,.node_modules,${PRODUCT.workspaceDir},${EXCLUDED_BUILD_DIRS.join(",")}}/**`;

export function shouldSkipHiddenFolders(): boolean {
  return (
    getExtensionConfig().indexerSkipHiddenFolders ?? DEFAULT_SKIP_HIDDEN_FOLDERS
  );
}

export function isGraphPathExcluded(relPath: string): boolean {
  return isVaultPathExcluded(relPath, shouldSkipHiddenFolders());
}

export function getGraphIndexExcludeGlob(): string {
  return shouldSkipHiddenFolders()
    ? "{**/node_modules/**,**/.node_modules/**,**/.*/**,**/.*/**,**/dist/**,**/out/**,**/build/**}"
    : DEFAULT_GRAPH_INDEX_EXCLUDE_GLOB;
}

export function buildGraphGlobPatterns(fileTypes: string[]): string[] {
  return fileTypes.map((ext) => `**/*${ext}`);
}

export function createGraphWatcherPatterns(fileTypes: string[]): string[] {
  return fileTypes.length > 0 ? buildGraphGlobPatterns(fileTypes) : ["**/*.md"];
}
