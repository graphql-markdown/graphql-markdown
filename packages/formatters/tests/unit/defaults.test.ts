import type { AdmonitionType, Badge, TypeLink } from "@graphql-markdown/types";

import {
  formatMDXAdmonition,
  formatMDXBadge,
  formatMDXBullet,
  formatMDXDetails,
  formatMDXFrontmatter,
  formatMDXLink,
  formatMDXNameEntity,
  formatMDXSpecifiedByLink,
} from "../../src/defaults";

describe("formatMDXAdmonition", () => {
  test("renders the text as a Markdown paragraph between blank lines", () => {
    const result = formatMDXAdmonition(
      {
        type: "warning",
        title: "DEPRECATED",
        text: "Replaced by the [`ProjectStatus`](/x) enum.",
      },
      undefined,
    );

    expect(result).toContain(
      "</legend>\n\nReplaced by the [`ProjectStatus`](/x) enum.\n\n</fieldset>",
    );
    expect(result).not.toContain("<span>Replaced");
  });
});

describe("formatMDXAdmonition markup", () => {
  test("formats an admonition with type and title", () => {
    const admonition: AdmonitionType = {
      text: "This is important",
      title: "Note",
      type: "info",
    };
    const result = formatMDXAdmonition(admonition, undefined);

    expect(result).toContain("gqlmd-mdx-admonition-fieldset");
    expect(result).toContain("gqlmd-mdx-admonition-legend-type-info");
    expect(result).toContain("INFO Note");
    expect(result).toContain("This is important");
  });

  test("formats an admonition with custom icon", () => {
    const admonition: AdmonitionType = {
      text: "Warning message",
      title: "Warning",
      type: "warning",
      icon: "⚠️",
    };
    const result = formatMDXAdmonition(admonition, undefined);

    expect(result).toContain("⚠️ Warning");
    expect(result).toContain("gqlmd-mdx-admonition-legend-type-warning");
  });
});

describe("formatMDXBadge", () => {
  test("formats a badge with text", () => {
    const badge: Badge = { text: "Required" };

    expect(formatMDXBadge(badge)).toBe(
      '<mark class="gqlmd-mdx-badge">Required</mark>',
    );
  });

  test("formats a badge with classname", () => {
    const badge: Badge = { text: "Deprecated", classname: "deprecated" };

    expect(formatMDXBadge(badge)).toBe(
      '<mark class="gqlmd-mdx-badge">Deprecated</mark>',
    );
  });
});

describe("formatMDXBullet", () => {
  test("formats a bullet without text", () => {
    expect(formatMDXBullet()).toBe(
      '<span class="gqlmd-mdx-bullet">&nbsp;●&nbsp;</span>',
    );
  });

  test("formats a bullet with text", () => {
    expect(formatMDXBullet("item")).toBe(
      '<span class="gqlmd-mdx-bullet">&nbsp;●&nbsp;</span>item',
    );
  });
});

describe("formatMDXDetails", () => {
  test("formats a details element", () => {
    const result = formatMDXDetails({ dataOpen: "show", dataClose: "hide" });

    expect(result).toContain("gqlmd-mdx-details");
    expect(result).toContain("gqlmd-mdx-details-summary");
    expect(result).toContain("SHOW");
    expect(result).toContain("<em>hide</em>");
  });

  test("includes a \\r delimiter between open and close parts", () => {
    const result = formatMDXDetails({ dataOpen: "show", dataClose: "hide" });
    const parts = result.split("\r");

    expect(parts).toHaveLength(2);
    expect(parts[0]).toContain("</summary>");
    expect(parts[1]).toContain("</details>");
  });
});

describe("formatMDXFrontmatter", () => {
  test("returns empty string when formatted is undefined", () => {
    expect(formatMDXFrontmatter(undefined, undefined)).toBe("");
  });

  test("returns empty string when formatted is null", () => {
    expect(formatMDXFrontmatter(undefined, null)).toBe("");
  });

  test("formats frontmatter with content", () => {
    const result = formatMDXFrontmatter(undefined, [
      "title: Test",
      "id: test-id",
    ]);

    expect(result).toContain("---");
    expect(result).toContain("title: Test");
    expect(result).toContain("id: test-id");
  });
});

describe("formatMDXLink", () => {
  test("returns the link unchanged", () => {
    const link: TypeLink = { text: "MyType", url: "/types/mytype" };

    expect(formatMDXLink(link)).toEqual(link);
  });
});

describe("formatMDXNameEntity", () => {
  const nameOnly =
    '<span class="gqlmd-mdx-entity"><code class="gqlmd-mdx-entity-name">fieldName</code></span>';

  test("formats a name entity without parent type", () => {
    expect(formatMDXNameEntity("fieldName")).toBe(nameOnly);
  });

  test("formats a name entity with parent type", () => {
    expect(formatMDXNameEntity("fieldName", "ParentType")).toBe(
      '<span class="gqlmd-mdx-entity"><code class="gqlmd-mdx-entity-parent">ParentType</code>.<code class="gqlmd-mdx-entity-name">fieldName</code></span>',
    );
  });

  test("formats a name entity with undefined parent type", () => {
    expect(formatMDXNameEntity("fieldName", undefined)).toBe(nameOnly);
  });
});

describe("formatMDXSpecifiedByLink", () => {
  test("formats a specified by link", () => {
    const result = formatMDXSpecifiedByLink("https://example.com/spec");

    expect(result).toContain("gqlmd-mdx-specifiedby");
    expect(result).toContain("gqlmd-mdx-specifiedby-link");
    expect(result).toContain('href="https://example.com/spec"');
    expect(result).toContain('title="Specified by https://example.com/spec"');
    expect(result).toContain("Specification");
  });
});
