import {
  formatMDXAdmonition,
  formatMDXBadge,
  formatMDXLink,
  formatMDXPermalink,
  mdxDeclaration,
} from "../../../src/fumadocs";

describe("mdxDeclaration", () => {
  test("imports Fumadocs Callout and MUI Chip", () => {
    expect(mdxDeclaration).toContain("fumadocs-ui/components/callout");
    expect(mdxDeclaration).toContain("@mui/material/Chip");
  });
});

describe("formatMDXBadge", () => {
  test("renders MUI Chip for default classname", () => {
    const result = formatMDXBadge({ text: "Required", classname: "required" });
    expect(result).toContain('<Chip color="info"');
    expect(result).toContain('label="Required"');
  });

  test("renders warning color for DEPRECATED classname", () => {
    const result = formatMDXBadge({
      text: "Deprecated",
      classname: "DEPRECATED",
    });
    expect(result).toContain('color="warning"');
  });
});

describe("formatMDXAdmonition", () => {
  test("renders Fumadocs Callout for non-warning types", () => {
    const result = formatMDXAdmonition(
      { text: "body", title: "My Title", type: "note" },
      null,
    );
    expect(result).toContain('<Callout type="info"');
    expect(result).toContain('title="My Title"');
    expect(result).toContain("body");
  });

  test("maps warning type to warn", () => {
    const result = formatMDXAdmonition(
      { text: "body", title: "Watch out", type: "warning" },
      null,
    );
    expect(result).toContain('<Callout type="warn"');
  });
});

describe("formatMDXLink", () => {
  test("returns the link unchanged, without file extension", () => {
    expect(formatMDXLink({ text: "Type", url: "/schema/type" })).toEqual({
      text: "Type",
      url: "/schema/type",
    });
  });
});

describe("formatMDXPermalink", () => {
  test("renders permalink with proper formatting", () => {
    expect(formatMDXPermalink("foo")).toBe("[#foo]");
  });
});
