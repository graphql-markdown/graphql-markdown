import { describe, it, expect } from "vitest";
import {
  normalizeSearchText,
  stripShikiCss,
  toSinglePageSearchSections,
  withSearchGroupIds,
} from "../../app/utils/search-sections";

const section = (over: Record<string, unknown> = {}) => {
  return {
    id: "/api-reference/queries-projects",
    title: "projects {#queries-projects}",
    titles: ["Queries {#q}"],
    level: 1,
    content: "List projects",
    ...over,
  } as never as Parameters<typeof toSinglePageSearchSections>[0][number];
};

describe("stripShikiCss", () => {
  it("removes repeated shiki rules and collapses whitespace", () => {
    const css =
      "html .light .shiki span {color: var(--shiki-light);}  html .shiki span {color: var(--shiki-default);}";
    expect(stripShikiCss(`Before ${css} ${css} after`)).toBe("Before after");
  });

  it("leaves other content alone", () => {
    expect(stripShikiCss("a   b\n c")).toBe("a b c");
  });

  it("stops on an unterminated rule", () => {
    expect(stripShikiCss("x .shiki span {color")).toBe("x .shiki span {color");
  });
});

describe("toSinglePageSearchSections", () => {
  it("points sections at the entry anchor in flat mode", () => {
    const [top, deep] = toSinglePageSearchSections(
      [
        section(),
        section({
          id: "/api-reference/directives-deprecated#arguments",
          level: 2,
        }),
      ],
      true,
    );
    expect(top!.id).toBe("#queries-projects");
    expect(deep!.id).toBe("#directives-deprecated");
    expect(top!.title).toBe("projects");
    expect(top!.titles).toEqual(["Queries"]);
    expect(deep!.level).toBe(2);
  });

  it("points sections at the entry's own page away from the single page", () => {
    const [file] = toSinglePageSearchSections(
      [section({ id: "/api-reference/objects-user#fields" })],
      true,
      { isOnSinglePage: false },
    );
    expect(file!.id).toBe("/api-reference/objects-user");
  });

  it("keeps the standalone changelog page's ids in flat mode", () => {
    const id = "/api-reference/schema_changelog#2026-12-01";
    for (const isOnSinglePage of [true, false]) {
      const [file] = toSinglePageSearchSections([section({ id })], true, {
        isOnSinglePage,
        changelogPath: "/api-reference/schema_changelog",
      });
      expect(file!.id).toBe(id);
    }
  });

  it("keeps ids outside flat mode but still cleans", () => {
    const [file] = toSinglePageSearchSections([section()], false);
    expect(file!.id).toBe("/api-reference/queries-projects");
    expect(file!.title).toBe("projects");
  });
});

describe("withSearchGroupIds", () => {
  it("gives pathless branches a path", () => {
    const [group] = withSearchGroupIds([
      { title: "Queries & Mutations", children: [{ title: "a", path: "/a" }] },
    ]);
    expect(group!.path).toBe("search-group-0");
  });

  it("gives two groups with equal titles different paths", () => {
    const [first, second] = withSearchGroupIds([
      { title: "Guide", children: [{ title: "a", path: "/a" }] },
      { title: "Guide", children: [{ title: "b", path: "/b" }] },
    ]);
    expect(first!.path).toBe("search-group-0");
    expect(second!.path).toBe("search-group-1");
  });

  it("keeps a page titled like a category in its own group", () => {
    const page = { title: "Types", path: "/api-reference/types-page" };
    const [category, group] = withSearchGroupIds([
      { title: "Types", children: [{ title: "User", path: "/user" }] },
      page,
    ]);
    expect(group!.path).not.toBe(category!.path);
    expect(group).toMatchObject({ children: [page] });
  });

  it("gives each of several top-level pages its own group", () => {
    const guide = { title: "Guide", path: "/api-reference/guide" };
    const changelog = {
      title: "Changelog",
      path: "/api-reference/schema_changelog",
    };
    const groups = withSearchGroupIds([
      { title: "Types", children: [{ title: "User", path: "/user" }] },
      guide,
      changelog,
    ]);
    expect(groups.slice(1)).toEqual([
      { title: "Guide", path: "search-group-1", children: [guide] },
      { title: "Changelog", path: "search-group-2", children: [changelog] },
    ]);
  });

  it("leaves top-level pages unwrapped when there is no branch", () => {
    const pages = [
      { title: "Guide", path: "/guide" },
      { title: "Changelog", path: "/schema_changelog" },
    ];
    expect(withSearchGroupIds(pages)).toEqual(pages);
  });

  it("leaves leaves and nodes with a path untouched", () => {
    const leaf = { title: "Leaf", path: "/leaf" };
    const withPath = { title: "Keep", path: "/keep", children: [] };
    const [a, b] = withSearchGroupIds([leaf, withPath]);
    expect(a).toEqual(leaf);
    expect(b).toEqual(withPath);
    expect("path" in a!).toBe(true);
  });

  it("wraps a top-level page in its own group next to branches", () => {
    // Nuxt UI only lists a top-level node's children once any node has some,
    // so a bare page (the changelog) would have no search results.
    const changelog = {
      title: "Changelog",
      path: "/api-reference/schema_changelog",
    };
    const [, group] = withSearchGroupIds([
      { title: "Types", children: [{ title: "User", path: "/user" }] },
      changelog,
    ]);
    expect(group).toEqual({
      title: "Changelog",
      path: "search-group-1",
      children: [changelog],
    });
  });

  it("does not mutate the input", () => {
    const input = [{ title: "Group", children: [] as unknown[] }];
    const out = withSearchGroupIds(input);
    expect(input[0]).not.toHaveProperty("path");
    expect(out[0]).not.toBe(input[0]);
    expect(out[0]!.path).toBe("search-group-0");
  });
});

describe("normalizeSearchText", () => {
  it("removes characters Nuxt UI escapes into multi-char entities", () => {
    expect(normalizeSearchText(`{ "a": 'b' } & <c>`)).toBe(
      "{ a: \u2019b\u2019 } + \u2039c\u203A",
    );
  });

  it("is applied to title, titles and content", () => {
    const [out] = toSinglePageSearchSections(
      [section({ title: `"T" {#t}`, titles: [`It's`], content: `a & "b"` })],
      false,
    );
    expect(out!.title).toBe("T");
    expect(out!.titles).toEqual(["It\u2019s"]);
    expect(out!.content).toBe("a + b");
  });
});
