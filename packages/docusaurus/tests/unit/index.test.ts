import type { LoadContext } from "@docusaurus/types";

import pluginGraphQLDocGenerator from "../../src/index";

vi.mock("@graphql-markdown/cli", () => {
  return {
    getGraphQLMarkdownCli: vi.fn(() => {
      return {
        name: () => {
          return "graphql-to-doc";
        },
      };
    }),
  };
});
import { getGraphQLMarkdownCli } from "@graphql-markdown/cli";

vi.mock("@graphql-markdown/logger", () => {
  return {
    __esModule: true,
    default: vi.fn(),
  };
});
import Logger from "@graphql-markdown/logger";

describe("pluginGraphQLDocGenerator", () => {
  const mockCli = {
    addCommand: vi.fn(),
  } as any;

  const mockOptions = {
    someOtherOption: "value",
    docOptions: { frontMatter: { draft: true } },
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("calls Logger with LOGGER_MODULE", async () => {
    await pluginGraphQLDocGenerator({} as LoadContext, mockOptions);
    expect(Logger).toHaveBeenCalledWith("@docusaurus/logger");
  });

  test("returns a plugin object with the correct name", async () => {
    const plugin = await pluginGraphQLDocGenerator(
      {} as LoadContext,
      mockOptions,
    );
    expect(plugin.name).toBe("docusaurus-graphql-doc-generator");
  });

  describe("extendCli", () => {
    test("adds a command to the CLI", async () => {
      const plugin = await pluginGraphQLDocGenerator(
        {} as LoadContext,
        mockOptions,
      );
      plugin.extendCli!(mockCli);
      expect(mockCli.addCommand).toHaveBeenCalled();
      expect(getGraphQLMarkdownCli).toHaveBeenCalledWith(
        expect.objectContaining({
          docOptions: {
            frontMatter: { draft: true },
            generatorFrameworkName: "docusaurus",
            generatorFrameworkVersion: expect.any(String),
          },
        }),
        "@docusaurus/logger",
        "@graphql-markdown/docusaurus/mdx",
        expect.objectContaining({ trigger: "docusaurus" }),
      );
    });

    test("passes the site config path as a watch path", async () => {
      const siteConfigPath = "/site/docusaurus.config.ts";
      const plugin = await pluginGraphQLDocGenerator(
        { siteConfigPath } as LoadContext,
        mockOptions,
      );
      plugin.extendCli!(mockCli);
      expect(getGraphQLMarkdownCli).toHaveBeenCalledWith(
        expect.anything(),
        "@docusaurus/logger",
        "@graphql-markdown/docusaurus/mdx",
        { trigger: "docusaurus", watchPaths: [siteConfigPath] },
      );
    });

    test("passes no watch path when the site config path is missing", async () => {
      const plugin = await pluginGraphQLDocGenerator(
        {} as LoadContext,
        mockOptions,
      );
      plugin.extendCli!(mockCli);
      expect(getGraphQLMarkdownCli).toHaveBeenCalledWith(
        expect.anything(),
        "@docusaurus/logger",
        "@graphql-markdown/docusaurus/mdx",
        { trigger: "docusaurus", watchPaths: [] },
      );
    });

    test("passes categorySort through docOptions", async () => {
      const optionsWithCategorySort = {
        docOptions: {
          frontMatter: { draft: true },
          categorySort: "natural" as const,
        },
      };
      const plugin = await pluginGraphQLDocGenerator(
        {} as LoadContext,
        optionsWithCategorySort,
      );
      plugin.extendCli!(mockCli);
      expect(getGraphQLMarkdownCli).toHaveBeenCalledWith(
        expect.objectContaining({
          docOptions: {
            categorySort: "natural",
            frontMatter: { draft: true },
            generatorFrameworkName: "docusaurus",
            generatorFrameworkVersion: expect.any(String),
          },
        }),
        "@docusaurus/logger",
        "@graphql-markdown/docusaurus/mdx",
        expect.objectContaining({ trigger: "docusaurus" }),
      );
    });

    test("passes sectionHeaderId through docOptions", async () => {
      const optionsWithSectionHeaderId = {
        docOptions: {
          frontMatter: { draft: true },
          sectionHeaderId: false,
        },
      };
      const plugin = await pluginGraphQLDocGenerator(
        {} as LoadContext,
        optionsWithSectionHeaderId,
      );
      plugin.extendCli!(mockCli);
      expect(getGraphQLMarkdownCli).toHaveBeenCalledWith(
        expect.objectContaining({
          docOptions: {
            frontMatter: { draft: true },
            generatorFrameworkName: "docusaurus",
            generatorFrameworkVersion: expect.any(String),
            sectionHeaderId: false,
          },
        }),
        "@docusaurus/logger",
        "@graphql-markdown/docusaurus/mdx",
        expect.objectContaining({ trigger: "docusaurus" }),
      );
    });

    test("throws when the CLI command is not commander-compatible", async () => {
      vi.mocked(getGraphQLMarkdownCli).mockReturnValueOnce({} as never);

      const plugin = await pluginGraphQLDocGenerator(
        {} as LoadContext,
        mockOptions,
      );

      expect(() => {
        plugin.extendCli!(mockCli);
      }).toThrow(
        "GraphQL-Markdown CLI command is not compatible with Docusaurus commander interface.",
      );
    });
  });
});
