import * as yaml from "js-yaml";
import {
  emitExtensionEvent,
  type FrontmatterPropertyChange,
} from "./extensionEventBus";
import {
  deleteFrontmatterField,
  editFrontmatterField,
  extractFrontmatter,
} from "../../shared/frontmatterUtils";

/**
 * `detail` of the `flowPropertyChange` event the properties pane and the
 * meta-bar chips emit to edit one frontmatter field; editor.ts applies it
 * via {@link applyFrontmatterPropertyChange}.
 */
export type { FrontmatterPropertyChange };

export interface FrontmatterService {
  getRawYaml(): string | null;
  /**
   * The line breaks between the closing `---` and the body, as read by
   * `loadFromDocument`, so a save writes the same gap back (spec 135).
   */
  getBodySeparator(): string;
  getParsed(): Record<string, unknown>;
  setField(key: string, value: unknown): void;
  /**
   * Removes `key` and any case variant of it (the properties pane reads keys
   * case-insensitively). Drops the whole block when no key is left. No-op
   * (no notification, YAML untouched) when the key is absent.
   */
  deleteField(key: string): void;
  setAll(rawYaml: string): void;
  loadFromDocument(markdown: string): string;
  onChanged(cb: (yaml: string | null) => void): () => void;
}

/** Applies one property-change event to the service. */
export function applyFrontmatterPropertyChange(
  service: FrontmatterService,
  change: FrontmatterPropertyChange,
): void {
  if (change.remove) service.deleteField(change.key);
  else service.setField(change.key, change.value);
}

export function createFrontmatterService(): FrontmatterService {
  let _raw: string | null = null;
  let _separator = "";
  const _listeners = new Set<(yaml: string | null) => void>();

  function notify(): void {
    _listeners.forEach((cb) => cb(_raw));
    emitExtensionEvent("frontmatterChanged", { yaml: _raw });
  }

  function parseYamlObject(raw: string): Record<string, unknown> {
    if (!raw) return {};
    try {
      const parsed = yaml.load(raw);
      return (parsed && typeof parsed === "object" ? parsed : {}) as Record<
        string,
        unknown
      >;
    } catch {
      return {};
    }
  }

  function getParsed(): Record<string, unknown> {
    return parseYamlObject(_raw ?? "");
  }

  return {
    getRawYaml: () => _raw,

    getBodySeparator: () => _separator,

    getParsed,

    setField(key: string, value: unknown): void {
      const doc =
        _raw === null || _raw === "" ? "---\n---\n" : `---\n${_raw}\n---\n`;
      const result = editFrontmatterField(doc, key, value);
      if (!result.ok) {
        console.warn(
          "[Flow] FrontmatterService.setField refused invalid YAML:",
          result.reason,
        );
        return;
      }
      const next = extractFrontmatter(result.content)?.yaml;
      if (next === undefined) return;
      _raw = next;
      notify();
    },

    deleteField(key: string): void {
      const target = key.toLowerCase();
      const matches = Object.keys(getParsed()).filter(
        (k) => k.toLowerCase() === target,
      );
      if (matches.length === 0) return;
      let doc =
        _raw === null || _raw === "" ? "---\n---\n" : `---\n${_raw}\n---\n`;
      for (const k of matches) {
        const result = deleteFrontmatterField(doc, k);
        if (!result.ok) {
          console.warn(
            "[Flow] FrontmatterService.deleteField refused invalid YAML:",
            result.reason,
          );
          return;
        }
        doc = result.content;
      }
      const next = extractFrontmatter(doc)?.yaml;
      if (next === undefined) return;
      _raw =
        next && Object.keys(parseYamlObject(next)).length > 0 ? next : null;
      notify();
    },

    setAll(rawYaml: string): void {
      const trimmed = rawYaml.trim();
      if (!trimmed) {
        _raw = null;
        notify();
        return;
      }
      try {
        yaml.load(trimmed);
      } catch (err) {
        console.warn(
          "[Flow] FrontmatterService.setAll received invalid YAML:",
          err,
        );
        return;
      }
      _raw = trimmed;
      notify();
    },

    loadFromDocument(markdown: string): string {
      _separator = "";
      const extracted = extractFrontmatter(markdown);
      if (!extracted) {
        _raw = null;
        emitExtensionEvent("frontmatterChanged", { yaml: null });
        return markdown;
      }
      try {
        yaml.load(extracted.yaml);
      } catch {
        // Malformed YAML — store raw for round-trip fidelity, log and continue
        console.warn(
          "[Flow] FrontmatterService: malformed YAML in document, storing raw string",
        );
      }
      // loadFromDocument is silent — do not notify listeners (it's initialization)
      _raw = extracted.yaml;
      _separator = /^(?:\r?\n)*/.exec(extracted.body)?.[0] ?? "";
      emitExtensionEvent("frontmatterChanged", { yaml: _raw });
      return extracted.body;
    },

    onChanged(cb: (yaml: string | null) => void): () => void {
      _listeners.add(cb);
      return () => _listeners.delete(cb);
    },
  };
}
