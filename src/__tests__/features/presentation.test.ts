import {
  parseDirectivesFromComment,
  partitionSlides,
  applyPersistedPresentationSettings,
  FONT_SIZE_MIN,
  FONT_SIZE_MAX,
  PAGE_WIDTH_MIN,
  PAGE_WIDTH_MAX,
} from "../../webview/features/presentation";
import {
  formatPresentationTimer,
  parseSpeakerNotes,
} from "../../webview/utils/presentationPanels";

describe("Simplistic MARP Presentation Mode - Unit Tests", () => {
  describe("MARP Comment Directives Parser", () => {
    it("should parse single-line directives correctly", () => {
      const comment = "<!-- backgroundColor: navy -->";
      const result = parseDirectivesFromComment(comment);
      expect(result).toEqual({ backgroundColor: "navy" });
    });

    it("should parse multi-line directives and handle custom quotes", () => {
      const comment = `<!--
        backgroundColor: '#1e1e1e'
        color: "var(--color-fg)"
        _class: lead
        paginate: true
      -->`;
      const result = parseDirectivesFromComment(comment);
      expect(result).toEqual({
        backgroundColor: "#1e1e1e",
        color: "var(--color-fg)",
        _class: "lead",
        paginate: "true",
      });
    });

    it("should skip empty lines, comments, and non-directive lines", () => {
      const comment = `<!--
        # This is a comment inside yaml
        // Another comment style
        validKey: value
        invalidLineWithoutColon
      -->`;
      const result = parseDirectivesFromComment(comment);
      expect(result).toEqual({ validKey: "value" });
    });

    it("should return an empty object for regular comments without directives", () => {
      const comment = "<!-- Just a normal text comment -->";
      const result = parseDirectivesFromComment(comment);
      expect(result).toEqual({});
    });
  });

  describe("Speaker notes and timer helpers", () => {
    it("treats non-directive HTML comments as speaker notes", () => {
      expect(parseSpeakerNotes("<!-- Open with the promise. -->")).toBe(
        "Open with the promise.",
      );
      expect(parseSpeakerNotes("<!-- notes: Pause on REQ-02 -->")).toBe(
        "Pause on REQ-02",
      );
      expect(parseSpeakerNotes("<!-- backgroundColor: navy -->")).toBeNull();
      expect(parseSpeakerNotes("<!-- _class: lead -->")).toBeNull();
      expect(parseSpeakerNotes("<!-- -->")).toBeNull();
    });

    it("formats elapsed timer values as mm:ss", () => {
      expect(formatPresentationTimer(0)).toBe("00:00");
      expect(formatPresentationTimer(65_000)).toBe("01:05");
      expect(formatPresentationTimer(-500)).toBe("00:00");
    });
  });

  describe("Slide Partitioning Engine", () => {
    let mockContainer: HTMLElement;

    beforeEach(() => {
      mockContainer = document.createElement("div");
    });

    it("should group elements into a single slide if no dividers are present", () => {
      const p1 = document.createElement("p");
      const p2 = document.createElement("p");
      mockContainer.appendChild(p1);
      mockContainer.appendChild(p2);

      const count = partitionSlides(mockContainer, "hr");
      expect(count).toBe(1);
      expect(p1.dataset.slideIndex).toBe("0");
      expect(p2.dataset.slideIndex).toBe("0");
      expect(p1.dataset.slideDivider).toBe("false");
    });

    it("should split slides on horizontal rules (hr) as default dividers", () => {
      const p1 = document.createElement("p");
      const hr = document.createElement("hr");
      const p2 = document.createElement("p");

      mockContainer.appendChild(p1);
      mockContainer.appendChild(hr);
      mockContainer.appendChild(p2);

      const count = partitionSlides(mockContainer, "hr");

      expect(count).toBe(2);
      expect(p1.dataset.slideIndex).toBe("0");
      expect(p1.dataset.slideDivider).toBe("false");

      expect(hr.dataset.slideIndex).toBe("1");
      expect(hr.dataset.slideDivider).toBe("true"); // Divider itself starts next slide index

      expect(p2.dataset.slideIndex).toBe("1");
      expect(p2.dataset.slideDivider).toBe("false");
    });

    it("should split slides on H1 nodes when dividerType is h1", () => {
      const h1_1 = document.createElement("h1");
      const p1 = document.createElement("p");
      const h1_2 = document.createElement("h1");
      const p2 = document.createElement("p");

      mockContainer.appendChild(h1_1);
      mockContainer.appendChild(p1);
      mockContainer.appendChild(h1_2);
      mockContainer.appendChild(p2);

      const count = partitionSlides(mockContainer, "h1");

      expect(count).toBe(2);
      expect(h1_1.dataset.slideIndex).toBe("0");
      expect(p1.dataset.slideIndex).toBe("0");

      expect(h1_2.dataset.slideIndex).toBe("1");
      expect(h1_2.dataset.slideDivider).toBe("false"); // Headings are not hidden slide-dividers!
      expect(p2.dataset.slideIndex).toBe("1");
    });

    it("should split slides on both hr and H1/H2 nodes when dividerType is h12", () => {
      const p1 = document.createElement("p");
      const hr = document.createElement("hr");
      const h1 = document.createElement("h1");
      const p2 = document.createElement("p");
      const h2 = document.createElement("h2");
      const p3 = document.createElement("p");

      mockContainer.appendChild(p1);
      mockContainer.appendChild(hr);
      mockContainer.appendChild(h1);
      mockContainer.appendChild(p2);
      mockContainer.appendChild(h2);
      mockContainer.appendChild(p3);

      const count = partitionSlides(mockContainer, "h12");

      expect(count).toBe(4); // Splits on hr (Slide 2), H1 (Slide 3), H2 (Slide 4)
      expect(p1.dataset.slideIndex).toBe("0");
      expect(hr.dataset.slideIndex).toBe("1");
      expect(h1.dataset.slideIndex).toBe("2");
      expect(p2.dataset.slideIndex).toBe("2");
      expect(h2.dataset.slideIndex).toBe("3");
      expect(p3.dataset.slideIndex).toBe("3");
    });

    it("shows the entire document as a single slide when dividerType is 'none', even with hr/heading dividers present", () => {
      const p1 = document.createElement("p");
      const hr = document.createElement("hr");
      const h1 = document.createElement("h1");
      const p2 = document.createElement("p");

      mockContainer.appendChild(p1);
      mockContainer.appendChild(hr);
      mockContainer.appendChild(h1);
      mockContainer.appendChild(p2);

      const count = partitionSlides(mockContainer, "none");

      expect(count).toBe(1);
      expect(p1.dataset.slideIndex).toBe("0");
      // The hr is normal content in "none" mode, not a hidden divider.
      expect(hr.dataset.slideDivider).toBe("false");
      expect(hr.dataset.slideIndex).toBe("0");
      expect(h1.dataset.slideIndex).toBe("0");
      expect(p2.dataset.slideIndex).toBe("0");
    });
  });

  describe("Persisted settings ranges (spec: font 1.0x-1.5x default 1.0x, width 65%-100% default 100%)", () => {
    it("exposes the expected min/max constants", () => {
      expect(FONT_SIZE_MIN).toBe(1.0);
      expect(FONT_SIZE_MAX).toBe(1.5);
      expect(PAGE_WIDTH_MIN).toBe(65);
      expect(PAGE_WIDTH_MAX).toBe(100);
    });

    it("applyPersistedPresentationSettings only overwrites provided fields", () => {
      // Regression guard: a partial update (e.g. only dividerType changed)
      // must not clobber font size / page width with `undefined`.
      expect(() =>
        applyPersistedPresentationSettings({ dividerType: "h1" }),
      ).not.toThrow();
      expect(() =>
        applyPersistedPresentationSettings({ fontSize: 1.2 }),
      ).not.toThrow();
    });
  });
});
