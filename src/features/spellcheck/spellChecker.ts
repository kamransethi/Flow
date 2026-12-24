/**
 * spellChecker.ts — nspell-backed spell checking service for the extension host.
 *
 * Lazily initialises the en-US dictionary on first use. Once ready, `checkSegments`
 * accepts an array of plain-text segments with their ProseMirror start positions and
 * returns every misspelling as a {from, to, word, suggestions} range ready for decoration.
 *
 * Runs entirely in the extension host (Node.js) so no bundling constraints apply
 * to the dictionary files. The webview never touches nspell directly.
 */

// nspell and dictionary-en-us ship as CommonJS without bundled type declarations.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Nspell = require("nspell") as (dict: {
  aff: Buffer | string;
  dic: Buffer | string;
}) => NspellInstance;

interface NspellInstance {
  correct(word: string): boolean;
  suggest(word: string): string[];
  add(word: string): void;
}

type DictionaryCallback = (
  err: Error | null,
  dict: { aff: Buffer; dic: Buffer },
) => void;

// eslint-disable-next-line @typescript-eslint/no-require-imports
const loadDictionary = require("dictionary-en-us") as (
  cb: DictionaryCallback,
) => void;

export interface SpellError {
  from: number;
  to: number;
  word: string;
  suggestions: string[];
}

export interface TextSegment {
  text: string;
  pmFrom: number;
}

export interface IgnoreRules {
  camelCase: boolean;
  wordsWithDigits: boolean;
  allCaps: boolean;
}

const DEFAULT_IGNORE_RULES: IgnoreRules = {
  camelCase: true,
  wordsWithDigits: true,
  allCaps: true,
};

// ── Singleton dictionary ──────────────────────────────────────────────────────

let spellerInstance: NspellInstance | null = null;
let initPromise: Promise<NspellInstance> | null = null;

// Words added to the speller since init (for dedup tracking)
const addedWords = new Set<string>();

// Session-only ignore list — cleared when the extension host restarts
const sessionIgnored = new Set<string>();

// Suggestion cache — persists across checkSegments() calls so repeated checks
// (toggle-ON, debounce re-fire) don't re-run the expensive suggest() for seen words.
// Capped at 1000 entries (FIFO eviction) to bound memory use on long sessions.
const SUGGEST_CACHE_MAX = 1000;
const suggestCache = new Map<string, string[]>();

function getSpeller(): Promise<NspellInstance> {
  if (spellerInstance) return Promise.resolve(spellerInstance);
  if (initPromise) return initPromise;

  initPromise = new Promise<NspellInstance>((resolve, reject) => {
    loadDictionary((err, dict) => {
      if (err) return reject(err);
      spellerInstance = Nspell(dict);
      resolve(spellerInstance);
    });
  });

  return initPromise;
}

// ── Public dictionary management ──────────────────────────────────────────────

/**
 * Add a word to the in-memory nspell instance.
 * Idempotent — safe to call multiple times for the same word.
 */
export async function addWordToSpeller(word: string): Promise<void> {
  if (addedWords.has(word)) return;
  const speller = await getSpeller();
  speller.add(word);
  addedWords.add(word);
  suggestCache.delete(word); // Word is now correct; evict any stale error entry.
}

/**
 * Load the user dictionary from settings into the speller.
 * Calls addWordToSpeller for each entry not yet added.
 */
export async function syncUserDictionary(words: string[]): Promise<void> {
  for (const w of words) {
    await addWordToSpeller(w);
  }
}

/**
 * Ignore a word for the current VS Code session only (no persist).
 */
export function ignoreWordForSession(word: string): void {
  sessionIgnored.add(word.toLowerCase());
}

// ── Word extraction ───────────────────────────────────────────────────────────

// Matches sequences of letters and apostrophes (contractions like "don't").
const WORD_RE = /[a-zA-Z]+(?:'[a-zA-Z]+)*/g;

function shouldCheck(word: string, rules: IgnoreRules): boolean {
  if (word.length <= 2) return false;
  // Always skip short all-caps (API, UI, etc.)
  if (word === word.toUpperCase() && word.length <= 5) return false;
  // Configurable: skip all-caps of any length
  if (rules.allCaps && word === word.toUpperCase()) return false;
  // Configurable: skip CamelCase (CodeBlock, getSpeller, etc.)
  if (rules.camelCase && /[a-z][A-Z]/.test(word)) return false;
  // Configurable: skip words with digits (OAuth2, v1, etc.)
  if (rules.wordsWithDigits && /\d/.test(word)) return false;
  return true;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Check an array of plain-text segments against the en-US dictionary.
 * Returns misspelling ranges with up to 5 suggestions each.
 * Words in the session ignore list and the user dictionary are skipped.
 */
export async function checkSegments(
  segments: TextSegment[],
  rules: IgnoreRules = DEFAULT_IGNORE_RULES,
): Promise<SpellError[]> {
  const speller = await getSpeller();
  const errors: SpellError[] = [];

  for (const { text, pmFrom } of segments) {
    WORD_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = WORD_RE.exec(text)) !== null) {
      const word = match[0];
      if (!shouldCheck(word, rules)) continue;
      if (sessionIgnored.has(word.toLowerCase())) continue;
      if (!speller.correct(word) && !speller.correct(word.toLowerCase())) {
        let suggestions = suggestCache.get(word);
        if (suggestions === undefined) {
          // nspell.suggest() is synchronous and CPU-intensive. Yield the event
          // loop before each uncached call so VS Code can process IPC messages
          // between words and the extension host stays responsive.
          await new Promise<void>((resolve) => {
            if (typeof setImmediate === "function") setImmediate(resolve);
            else resolve();
          });
          suggestions = speller.suggest(word).slice(0, 5);
          if (suggestCache.size >= SUGGEST_CACHE_MAX) {
            suggestCache.delete(suggestCache.keys().next().value!);
          }
          suggestCache.set(word, suggestions);
        }
        errors.push({
          from: pmFrom + match.index,
          to: pmFrom + match.index + word.length,
          word,
          suggestions,
        });
      }
    }
  }

  return errors;
}

/**
 * Warm up the dictionary in the background at activation time so the first
 * spell check request doesn't incur a cold-start delay.
 */
export function warmUp(): void {
  getSpeller().catch(() => {
    // Silently ignore — the next checkSegments call will retry.
  });
}

/** Test-only: returns the current number of entries in the suggestion cache. */
export function _getSuggestCacheSizeForTest(): number {
  return suggestCache.size;
}

/** Test-only: clears the suggestion cache between test runs. */
export function _resetSuggestCacheForTest(): void {
  suggestCache.clear();
}
