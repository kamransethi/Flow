/**
 * Tests for spellChecker.ts — the extension-host spell check service.
 *
 * Strategy: mock nspell and dictionary-en-us so tests run fast and
 * deterministically without loading the full en-US dictionary.
 *
 * NOTE: The module has singleton state (spellerInstance, addedWords,
 * sessionIgnored). Tests use unique word strings so they don't interfere
 * with each other across the shared module instance.
 */

// ── Mocks ─────────────────────────────────────────────────────────────────────

const mockAdd = jest.fn();
const mockSuggest = jest.fn((_word: string) => ["suggestion1", "suggestion2"]);
const mockCorrect = jest.fn(
  (word: string) => !["mispeled", "wrng", "baaad"].includes(word),
);

jest.mock("nspell", () =>
  jest.fn(() => ({
    correct: mockCorrect,
    suggest: mockSuggest,
    add: mockAdd,
  })),
);

jest.mock("dictionary-en-us", () =>
  jest.fn((cb: (err: null, dict: { aff: Buffer; dic: Buffer }) => void) => {
    cb(null, { aff: Buffer.from(""), dic: Buffer.from("") });
  }),
);

// ── Imports (after mocks) ─────────────────────────────────────────────────────

import {
  checkSegments,
  addWordToSpeller,
  syncUserDictionary,
  ignoreWordForSession,
  warmUp,
  _getSuggestCacheSizeForTest,
  _resetSuggestCacheForTest,
  type TextSegment,
  type IgnoreRules,
} from "../../features/spellcheck/spellChecker";

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("checkSegments — basic detection", () => {
  it("returns an error for a misspelled word", async () => {
    const segments: TextSegment[] = [{ text: "mispeled", pmFrom: 0 }];
    const errors = await checkSegments(segments);
    expect(errors.length).toBe(1);
    expect(errors[0].word).toBe("mispeled");
  });

  it("returns no errors when all words are correct", async () => {
    const segments: TextSegment[] = [{ text: "correct words here", pmFrom: 0 }];
    const errors = await checkSegments(segments);
    expect(errors).toHaveLength(0);
  });

  it("includes from/to positions based on pmFrom + match index", async () => {
    // "mispeled" starts at index 6 in "hello mispeled"
    const segments: TextSegment[] = [{ text: "hello mispeled", pmFrom: 10 }];
    const errors = await checkSegments(segments);
    expect(errors.length).toBeGreaterThan(0);
    const err = errors.find((e) => e.word === "mispeled")!;
    expect(err.from).toBe(10 + 6); // pmFrom + index
    expect(err.to).toBe(10 + 6 + "mispeled".length);
  });

  it("includes up to 5 suggestions per error", async () => {
    const segments: TextSegment[] = [{ text: "mispeled", pmFrom: 0 }];
    const errors = await checkSegments(segments);
    expect(errors[0].suggestions.length).toBeLessThanOrEqual(5);
  });

  it("handles multiple segments", async () => {
    const segments: TextSegment[] = [
      { text: "correct", pmFrom: 0 },
      { text: "mispeled", pmFrom: 20 },
    ];
    const errors = await checkSegments(segments);
    expect(errors.some((e) => e.word === "mispeled")).toBe(true);
  });

  it("returns empty array for empty segments", async () => {
    const errors = await checkSegments([]);
    expect(errors).toHaveLength(0);
  });
});

describe("checkSegments — shouldCheck filtering", () => {
  it("skips words with 2 or fewer characters", async () => {
    // "is", "an" — too short to check
    const segments: TextSegment[] = [{ text: "is an ok", pmFrom: 0 }];
    // Mark all as "incorrect" to verify short words don't make it through
    mockCorrect
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false);
    const errors = await checkSegments(segments);
    const shortWordErrors = errors.filter((e) => e.word.length <= 2);
    expect(shortWordErrors).toHaveLength(0);
  });

  it("skips camelCase words when camelCase rule is enabled (default)", async () => {
    const segments: TextSegment[] = [{ text: "camelCaseWord", pmFrom: 0 }];
    const errors = await checkSegments(segments);
    expect(errors.find((e) => e.word === "camelCaseWord")).toBeUndefined();
  });

  it("checks camelCase words when camelCase rule is disabled", async () => {
    mockCorrect.mockImplementationOnce(() => false);
    const rules: IgnoreRules = {
      camelCase: false,
      wordsWithDigits: true,
      allCaps: true,
    };
    const segments: TextSegment[] = [{ text: "camelCaseWord", pmFrom: 0 }];
    const errors = await checkSegments(segments, rules);
    expect(errors.find((e) => e.word === "camelCaseWord")).toBeDefined();
  });

  it("skips all-caps words when allCaps rule is enabled (default)", async () => {
    const segments: TextSegment[] = [{ text: "ACRONYM", pmFrom: 0 }];
    const errors = await checkSegments(segments);
    expect(errors.find((e) => e.word === "ACRONYM")).toBeUndefined();
  });

  it("skips words with digits when wordsWithDigits rule is enabled (default)", async () => {
    const segments: TextSegment[] = [{ text: "OAuth2 v12", pmFrom: 0 }];
    const errors = await checkSegments(segments);
    expect(errors.find((e) => /\d/.test(e.word))).toBeUndefined();
  });
});

