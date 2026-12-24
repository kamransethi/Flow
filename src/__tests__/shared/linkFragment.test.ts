import {
  hrefFragment,
  linkFragment,
  wikilinkFragmentInText,
} from "../../shared/linkFragment";

describe("linkFragment", () => {
  it("reads a markdown href's decoded fragment", () => {
    expect(hrefFragment("./b.md#intro")).toBe("intro");
    expect(hrefFragment("<./a b.md#caf%C3%A9>")).toBe("café");
    expect(hrefFragment("./b.md")).toBeNull();
    expect(hrefFragment("./b.md#")).toBeNull();
  });

  it("finds a wikilink's heading in the line excerpt", () => {
    expect(
      wikilinkFragmentInText(
        "see [[Other]] and [[Notes/Beta#Set up|here]]",
        "notes/beta",
      ),
    ).toBe("Set up");
    expect(wikilinkFragmentInText("see [[beta]]", "beta")).toBeNull();
    expect(wikilinkFragmentInText("see [[gamma#x]]", "beta")).toBeNull();
  });

  it("dispatches on link type", () => {
    expect(
      linkFragment({
        rawTarget: "b.md#x",
        target: "b.md",
        linkType: "markdown",
        text: "",
      }),
    ).toBe("x");
    expect(linkFragment({ target: "b", text: "[[b#Y]]" })).toBe("Y");
  });
});
