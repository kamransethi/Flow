import { PRODUCT, subChannelName } from "../../shared/productIdentity";

describe("shared/productIdentity", () => {
  it("defines the product names", () => {
    expect(PRODUCT).toEqual({
      name: "Flow",
      shortName: "Flow",
      commandCategory: "Flow",
      outputChannel: "Flow",
      workspaceDir: ".flow",
    });
  });

  it("builds sub-channel names from the output channel", () => {
    expect(subChannelName("Plugins")).toBe("Flow: Plugins");
  });
});
