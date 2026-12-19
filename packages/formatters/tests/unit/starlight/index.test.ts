import {
  formatMDXAdmonition,
  formatMDXBadge,
  formatMDXLink,
  mdxDeclaration,
  mdxExtension,
} from "../../../src/starlight";

describe("mdxDeclaration", () => {
  test("imports Starlight Aside and Badge components", () => {
    expect(mdxDeclaration).toContain("@astrojs/starlight/components");
    expect(mdxDeclaration).toContain("Aside");
    expect(mdxDeclaration).toContain("Badge");
  });
});

describe("mdxExtension", () => {
  test("uses .mdx extension", () => {
    expect(mdxExtension).toBe(".mdx");
  });
});

describe("formatMDXBadge", () => {
  test("renders default variant", () => {
    const result = formatMDXBadge({ text: "Required", classname: "required" });
    expect(result).toContain('<Badge variant="default"');
    expect(result).toContain('text="Required"');
  });

  test("renders caution variant for DEPRECATED classname", () => {
    const result = formatMDXBadge({
      text: "Deprecated",
      classname: "DEPRECATED",
    });
    expect(result).toContain('variant="caution"');
  });
});

describe("formatMDXAdmonition", () => {
  test("renders Aside note for non-warning types", () => {
    const result = formatMDXAdmonition(
      { text: "body", title: "Info", type: "note" },
      null,
    );
    expect(result).toContain('<Aside type="note"');
    expect(result).toContain('title="Info"');
    expect(result).toContain("body");
  });

  test("maps warning type to caution", () => {
    const result = formatMDXAdmonition(
      { text: "body", title: "Watch out", type: "warning" },
      null,
    );
    expect(result).toContain('<Aside type="caution"');
  });
});

describe("formatMDXLink", () => {
  test("returns link unchanged", () => {
    expect(formatMDXLink({ text: "Type", url: "/schema/type" })).toEqual({
      text: "Type",
      url: "/schema/type",
    });
  });
});
