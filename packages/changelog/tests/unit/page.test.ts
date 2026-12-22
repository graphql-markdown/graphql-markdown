import { renderChangelogPage } from "../../src/page";
import type { ChangelogEntry } from "../../src/types";

const entries: ChangelogEntry[] = [
  {
    ref: "abc1234",
    date: "2026-01-01",
    label: "v1",
    changes: [
      { criticality: { level: "NON_BREAKING" }, message: "Type 'A' was added" },
    ],
  } as unknown as ChangelogEntry,
];

const formatterWith = (block: string) => {
  return { formatMDXFrontmatter: vi.fn().mockReturnValue(block) };
};

describe("renderChangelogPage()", () => {
  test("returns the bare page without a formatter", () => {
    const page = renderChangelogPage(entries);

    expect(page).toMatch(/^# Schema changes/);
  });

  test("prepends the front matter block and keeps the page heading", () => {
    const formatter = formatterWith("---\ntitle: Changelog\n---");
    const page = renderChangelogPage(entries, { formatter });

    expect(page).toMatch(/^---\ntitle: Changelog\n---\n\n# Schema changes/);
    expect(formatter.formatMDXFrontmatter).toHaveBeenCalledWith(
      { sidebar_label: "Changelog", gqlmd_page: "changelog" },
      expect.arrayContaining([
        expect.stringContaining("title"),
        expect.stringContaining("sidebar_label"),
        expect.stringContaining("gqlmd_page: changelog"),
      ]),
    );
  });

  test("replaces the page heading when the front matter is a visible title", () => {
    const page = renderChangelogPage(entries, {
      formatter: formatterWith("# Changelog"),
    });

    expect(page).toMatch(/^# Changelog\n/);
    expect(page).not.toContain("# Schema changes");
  });

  test("replaces the page heading when the block ends with a title heading", () => {
    const page = renderChangelogPage(entries, {
      formatter: formatterWith("---\ntitle: Changelog\n---\n\n# Changelog"),
    });

    expect(page).toContain("# Changelog");
    expect(page).not.toContain("# Schema changes");
  });

  test("links the entities named in the messages through the resolver", () => {
    const page = renderChangelogPage(
      [
        {
          ref: "abc1234",
          date: "2026-01-01",
          changes: [
            {
              criticality: { level: "SAFE" },
              message: "Type 'A' was added",
            },
          ],
        } as unknown as ChangelogEntry,
      ],
      {
        resolveLink: (name) => {
          return name === "A" ? "/types/a" : undefined;
        },
      },
    );

    expect(page).toContain("[A](/types/a)");
  });

  test("does not take a YAML comment in the front matter for a title", () => {
    const page = renderChangelogPage(entries, {
      formatter: formatterWith("---\n# a comment\ntitle: Changelog\n---"),
    });

    expect(page).toContain("# Schema changes");
  });

  test("omits the front matter when it is disabled", () => {
    const formatter = formatterWith("---\ntitle: Changelog\n---");
    const page = renderChangelogPage(entries, {
      formatter,
      frontMatter: false,
    });

    expect(formatter.formatMDXFrontmatter).not.toHaveBeenCalled();
    expect(page).toMatch(/^# Schema changes/);
  });

  test("omits the front matter when the formatter has none or returns nothing", () => {
    expect(renderChangelogPage(entries, { formatter: {} })).toMatch(
      /^# Schema changes/,
    );
    expect(
      renderChangelogPage(entries, { formatter: formatterWith("") }),
    ).toMatch(/^# Schema changes/);
  });
});
