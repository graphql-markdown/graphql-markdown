import { log, LogLevel } from "@graphql-markdown/logger";

import { createSectionIndexHook } from "../../../src/output";
import {
  afterRenderFilesHook,
  beforeGenerateIndexMetafileHook,
  createMDXFormatter,
  formatMDXAdmonition,
  formatMDXFrontmatter,
  formatMDXLink,
  mdxExtension,
} from "../../../src/zola";

vi.mock("@graphql-markdown/logger", () => {
  return { log: vi.fn(), LogLevel: { warn: "warn" } };
});

describe("formatMDXFrontmatter", () => {
  test("returns empty string for empty input", () => {
    expect(formatMDXFrontmatter(undefined, null)).toBe("");
    expect(formatMDXFrontmatter(undefined, [])).toBe("");
  });

  test("keeps Zola keys on top and moves others under extra", () => {
    const result = formatMDXFrontmatter(undefined, [
      "title: Test",
      "id: test-id",
      "weight: 2",
      "sidebar_label: Foo",
    ]);
    expect(result).toBe(
      [
        "---",
        "title: Test",
        "weight: 2",
        "extra:",
        "  id: test-id",
        "  sidebar_label: Foo",
        "---",
        "",
        "# Test",
      ].join("\n"),
    );
  });

  test("omits extra when all keys are Zola keys", () => {
    const result = formatMDXFrontmatter(undefined, ["title: T"]);
    expect(result).not.toContain("extra:");
  });

  test("renders heading after front matter", () => {
    expect(formatMDXFrontmatter(undefined, ["title: 'My Title'"])).toContain(
      "\n\n# My Title",
    );
  });

  test("keeps indented continuation lines with their key", () => {
    const result = formatMDXFrontmatter(undefined, [
      "title: T",
      "tags:",
      "  - a",
    ]);
    expect(result).toContain("extra:\n  tags:\n    - a");
  });

  test("falls back to props", () => {
    const result = formatMDXFrontmatter({ title: "P", id: "x" }, null);
    expect(result).toContain("title:");
    expect(result).toContain("extra:");
  });

  test("no heading without a title", () => {
    expect(formatMDXFrontmatter(undefined, ["id: x"])).not.toContain("#");
  });
});

describe("formatMDXLink", () => {
  test.each([
    ["/api/types/foo", "@/api/types/foo.md"],
    ["/api/types/foo.md", "@/api/types/foo.md"],
    ["/api/types/foo#bar", "@/api/types/foo.md#bar"],
    ["/api/types/foo.md#bar", "@/api/types/foo.md#bar"],
    ["@/api/foo.md", "@/api/foo.md"],
    ["https://example.com/a", "https://example.com/a"],
    ["//cdn.example.com/a", "//cdn.example.com/a"],
    ["#anchor", "#anchor"],
    ["mailto:a@b.c", "mailto:a@b.c"],
  ])("%s -> %s", (url, expected) => {
    expect(formatMDXLink({ text: "t", url })).toEqual({
      text: "t",
      url: expected,
    });
  });
});

describe("formatMDXAdmonition", () => {
  test("renders blockquote with bold title", () => {
    const result = formatMDXAdmonition(
      { text: "body", title: "My Title", type: "note" },
      null,
    );
    expect(result).toContain("> **My Title**\n> body");
    expect(result).not.toContain("[!");
  });

  test("renders without title", () => {
    const result = formatMDXAdmonition(
      { text: "body", title: "", type: "warning" },
      null,
    );
    expect(result).toContain("> body");
    expect(result).not.toContain("**");
  });
});

describe("beforeGenerateIndexMetafileHook", () => {
  test("writes _index.md through the output adapter", async () => {
    const outputAdapter = {
      writeFile: vi.fn(),
      readFile: vi.fn(),
      mkdir: vi.fn(),
    };
    await beforeGenerateIndexMetafileHook({
      data: { dirPath: "/out/api", category: "my-types", outputAdapter },
    } as never);

    expect(outputAdapter.writeFile).toHaveBeenCalledTimes(1);
    const [path, content] = outputAdapter.writeFile.mock.calls[0];
    expect(path).toBe("/out/api/_index.md");
    expect(content).toBe(
      '---\ntitle: "My Types"\nsort_by: "title"\n---\n\n# My Types\n\n',
    );
    expect(content).not.toContain("bookCollapseSection");
  });
});

