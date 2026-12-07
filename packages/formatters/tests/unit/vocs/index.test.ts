import {
  formatMDXAdmonition,
  formatMDXBadge,
  formatMDXBullet,
  formatMDXFrontmatter,
  formatMDXLink,
  formatMDXNameEntity,
  formatMDXTitle,
  mdxDeclaration,
} from "../../../src/vocs/index";

describe("mdxDeclaration", () => {
  test("defines Bullet component", () => {
    expect(mdxDeclaration).toContain("export const Bullet");
  });
});

describe("formatMDXBadge", () => {
  test("renders MUI Chip for default classname", () => {
    const result = formatMDXBadge({ text: "Required", classname: "required" });
    expect(result).toMatch(":badge[Required]");
  });

  test("renders caution color for DEPRECATED classname", () => {
    const result = formatMDXBadge({
      text: "Deprecated",
      classname: "DEPRECATED",
    });
    expect(result).toMatch(":badge[Deprecated]{warning}");
  });
});

describe("formatMDXAdmonition", () => {
  test("renders Vocs callout syntax for non-warning types", () => {
    const result = formatMDXAdmonition(
      { text: "body", title: "My Title", type: "note" },
      null,
    );
    expect(result).toContain(":::info[My Title]body:::");
  });

  test("renders warning callout for warning type", () => {
    const result = formatMDXAdmonition(
      { text: "body", title: "Heads up", type: "warning" },
      null,
    );
    expect(result).toContain(":::warning[Heads up]body:::");
  });
});

describe("formatMDXBullet", () => {
  test("renders Bullet JSX component", () => {
    expect(formatMDXBullet("item")).toBe("<Bullet/>item");
  });

  test("renders Bullet component with empty default", () => {
    expect(formatMDXBullet()).toBe("<Bullet/>");
  });
});

describe("formatMDXFrontmatter", () => {
  test("does not add a title heading to the front matter", () => {
    // the visible title is printed by formatMDXTitle
    const result = formatMDXFrontmatter(undefined, [
      "id: media",
      "title: Media",
    ]);
    expect(result).toBe("---\nid: media\ntitle: Media\n---");
  });
});

describe("formatMDXTitle", () => {
  test("renders the page title as a visible H1 heading", () => {
    // Vocs only uses the front matter title for the document <title>
    expect(formatMDXTitle("Media")).toBe("# Media");
  });
});

describe("formatMDXLink", () => {
  test("appends .mdx extension", () => {
    expect(formatMDXLink({ text: "Type", url: "/schema/type" })).toEqual({
      text: "Type",
      url: "/schema/type.mdx",
    });
  });
});

describe("formatMDXNameEntity", () => {
  test("renders JSX span with parent and child code elements", () => {
    const result = formatMDXNameEntity("field", "Query");
    expect(result).toContain("Query");
    expect(result).toContain("field");
  });

  test("renders JSX span with only name when no parent", () => {
    const result = formatMDXNameEntity("field");
    expect(result).toContain("field");
    expect(result).not.toContain(".");
  });
});
