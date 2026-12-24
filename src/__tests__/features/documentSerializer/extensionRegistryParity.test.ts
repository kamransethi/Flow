import { MARKDOWN_EXTENSION_NAMES } from "../../../shared/markdownExtensions";
import { EXTENSION_SERIALIZERS } from "../../../features/documentSerializer/extensions/registry";

describe("extension registry parity", () => {
  it("every registered serializer has a declared name (catches typos/orphans)", () => {
    for (const name of Object.keys(EXTENSION_SERIALIZERS)) {
      expect(MARKDOWN_EXTENSION_NAMES).toContain(name);
    }
  });

  it("every registered serializer implements visitHtml", () => {
    for (const ext of Object.values(EXTENSION_SERIALIZERS)) {
      expect(typeof ext.visitHtml).toBe("function");
    }
  });

  it("every declared full-migration extension name is present in the registry", () => {
    for (const name of MARKDOWN_EXTENSION_NAMES) {
      expect(EXTENSION_SERIALIZERS).toHaveProperty(name);
    }
  });
});