describe("afterRenderFilesHook", () => {
  const outputDir = "/site/content/graphql";
  const indexPath = `${outputDir}/_index.md`;

  const run = async (
    baseURL: string,
    existing: Record<string, string> = {},
    dir: string = outputDir,
  ): Promise<Record<string, string>> => {
    const files: Record<string, string> = { ...existing };
    const outputAdapter = {
      writeFile: vi.fn(async (path: string, content: string) => {
        files[path] = content;
      }),
      readFile: vi.fn(async (path: string) => {
        return files[path];
      }),
      ensureDir: vi.fn(),
    };
    await afterRenderFilesHook({
      data: { baseURL, outputDir: dir, outputAdapter, pages: [] },
    } as never);
    return files;
  };

  beforeEach(() => {
    vi.mocked(log).mockClear();
  });

  test.each([
    ["graphql", "Graphql"],
    ["docs/my-api/", "My Api"],
  ])("writes the missing _index.md titled after %s", async (baseURL, title) => {
    await expect(run(baseURL)).resolves.toEqual({
      [indexPath]: `---\ntitle: "${title}"\nsort_by: "title"\n---\n\n# ${title}\n\n`,
    });
  });

  test("is idempotent", async () => {
    const first = await run("graphql");
    await expect(run("graphql", first)).resolves.toEqual(first);
  });

  test.each(["mine", ""])(
    "leaves an existing _index.md (%j) untouched",
    async (content) => {
      await expect(run("graphql", { [indexPath]: content })).resolves.toEqual({
        [indexPath]: content,
      });
    },
  );

  test.each(["", "/", "."])(
    "writes nothing at the content root (baseURL %j)",
    async (baseURL) => {
      await expect(run(baseURL)).resolves.toEqual({});
    },
  );

  describe.each([
    ["a sibling page", `${outputDir}.md`],
    ["an index.md page", `${outputDir}/index.md`],
  ])("with %s", (_name, page) => {
    test.each([outputDir, `${outputDir}/`])(
      "warns instead of writing _index.md (outputDir %j)",
      async (dir) => {
        const existing = { [page]: "page" };

        await expect(run("graphql/", existing, dir)).resolves.toEqual(existing);
        expect(log).toHaveBeenCalledExactlyOnceWith(
          expect.stringContaining(`"${page}"`),
          LogLevel.warn,
        );
      },
    );

    test("stays silent when _index.md exists", async () => {
      const existing = { [page]: "page", [indexPath]: "mine" };

      await expect(run("graphql", existing)).resolves.toEqual(existing);
      expect(log).not.toHaveBeenCalled();
    });
  });
});

describe("createSectionIndexHook", () => {
  test("writes the file name given with the front matter lines given", async () => {
    const outputAdapter = {
      writeFile: vi.fn(),
      readFile: vi.fn(),
      mkdir: vi.fn(),
    };
    const hook = createSectionIndexHook("_index.md", (label) => {
      return [`alias: "${label}"`];
    });
    await hook({
      data: { dirPath: "/out/api", category: "my-types", outputAdapter },
    } as never);

    expect(outputAdapter.writeFile).toHaveBeenCalledTimes(1);
    const [path, content] = outputAdapter.writeFile.mock.calls[0];
    expect(path).toBe("/out/api/_index.md");
    expect(content).toBe(
      '---\ntitle: "My Types"\nalias: "My Types"\n---\n\n# My Types\n\n',
    );
  });
});

describe("createMDXFormatter", () => {
  test("returns all formatter functions", () => {
    const formatter = createMDXFormatter();
    for (const name of [
      "formatMDXBadge",
      "formatMDXAdmonition",
      "formatMDXBullet",
      "formatMDXDetails",
      "formatMDXFrontmatter",
      "formatMDXLink",
      "formatMDXNameEntity",
      "formatMDXPermalink",
      "formatMDXSpecifiedByLink",
    ]) {
      expect(formatter).toHaveProperty(name);
    }
  });

  test("mdxExtension is .md", () => {
    expect(mdxExtension).toBe(".md");
  });
});
