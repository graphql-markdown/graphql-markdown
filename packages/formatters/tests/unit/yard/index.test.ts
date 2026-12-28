import { join } from "node:path";

import { log } from "@graphql-markdown/logger";

import {
  afterConfigBuildHook,
  afterRenderFilesHook,
  transformRenderedPage,
  createMDXFormatter,
  formatMDXAdmonition,
  formatMDXBadge,
  formatMDXBullet,
  formatMDXDetails,
  formatMDXFrontmatter,
  formatMDXLink,
  formatMDXNameEntity,
  formatMDXPermalink,
  formatMDXSpecifiedByLink,
  formatMDXTitle,
  mdxExtension,
  pageSection,
  toYardMarkdown,
  yardPageName,
} from "../../../src/yard";

vi.mock("@graphql-markdown/logger", () => {
  return {
    log: vi.fn(),
    LogLevel: { warn: "warn" },
  };
});

const createAdapter = (existing: Record<string, string> = {}) => {
  const files: Record<string, string> = { ...existing };
  return {
    files,
    adapter: {
      writeFile: vi.fn(async (path: string, content: string) => {
        files[path] = content;
      }),
      readFile: vi.fn(async (path: string) => {
        return files[path];
      }),
      ensureDir: vi.fn(async () => {
        return undefined;
      }),
    },
  };
};

describe("mdxExtension", () => {
  test("is .md", () => {
    expect(mdxExtension).toBe(".md");
  });
});

describe("formatMDXFrontmatter", () => {
  test("emits a @title metadata comment", () => {
    expect(formatMDXFrontmatter(null, ['id: "foo"', 'title: "My Title"'])).toBe(
      "<!--\n# @title My Title\n-->\n\n",
    );
  });

  test("returns an empty string without a title", () => {
    expect(formatMDXFrontmatter(null, ['id: "foo"'])).toBe("");
    expect(formatMDXFrontmatter(null, null)).toBe("");
  });
});

describe("formatMDXTitle", () => {
  test.each([
    ["User", '<h1 id="user-page">User</h1>'],
    ["ProjectEvent", '<h1 id="project-event-page">ProjectEvent</h1>'],
    ["search", '<h1 id="search-page">search</h1>'],
  ])("renders %s as an html heading with a -page id", (title, heading) => {
    expect(formatMDXTitle(title)).toBe(heading);
  });
});

describe("yardPageName", () => {
  test("uses the basename without extension", () => {
    expect(yardPageName("/a/b/user.md")).toBe("file.user.html");
    expect(yardPageName("a\\b\\user.mdx")).toBe("file.user.html");
    expect(yardPageName("user")).toBe("file.user.html");
  });
});

describe("formatMDXLink", () => {
  test("rewrites absolute links", () => {
    expect(
      formatMDXLink({ text: "User", url: "/graphql/types/objects/user" }),
    ).toEqual({ text: "User", url: "file.user.html" });
  });

  test("rewrites relative links and strips extensions", () => {
    expect(formatMDXLink({ text: "A", url: "../../objects/user.md" }).url).toBe(
      "file.user.html",
    );
    expect(formatMDXLink({ text: "A", url: "./user.mdx" }).url).toBe(
      "file.user.html",
    );
  });

  test("keeps anchors", () => {
    expect(formatMDXLink({ text: "A", url: "/a/user.md#fields" }).url).toBe(
      "file.user.html#fields",
    );
  });

  test("leaves external, anchor-only, yard and empty links alone", () => {
    for (const url of [
      "https://example.com/a",
      "//example.com/a",
      "mailto:a@b.c",
      "#top",
      "file.user.html",
    ]) {
      const link = { text: "A", url };
      expect(formatMDXLink(link)).toBe(link);
    }
    const empty = { text: "A", url: "" };
    expect(formatMDXLink(empty)).toBe(empty);
  });
});

describe("formatMDXBadge", () => {
  test("renders a note label", () => {
    expect(formatMDXBadge({ text: "readonly" })).toBe(
      '<span class="note title">readonly</span>',
    );
  });

  test("adds the deprecated class", () => {
    expect(formatMDXBadge({ text: "Deprecated" })).toBe(
      '<span class="note title deprecated">Deprecated</span>',
    );
  });
});