describe("ignoreWordForSession", () => {
  it("causes checkSegments to skip the ignored word", async () => {
    // Use a lowercase word so correct(word) and correct(word.toLowerCase()) both fail
    const uniqueWord = "testignoredsessionword";
    mockCorrect.mockImplementation((w: string) => w !== uniqueWord);
    // Before ignoring — word should be flagged
    const before = await checkSegments([{ text: uniqueWord, pmFrom: 0 }]);
    expect(before.length).toBeGreaterThan(0);

    ignoreWordForSession(uniqueWord);

    // After ignoring — word should be skipped
    const after = await checkSegments([{ text: uniqueWord, pmFrom: 0 }]);
    expect(after.length).toBe(0);

    // Restore mock
    mockCorrect.mockImplementation(
      (w: string) => !["mispeled", "wrng", "baaad"].includes(w),
    );
  });

  it("stores the word in lowercase so the session ignore is case-insensitive", async () => {
    const uniqueWord = "sessionignorecaseword";
    mockCorrect.mockImplementation((w: string) => w !== uniqueWord);
    ignoreWordForSession(uniqueWord.toUpperCase()); // add as upper
    const errors = await checkSegments([{ text: uniqueWord, pmFrom: 0 }]);
    expect(errors).toHaveLength(0);
    mockCorrect.mockImplementation(
      (w: string) => !["mispeled", "wrng", "baaad"].includes(w),
    );
  });
});

describe("addWordToSpeller", () => {
  beforeEach(() => mockAdd.mockClear());

  it("calls speller.add for a new word", async () => {
    await addWordToSpeller("newCustomWord");
    expect(mockAdd).toHaveBeenCalledWith("newCustomWord");
  });

  it("is idempotent — does not call speller.add twice for the same word", async () => {
    await addWordToSpeller("idempotentTestWord");
    await addWordToSpeller("idempotentTestWord");
    // Called at most once for this word (may not be exactly once if already added above)
    const callsForWord = mockAdd.mock.calls.filter(
      (c) => c[0] === "idempotentTestWord",
    );
    expect(callsForWord.length).toBe(1);
  });
});

describe("syncUserDictionary", () => {
  beforeEach(() => mockAdd.mockClear());

  it("adds all provided words to the speller", async () => {
    const words = ["syncWord1", "syncWord2", "syncWord3"];
    await syncUserDictionary(words);
    for (const w of words) {
      expect(mockAdd).toHaveBeenCalledWith(w);
    }
  });

  it("handles an empty word list without error", async () => {
    await expect(syncUserDictionary([])).resolves.not.toThrow();
  });
});

describe("warmUp", () => {
  it("does not throw", () => {
    expect(() => warmUp()).not.toThrow();
  });
});

describe("suggestCache — max-size eviction", () => {
  const NO_FILTER: IgnoreRules = {
    camelCase: false,
    wordsWithDigits: false,
    allCaps: false,
  };

  beforeEach(() => {
    _resetSuggestCacheForTest();
    mockCorrect.mockReturnValue(false); // treat all words as misspelled so they enter the cache
  });

  afterEach(() => {
    mockCorrect.mockImplementation(
      (word: string) => !["mispeled", "wrng", "baaad"].includes(word),
    );
  });

  it("does not grow beyond 1000 entries when 1001 unique misspelled words are checked", async () => {
    // Generate 1001 unique 4-letter letter-only words: zaaa … zzmz
    for (let i = 0; i <= 1000; i++) {
      const a = String.fromCharCode(97 + (Math.floor(i / 676) % 26));
      const b = String.fromCharCode(97 + (Math.floor(i / 26) % 26));
      const c = String.fromCharCode(97 + (i % 26));
      const word = "z" + a + b + c;
      await checkSegments([{ text: word, pmFrom: 0 }], NO_FILTER);
    }
    expect(_getSuggestCacheSizeForTest()).toBeLessThanOrEqual(1000);
  });

  it("evicts the oldest entry to make room for new ones", async () => {
    // Fill exactly to the limit
    for (let i = 0; i < 1000; i++) {
      const a = String.fromCharCode(97 + (Math.floor(i / 676) % 26));
      const b = String.fromCharCode(97 + (Math.floor(i / 26) % 26));
      const c = String.fromCharCode(97 + (i % 26));
      await checkSegments([{ text: "z" + a + b + c, pmFrom: 0 }], NO_FILTER);
    }
    expect(_getSuggestCacheSizeForTest()).toBe(1000);
    // One more entry — size must not exceed 1000
    await checkSegments([{ text: "overflow", pmFrom: 0 }], NO_FILTER);
    expect(_getSuggestCacheSizeForTest()).toBeLessThanOrEqual(1000);
  });
});
