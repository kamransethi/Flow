import {
  isPlaceholderTarget,
  PLACEHOLDER_TARGETS,
} from "../../shared/placeholderLinks";

describe("isPlaceholderTarget (spec 160 FR-014)", () => {
  it.each([
    "tbd",
    " TBD ",
    "Link or Email",
    "...",
    "todo",
    ...PLACEHOLDER_TARGETS,
  ])("matches %j", (value) => {
    expect(isPlaceholderTarget(value)).toBe(true);
  });

  it.each(["tbd2", "todo list", "", "docs/tbd"])(
    "does not match %j",
    (value) => {
      expect(isPlaceholderTarget(value)).toBe(false);
    },
  );
});
