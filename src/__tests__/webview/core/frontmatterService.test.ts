/**
 * @jest-environment node
 */
import {
  applyFrontmatterPropertyChange,
  createFrontmatterService,
} from "../../../webview/core/frontmatterService";

describe("FrontmatterService", () => {
  describe("loadFromDocument", () => {
    it("returns full markdown unchanged when no frontmatter", () => {
      const svc = createFrontmatterService();
      const body = svc.loadFromDocument("# Hello\n\nsome text");
      expect(body).toBe("# Hello\n\nsome text");
      expect(svc.getRawYaml()).toBeNull();
    });

    it("strips frontmatter and returns body", () => {
      const svc = createFrontmatterService();
      const body = svc.loadFromDocument("---\ntitle: My Doc\n---\n# Hello");
      expect(body).toBe("# Hello");
      expect(svc.getRawYaml()).toBe("title: My Doc");
    });

    it("handles CRLF line endings", () => {
      const svc = createFrontmatterService();
      const body = svc.loadFromDocument(
        "---\r\ntitle: My Doc\r\n---\r\n# Hello",
      );
      expect(body).toBe("# Hello");
      expect(svc.getRawYaml()).toBe("title: My Doc");
    });

    it("handles trailing whitespace after opening ---", () => {
      const svc = createFrontmatterService();
      const body = svc.loadFromDocument("---  \ntitle: My Doc\n---\n# Hello");
      expect(body).toBe("# Hello");
      expect(svc.getRawYaml()).toBe("title: My Doc");
    });

    it("does not fire onChanged listeners", () => {
      const svc = createFrontmatterService();
      const cb = jest.fn();
      svc.onChanged(cb);
      svc.loadFromDocument("---\ntitle: Test\n---\nbody");
      expect(cb).not.toHaveBeenCalled();
    });
  });

  describe("getParsed", () => {
    it("returns empty object when no frontmatter", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("# Hello");
      expect(svc.getParsed()).toEqual({});
    });

    it("parses scalar values", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\ntitle: My Note\nauthor: Alice\n---\nbody");
      expect(svc.getParsed()).toMatchObject({
        title: "My Note",
        author: "Alice",
      });
    });

    it("parses array values", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\ntags:\n  - arch\n  - backend\n---\nbody");
      expect(svc.getParsed()).toMatchObject({ tags: ["arch", "backend"] });
    });

    it("parses boolean and number values", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\npublished: true\npriority: 3\n---\nbody");
      expect(svc.getParsed()).toMatchObject({ published: true, priority: 3 });
    });
  });

  describe("setField", () => {
    it("adds a new scalar field", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\ntitle: My Note\n---\nbody");
      svc.setField("author", "Bob");
      expect(svc.getParsed()).toMatchObject({
        title: "My Note",
        author: "Bob",
      });
    });

    it("updates an existing field without losing others", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\ntitle: Old\nauthor: Alice\n---\nbody");
      svc.setField("title", "New");
      expect(svc.getParsed()).toMatchObject({ title: "New", author: "Alice" });
    });

    it("sets an array field", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\ntitle: My Note\n---\nbody");
      svc.setField("tags", ["arch", "backend"]);
      expect(svc.getParsed()).toMatchObject({ tags: ["arch", "backend"] });
    });

    it("fires onChanged after setting a field", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\ntitle: My Note\n---\nbody");
      const cb = jest.fn();
      svc.onChanged(cb);
      svc.setField("author", "Bob");
      expect(cb).toHaveBeenCalledTimes(1);
      expect(cb).toHaveBeenCalledWith(svc.getRawYaml());
    });

    it("creates frontmatter if none exists", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("# No frontmatter");
      svc.setField("title", "My Note");
      expect(svc.getParsed()).toMatchObject({ title: "My Note" });
      expect(svc.getRawYaml()).not.toBeNull();
    });
  });

  describe("setAll", () => {
    it("replaces all frontmatter with valid YAML", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\ntitle: Old\n---\nbody");
      svc.setAll("title: New\nauthor: Alice");
      expect(svc.getParsed()).toMatchObject({ title: "New", author: "Alice" });
    });

    it("fires onChanged after setAll", () => {
      const svc = createFrontmatterService();
      const cb = jest.fn();
      svc.onChanged(cb);
      svc.setAll("title: New");
      expect(cb).toHaveBeenCalledTimes(1);
    });

    it("rejects invalid YAML without mutating state", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\ntitle: Good\n---\nbody");
      const cb = jest.fn();
      svc.onChanged(cb);
      svc.setAll("title: [unclosed");
      expect(svc.getParsed()).toMatchObject({ title: "Good" });
      expect(cb).not.toHaveBeenCalled();
    });

    it("sets raw to null for empty string", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\ntitle: Old\n---\nbody");
      svc.setAll("");
      expect(svc.getRawYaml()).toBeNull();
    });
  });

  describe("deleteField", () => {
    it("removes the key from the YAML and keeps the others", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument(
        "---\ntitle: Doc\nicon: ph:acorn\nstatus: draft\n---\nbody",
      );
      svc.deleteField("icon");
      expect(svc.getRawYaml()).toBe("title: Doc\nstatus: draft");
    });

    it("removes case variants of the key (the properties pane reads keys case-insensitively)", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\ntitle: Doc\nIcon: rocket\n---\nbody");
      svc.deleteField("icon");
      expect(svc.getRawYaml()).toBe("title: Doc");
    });

    it("drops the frontmatter block when the last key is removed", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\nicon: rocket\n---\nbody");
      const cb = jest.fn();
      svc.onChanged(cb);
      svc.deleteField("icon");
      expect(svc.getRawYaml()).toBeNull();
      expect(cb).toHaveBeenCalledWith(null);
    });

    it("fires onChanged once with the new YAML", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\ntitle: Doc\nicon: rocket\n---\nbody");
      const cb = jest.fn();
      svc.onChanged(cb);
      svc.deleteField("icon");
      expect(cb).toHaveBeenCalledTimes(1);
      expect(cb).toHaveBeenCalledWith("title: Doc");
    });

    it("is a silent no-op when the key is absent", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\ntitle: Doc # keep comment\n---\nbody");
      const cb = jest.fn();
      svc.onChanged(cb);
      svc.deleteField("icon");
      expect(cb).not.toHaveBeenCalled();
      expect(svc.getRawYaml()).toBe("title: Doc # keep comment");
    });
  });

  describe("applyFrontmatterPropertyChange", () => {
    it("sets the field for a value change", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\nicon: rocket\n---\nbody");
      applyFrontmatterPropertyChange(svc, { key: "icon", value: "ph:acorn" });
      // js-yaml leaves `set:name` ids unquoted.
      expect(svc.getRawYaml()).toBe("icon: ph:acorn");
    });

    it("deletes the field for a remove request", () => {
      const svc = createFrontmatterService();
      svc.loadFromDocument("---\ntitle: Doc\nicon: rocket\n---\nbody");
      applyFrontmatterPropertyChange(svc, { key: "icon", remove: true });
      expect(svc.getRawYaml()).toBe("title: Doc");
    });
  });

  describe("onChanged unsubscribe", () => {
    it("stops firing after unsubscribe", () => {
      const svc = createFrontmatterService();
      const cb = jest.fn();
      const unsub = svc.onChanged(cb);
      svc.setField("a", "1");
      expect(cb).toHaveBeenCalledTimes(1);
      unsub();
      svc.setField("b", "2");
      expect(cb).toHaveBeenCalledTimes(1);
    });
  });
});