describe("formatMDXAdmonition", () => {
  const meta = null;

  test("deprecated title", () => {
    expect(
      formatMDXAdmonition(
        { text: " Use x. ", title: "Deprecated", type: "note" },
        meta,
      ),
    ).toBe(
      '\n\n<div class="note deprecated" markdown="1">\n\n**Deprecated.** Use x.\n\n</div>\n\n',
    );
  });

  test.each(["warning", "danger"])("%s is deprecated", (type) => {
    expect(formatMDXAdmonition({ text: "t", type } as never, meta)).toContain(
      'class="note deprecated"',
    );
  });

  test("caution is todo", () => {
    expect(
      formatMDXAdmonition({ text: "t", type: "caution" } as never, meta),
    ).toContain('class="note todo"');
  });

  test("note has no variant and falls back to the type label", () => {
    const out = formatMDXAdmonition({ text: "t", type: "note" }, meta);
    expect(out).toContain('<div class="note" markdown="1">');
    expect(out).toContain("**Note.** t");
  });

  test("uses a trimmed title as label", () => {
    expect(
      formatMDXAdmonition(
        { text: "t", title: " Heads up ", type: "note" },
        meta,
      ),
    ).toContain("**Heads up.** t");
  });
});

describe("toYardMarkdown", () => {
  test("converts fences with a language", () => {
    expect(toYardMarkdown("```graphql\ntype A\n```")).toBe(
      "~~~ graphql\ntype A\n~~~",
    );
  });

  test("converts fences without a language and keeps indentation", () => {
    expect(toYardMarkdown("  ```\nx\n  ```")).toBe("  ~~~\nx\n  ~~~");
  });

  test("uses a fence longer than the tilde runs inside the block", () => {
    expect(toYardMarkdown("```md\na\n~~~\n~~~~ x\nb\n```\n### c")).toBe(
      "~~~~~ md\na\n~~~\n~~~~ x\nb\n~~~~~\n## c",
    );
  });

  test("converts an unclosed backtick fence and leaves the rest as code", () => {
    expect(toYardMarkdown("```graphql\n### a")).toBe("~~~ graphql\n### a");
  });

  test("tracks existing ~~~ fences", () => {
    expect(toYardMarkdown("~~~ json\n### a\n~~~\n### b")).toBe(
      "~~~ json\n### a\n~~~\n## b",
    );
  });

  test("raises headings outside fences only", () => {
    expect(
      toYardMarkdown(
        "# T\n## S\n### Fields\n###### Deep\n```\n### x\n```\n#### y",
      ),
    ).toBe("# T\n## S\n## Fields\n##### Deep\n~~~\n### x\n~~~\n### y");
  });

  test("a different fence inside a fence does not close it", () => {
    expect(toYardMarkdown("````\n```\n### x\n````")).toBe(
      "~~~\n```\n### x\n~~~",
    );
  });

  test("leaves non-heading hashes alone", () => {
    expect(toYardMarkdown("###nospace\ntext")).toBe("###nospace\ntext");
  });
});

describe("transformRenderedPage", () => {
  test("converts the rendered page for kramdown", () => {
    expect(
      transformRenderedPage("### Fields\n```graphql\nx\n```", {
        baseURL: "graphql",
        filePath: "/out/graphql/a.md",
        outputDir: "/out/graphql",
      }),
    ).toBe("## Fields\n~~~ graphql\nx\n~~~");
  });
});

