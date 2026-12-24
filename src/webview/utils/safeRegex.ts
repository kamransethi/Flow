export type SafeRegexResult =
  { ok: true; regex: RegExp } | { ok: false; error: string };

type PatternInfo = {
  hasQuantifier: boolean;
  hasAlternation: boolean;
  unsafe: boolean;
};

/**
 * Rejects a quantifier on a group that contains another quantifier or an
 * alternation, e.g. `(a+)+b` or `(a|aa)+`. JavaScript cannot interrupt a
 * running RegExp.exec, so probing input and checking the elapsed time
 * afterwards cannot stop a catastrophic backtracking pattern.
 */
function isUnsafePattern(pattern: string): boolean {
  let index = 0;

  const consumeQuantifier = (): boolean => {
    const ch = pattern[index];
    let quantified = false;
    if (ch === "*" || ch === "+" || ch === "?") {
      index++;
      quantified = true;
    } else if (ch === "{") {
      const match = /^\{\d+(?:,\d*)?\}/.exec(pattern.slice(index));
      if (match) {
        index += match[0].length;
        quantified = true;
      }
    }
    if (quantified && pattern[index] === "?") index++;
    return quantified;
  };

  const parseSequence = (inGroup: boolean): PatternInfo => {
    let hasQuantifier = false;
    let hasAlternation = false;
    let unsafe = false;

    while (index < pattern.length) {
      const ch = pattern[index];
      if (ch === ")") {
        if (inGroup) return { hasQuantifier, hasAlternation, unsafe };
        index++;
        continue;
      }
      if (ch === "|") {
        hasAlternation = true;
        index++;
        continue;
      }

      let groupInfo: PatternInfo | null = null;
      if (ch === "(") {
        index++;
        if (pattern[index] === "?") {
          index++;
          if (pattern[index] === "<") {
            if (pattern[index + 1] === "=" || pattern[index + 1] === "!") {
              index += 2;
            } else {
              const close = pattern.indexOf(">", index);
              if (close !== -1) index = close + 1;
            }
          } else if (
            pattern[index] === ":" ||
            pattern[index] === "=" ||
            pattern[index] === "!"
          ) {
            index++;
          }
        }
        groupInfo = parseSequence(true);
        if (pattern[index] === ")") index++;
      } else if (ch === "[") {
        index++;
        if (pattern[index] === "^") index++;
        while (index < pattern.length && pattern[index] !== "]") {
          if (pattern[index] === "\\") index++;
          index++;
        }
        if (pattern[index] === "]") index++;
      } else if (ch === "\\") {
        index += 2;
      } else {
        index++;
      }

      const quantified = consumeQuantifier();
      if (quantified) {
        if (
          groupInfo?.hasQuantifier ||
          groupInfo?.hasAlternation ||
          groupInfo?.unsafe
        ) {
          unsafe = true;
        }
        hasQuantifier = true;
      }
      if (groupInfo) {
        hasQuantifier = hasQuantifier || groupInfo.hasQuantifier;
        hasAlternation = hasAlternation || groupInfo.hasAlternation;
        unsafe = unsafe || groupInfo.unsafe;
      }
    }
    return { hasQuantifier, hasAlternation, unsafe };
  };

  return parseSequence(false).unsafe;
}

export function compileSafeUserRegex(
  pattern: string,
  flags: string = "g",
): SafeRegexResult {
  let regex: RegExp;
  try {
    regex = new RegExp(pattern, flags);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (isUnsafePattern(pattern)) {
    return { ok: false, error: "Pattern is too complex" };
  }

  regex.lastIndex = 0;
  return { ok: true, regex };
}
