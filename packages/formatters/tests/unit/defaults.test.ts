import type { AdmonitionType, Badge, TypeLink } from "@graphql-markdown/types";

import {
  formatMDXAdmonition,
  formatMDXBadge,
  formatMDXBullet,
  formatMDXDetails,
  formatMDXEscapedPermalink,
  formatMDXFrontmatter,
  formatMDXFrontmatterTitleOnly,
  formatMDXLink,
  formatMDXNameEntity,
  formatMDXPermalink,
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
  const details = formatMDXDetails({ dataOpen: "Show", dataClose: "Hide" });

  test("formats a details element", () => {
    expect(details).toBe(
      '\n\n<details class="gqlmd-mdx-details">\n<summary class="gqlmd-mdx-details-summary"><span class="gqlmd-mdx-details-summary-open">SHOW</span></summary>\n\n\r\n\n<em>Hide</em>\n</details>\n\n',
    );
  });

  test("includes a \\r delimiter between open and close parts", () => {
    const parts = details.split("\r");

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

  test("wraps the lines with --- delimiters", () => {
    expect(
      formatMDXFrontmatter(undefined, ["title: Test", "id: test-id"]),
    ).toBe("---\ntitle: Test\nid: test-id\n---");
  });
});

describe("formatMDXFrontmatterTitleOnly", () => {
  test("renders the title as a heading", () => {
    expect(formatMDXFrontmatterTitleOnly(["title: T"])).toBe("# T");
  });

  test("appends an end-of-line when requested", () => {
    expect(formatMDXFrontmatterTitleOnly(["title: T"], true)).toBe("# T\n");
  });

  test("returns empty string without a title", () => {
    expect(formatMDXFrontmatterTitleOnly(["id: x"])).toBe("");
    expect(formatMDXFrontmatterTitleOnly(null)).toBe("");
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
    expect(formatMDXSpecifiedByLink("https://example.com/spec")).toBe(
      '<span class="gqlmd-mdx-specifiedby">Specification<a class="gqlmd-mdx-specifiedby-link" target="_blank" href="https://example.com/spec" title="Specified by https://example.com/spec">⎘</a></span>',
    );
  });

  test("escapes HTML attribute characters in the URL", () => {
    expect(formatMDXSpecifiedByLink('https://a.b/?q="x"&y=1')).toBe(
      '<span class="gqlmd-mdx-specifiedby">Specification<a class="gqlmd-mdx-specifiedby-link" target="_blank" href="https://a.b/?q=&quot;x&quot;&amp;y=1" title="Specified by https://a.b/?q=&quot;x&quot;&amp;y=1">⎘</a></span>',
    );
  });

  test("encodes an injected URL so it cannot break out of the attributes", () => {
    const result = formatMDXSpecifiedByLink(
      'https://example.com/spec"/>{globalThis.P=1}<img src=x onerror="alert(1)',
    );

    expect(result).toBe(
      '<span class="gqlmd-mdx-specifiedby">Specification<a class="gqlmd-mdx-specifiedby-link" target="_blank" href="https://example.com/spec&quot;/&gt;&#123;globalThis.P=1&#125;&lt;img src=x onerror=&quot;alert(1)" title="Specified by https://example.com/spec&quot;/&gt;&#123;globalThis.P=1&#125;&lt;img src=x onerror=&quot;alert(1)">⎘</a></span>',
    );
  });
});

describe("formatMDXPermalink", () => {
  test("formats the classic {#id} syntax", () => {
    expect(formatMDXPermalink("foo")).toBe("{#foo}");
  });
});

describe("formatMDXEscapedPermalink", () => {
  test("escapes the braces to stay valid MDX", () => {
    expect(formatMDXEscapedPermalink("foo")).toBe(String.raw`\{#foo\}`);
  });
});
