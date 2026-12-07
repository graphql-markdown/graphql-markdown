import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  transformRenderedPage,
  formatMDXAdmonition,
  formatMDXBadge,
  formatMDXDetails,
  formatMDXLink,
  mdxExtension,
} from "../../../src/mdx";

describe("formatMDXBadge", () => {
  test("renders a plain HTML mark element", () => {
    expect(formatMDXBadge({ text: "Required" })).toBe(
      '<mark class="gqlmd-mdx-badge">Required</mark>',
    );
  });
});

describe("formatMDXAdmonition", () => {
  test("renders a blockquote with the title as bold label", () => {
    const result = formatMDXAdmonition(
      { text: "body", title: "My Title", type: "note" },
      null,
    );
    expect(result).toContain("> **My Title**");
    expect(result).toContain("> body");
  });

  test("ends with a blank line so following text is not absorbed", () => {
    const result = formatMDXAdmonition(
      { text: "body", title: "T", type: "note" },
      null,
    );
    expect(result.endsWith("> body\n\n")).toBe(true);
  });

  test("falls back to the uppercase type when title is blank", () => {
    const result = formatMDXAdmonition(
      { text: "body", title: "  ", type: "warning" },
      null,
    );
    expect(result).toContain("> **WARNING**");
  });
});

describe("formatMDXDetails", () => {
  test("renders a details element split by \\r", () => {
    const result = formatMDXDetails({ dataOpen: "Open", dataClose: "Close" });
    const parts = result.split("\r");
    expect(parts).toHaveLength(2);
    expect(parts[0]).toContain("<details>");
    expect(parts[0]).toContain("<summary>Open</summary>");
    expect(parts[1]).toContain("<em>Close</em>");
    expect(parts[1]).toContain("</details>");
  });
});

describe("formatMDXLink", () => {
  test("appends .mdx to extensionless absolute paths", () => {
    expect(formatMDXLink({ text: "Type", url: "/schema/type" })).toEqual({
      text: "Type",
      url: "/schema/type.mdx",
    });
  });

  test("leaves links with an extension unchanged", () => {
    const link = { text: "Type", url: "/schema/type.mdx" };
    expect(formatMDXLink(link)).toEqual(link);
  });

  test("returns link unchanged when URL is null", () => {
    const link = { text: "Type", url: null };
    expect(formatMDXLink(link)).toEqual(link);
  });
});

describe("mdxExtension", () => {
  test("is .mdx", () => {
    expect(mdxExtension).toBe(".mdx");
  });
});

describe("transformRenderedPage", () => {
  test("rewrites absolute internal links to relative .mdx paths", () => {
    const filePath = "/workspace/docs/graphql/types/objects/country.mdx";

    const result = transformRenderedPage(
      "# Country\n\n[ID!](/graphql/types/scalars/id.mdx#field) scalar\n",
      { baseURL: "graphql", filePath, outputDir: "/workspace/docs/graphql" },
    );

    expect(result).not.toContain("](/graphql/");
    expect(result).toContain("](../scalars/id.mdx#field)");
  });

  test("uses linkRoot to rewrite links under a root baseURL", () => {
    const outputDir = mkdtempSync(join(tmpdir(), "mdx-hook-root-"));
    const filePath = join(outputDir, "types", "objects", "country.mdx");
    mkdirSync(join(outputDir, "types", "objects"), { recursive: true });

    const result = transformRenderedPage(
      "[ID](/docs/types/scalars/id) and [Auth](/guides/auth)\n",
      { baseURL: ".", filePath, linkRoot: "/docs", outputDir },
    );

    expect(result).toContain("](../scalars/id.mdx)");
    expect(result).toContain("](/guides/auth)");
  });
});