describe("afterRenderFilesHook", () => {
  const outputDir = join("/out", "graphql");
  const page = (category: string, name: string, path: string) => {
    return { category, name, filePath: join(outputDir, path) };
  };
  test("links the changelog page after the type sections", async () => {
    const { adapter, files } = createAdapter();
    await afterRenderFilesHook({
      data: {
        outputDir,
        outputAdapter: adapter,
        changelogPage: "SCHEMA_CHANGELOG.md",
        pages: [[page("Objects", "Alpha", "objects-alpha.md")]],
      },
    } as never);

    expect(files[join(outputDir, "index.md")]).toContain(
      [
        "## Objects",
        "",
        "- [`Alpha`](file.objects-alpha.html)",
        "",
        "[Changelog](file.SCHEMA_CHANGELOG.html)",
        "",
      ].join("\n"),
    );
  });

  test("lists no changelog when no changelog page was written", async () => {
    const { adapter, files } = createAdapter();
    await afterRenderFilesHook({
      data: { outputDir, outputAdapter: adapter, pages: [] },
    } as never);

    expect(files[join(outputDir, "index.md")]).not.toContain("Changelog");
  });

  test("writes index.md with ordered, sorted sections", async () => {
    const { adapter, files } = createAdapter();
    await afterRenderFilesHook({
      data: {
        outputDir,
        outputAdapter: adapter,
        pages: [
          [
            page("Objects", "Zed", "types/objects/zed.md"),
            page("Objects", "Alpha", "types/objects/alpha.md"),
          ],
          [page("Queries", "me", "operations/queries/me.md")],
          [page("Custom", "Thing", "types/custom/thing.md")],
          [page("Directives", "auth", "types/directives/auth.md")],
        ],
      },
    } as never);

    expect(files[join(outputDir, "index.md")]).toBe(
      [
        "<!--",
        "# @title GraphQL API Reference",
        "-->",
        "",
        "# GraphQL API Reference",
        "",
        "## Queries",
        "",
        "- [`me`](file.me.html)",
        "",
        "## Objects",
        "",
        "- [`Alpha`](file.alpha.html)",
        "- [`Zed`](file.zed.html)",
        "",
        "## Directives",
        "",
        "- [`auth`](file.auth.html)",
        "",
        "## Custom",
        "",
        "- [`Thing`](file.thing.html)",
        "",
      ].join("\n"),
    );
  });

  test("groups flat pages by the kind in their name", async () => {
    const { adapter, files } = createAdapter();
    await afterRenderFilesHook({
      data: {
        outputDir,
        outputAdapter: adapter,
        pages: [
          [
            // the renderer gives every flat page the category "schema"
            page("schema", "Folder", "objects-folder.md"),
            page("schema", "folder", "queries-folder.md"),
          ],
        ],
      },
    } as never);
    const index = files[join(outputDir, "index.md")];
    expect(index).toContain(
      "## Queries\n\n- [`folder`](file.queries-folder.html)",
    );
    expect(index).toContain(
      "## Objects\n\n- [`Folder`](file.objects-folder.html)",
    );
    expect(index).not.toContain("## schema");
    expect(index.indexOf("## Queries")).toBeLessThan(
      index.indexOf("## Objects"),
    );
  });

  test("ignores non-object pages", async () => {
    const { adapter, files } = createAdapter();
    await afterRenderFilesHook({
      data: { outputDir, outputAdapter: adapter, pages: [[null]] },
    } as never);
    expect(files[join(outputDir, "index.md")]).toContain(
      "# GraphQL API Reference",
    );
  });
});

describe("createMDXFormatter", () => {
  test("returns every format function", () => {
    const formatter = createMDXFormatter();
    expect(formatter).toEqual({
      formatMDXBadge,
      formatMDXAdmonition,
      formatMDXBullet,
      formatMDXDetails,
      formatMDXFrontmatter,
      formatMDXLink,
      formatMDXNameEntity,
      formatMDXPermalink,
      formatMDXSpecifiedByLink,
      formatMDXTitle,
      transformRenderedPage,
    });
  });
});

describe("pageSection", () => {
  test("keeps a known category", () => {
    expect(pageSection("Objects", "/out/types/objects/user.md")).toBe(
      "Objects",
    );
  });

  test("reads the kind from a flat page name", () => {
    expect(pageSection("schema", "/out/queries-search.md")).toBe("Queries");
    expect(pageSection("schema", "/out/inputs-create-input.md")).toBe("Inputs");
  });

  test("falls back to the category", () => {
    expect(pageSection("schema", "/out/custom.md")).toBe("schema");
  });
});

describe("afterConfigBuildHook", () => {
  beforeEach(() => {
    vi.mocked(log).mockClear();
  });

  test("switches the default hierarchy to flat silently, keeping other print options", () => {
    const config = {
      printTypeOptions: { hierarchy: { api: {} }, codeSection: false },
    };
    afterConfigBuildHook({ data: { config } });
    expect(config.printTypeOptions).toEqual({
      hierarchy: { flat: {} },
      codeSection: false,
    });
    expect(log).not.toHaveBeenCalled();
  });

  test("warns when another hierarchy was configured", () => {
    const config = {
      printTypeOptions: { hierarchy: { entity: { User: ["posts"] } } },
    };
    afterConfigBuildHook({ data: { config } });
    expect(config.printTypeOptions).toEqual({ hierarchy: { flat: {} } });
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('printTypeOptions.hierarchy "entity" is ignored'),
      "warn",
    );
  });

  test("does not warn when flat is already set", () => {
    const config = { printTypeOptions: { hierarchy: { flat: {} } } };
    afterConfigBuildHook({ data: { config } });
    expect(log).not.toHaveBeenCalled();
  });

  test("sets print options when there are none", () => {
    const config: { printTypeOptions?: Record<string, unknown> } = {};
    afterConfigBuildHook({ data: { config } });
    expect(config.printTypeOptions).toEqual({ hierarchy: { flat: {} } });
    expect(log).not.toHaveBeenCalled();
  });
});
