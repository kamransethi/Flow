/** @jest-environment jsdom */

import { buildMediaPathPanel } from "../../../webview/features/image/mediaPathPanel";

describe("buildMediaPathPanel", () => {
  const baseOptions = {
    pathBaseOptions: [
      { value: "relativeToDocument", label: "Relative to document folder" },
      { value: "sameNameFolder", label: "Same-name folder (next to document)" },
    ],
    currentMediaPath: "media",
    mediaPathPlaceholder: "e.g., media",
    mediaPathHint: "Subfolder name",
  };

  it("renders the shared DOM contract (shared fields + stable ids)", () => {
    const { element, pathBaseSelect, mediaPathInput } = buildMediaPathPanel({
      ...baseOptions,
      currentPathBase: "relativeToDocument",
    });

    expect(element.querySelectorAll(".ui-field")).toHaveLength(2);
    expect(
      element.querySelector(".field, .field-label, .dialog-panel"),
    ).toBeNull();
    expect(pathBaseSelect.id).toBe("path-base-select");
    expect(mediaPathInput.id).toBe("media-path-input");
    expect(element.querySelectorAll("option")).toHaveLength(2);
  });

  it("selects the current path base and seeds the media-path input", () => {
    const { pathBaseSelect, mediaPathInput } = buildMediaPathPanel({
      ...baseOptions,
      currentPathBase: "sameNameFolder",
      currentMediaPath: "assets",
    });

    expect(pathBaseSelect.value).toBe("sameNameFolder");
    expect(mediaPathInput.value).toBe("assets");
  });

  it("omits the path-base hint unless provided", () => {
    const withoutHint = buildMediaPathPanel({
      ...baseOptions,
      currentPathBase: "relativeToDocument",
    });
    // Only the media-path hint should be present.
    expect(
      withoutHint.element.querySelectorAll(".ui-field-description"),
    ).toHaveLength(1);

    const withHint = buildMediaPathPanel({
      ...baseOptions,
      currentPathBase: "relativeToDocument",
      pathBaseHint: "Where files go",
    });
    expect(
      withHint.element.querySelectorAll(".ui-field-description"),
    ).toHaveLength(2);
  });

  it("disables the media-path input for sameNameFolder when opted in, and keeps it in sync", () => {
    const { pathBaseSelect, mediaPathInput } = buildMediaPathPanel({
      ...baseOptions,
      currentPathBase: "sameNameFolder",
      disableMediaPathForSameNameFolder: true,
    });

    // Starts disabled because the current base is sameNameFolder.
    expect(mediaPathInput.disabled).toBe(true);

    pathBaseSelect.value = "relativeToDocument";
    pathBaseSelect.dispatchEvent(new Event("change"));
    expect(mediaPathInput.disabled).toBe(false);
  });

  it("does not touch the disabled state when the opt-in flag is off", () => {
    const { mediaPathInput } = buildMediaPathPanel({
      ...baseOptions,
      currentPathBase: "sameNameFolder",
    });
    expect(mediaPathInput.disabled).toBe(false);
  });
});
