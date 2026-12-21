/* eslint-disable @typescript-eslint/no-base-to-string */
import path, { join } from "node:path";

import { vol } from "memfs";

// Vitest does not auto-load `__mocks__`, so the union file system mock (real
// fixtures for reads + memfs for writes) is wired up explicitly.
vi.mock("fs", async () => {
  const unionFs = (await import("../__mocks__/fs")).default;
  return {
    ...(unionFs as unknown as Record<string, unknown>),
    default: unionFs,
  };
});

vi.mock("node:fs/promises", () => {
  // Return the memfs vol promises directly
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { vol: fsVol } = require("memfs");
  return fsVol.promises;
});

import type {
  ClassName,
  ConfigPrintTypeOptions,
  DirectiveName,
  GeneratorOptions,
  MDXString,
  PackageName,
} from "@graphql-markdown/types";

vi.mock("@graphql-markdown/printer-legacy");
import { Printer } from "@graphql-markdown/printer-legacy";

vi.mock("@graphql-markdown/diff");
import * as diff from "@graphql-markdown/diff";

// Virtual module: `mdx-parser-mock` does not exist on disk, the factory is the
// whole module. `default` is declared explicitly (as undefined) because Vitest
// throws on reading an export a mock factory did not declare, and the generator
// probes `module.default` to detect ESM default exports.
vi.mock("mdx-parser-mock", () => {
  return {
    default: undefined,
    generateIndexMetafile: (dirPath: string, category: string): string => {
      return path.join(dirPath, category).toLocaleLowerCase();
    },
  };
});

import { generateDocFromSchema } from "../../src/generator";
import {
  DEFAULT_OPTIONS,
  DeprecatedOption,
  DiffMethod,
  TypeHierarchy,
} from "../../src/config";
import { resetEvents } from "../../src/events/emitter";

describe("renderer", () => {
  beforeEach(() => {
    // silent console
    vi.spyOn(globalThis.console, "info").mockImplementation(() => {});
    vi.spyOn(globalThis.console, "error").mockImplementation(() => {});

    vi.spyOn(Printer, "printType").mockImplementation((value) => {
      return value as MDXString;
    });

    vol.fromJSON({
      "/output": null,
      "/temp_test": null,
      "/assets/generated.md": "Dummy homepage for tweet.graphql",
    });
  });

  afterEach(() => {
    vol.reset();
    vi.restoreAllMocks();
    vi.resetAllMocks();
    resetEvents();
  });

  describe("generateDocFromSchema()", () => {
    const GROUPING_BASE = {
      baseURL: "graphql",
      schemaLocation: join(
        __dirname,
        "../__data__/schema_with_grouping.graphql",
      ),
      diffMethod: DiffMethod.NONE,
      groupByDirective: {
        directive: "doc" as DirectiveName,
        field: "category",
        fallback: "misc",
      },
      homepageLocation: "/assets/generated.md",
      linkRoot: "docs",
      loaders: {
        ["GraphQLFileLoader" as ClassName]:
          "@graphql-tools/graphql-file-loader" as PackageName,
      },
      formatter: "mdx-parser-mock" as PackageName,
      metatags: [],
      onlyDocDirective: [],
      prettify: false,
      skipDocDirective: [],
    } satisfies Partial<GeneratorOptions>;

    test("generates Markdown document structure from GraphQL schema", async () => {
      expect.assertions(1);

      const config: GeneratorOptions = {
        baseURL: "graphql",
        diffMethod: DiffMethod.NONE,
        docOptions: {},
        homepageLocation: "/assets/generated.md",
        linkRoot: "docs",
        loaders: {
          ["GraphQLFileLoader" as ClassName]:
            "@graphql-tools/graphql-file-loader" as PackageName,
        },
        metatags: [],
        formatter: "mdx-parser-mock" as PackageName,
        onlyDocDirective: [],
        outputDir: "/output",
        prettify: false,
        printer: "@graphql-markdown/printer-legacy" as PackageName,
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          deprecated: DeprecatedOption.DEFAULT,
          hierarchy: TypeHierarchy.ENTITY,
        },
        schemaLocation: join(__dirname, "../__data__/tweet.graphql"),
        skipDocDirective: [],
        tmpDir: "/temp",
      };

      await generateDocFromSchema(config);

      expect(vol.toJSON(config.outputDir, undefined, true)).toMatchSnapshot();
    });

    test("documents types from every schema source of a list", async () => {
      expect.assertions(2);

      const config: GeneratorOptions = {
        baseURL: "graphql",
        diffMethod: DiffMethod.NONE,
        docOptions: {},
        homepageLocation: "/assets/generated.md",
        linkRoot: "docs",
        loaders: {
          ["GraphQLFileLoader" as ClassName]:
            "@graphql-tools/graphql-file-loader" as PackageName,
        },
        metatags: [],
        formatter: "mdx-parser-mock" as PackageName,
        onlyDocDirective: [],
        outputDir: "/output",
        prettify: false,
        printer: "@graphql-markdown/printer-legacy" as PackageName,
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          deprecated: DeprecatedOption.DEFAULT,
          hierarchy: TypeHierarchy.ENTITY,
        },
        // `Greeting` is only defined in the second file.
        schemaLocation: [
          join(__dirname, "../__data__/split/query.graphql"),
          join(__dirname, "../__data__/split/greeting.graphql"),
        ],
        skipDocDirective: [],
        tmpDir: "/temp",
      };

      await generateDocFromSchema(config);

      const files = Object.keys(vol.toJSON(config.outputDir, undefined, true));
      expect(
        files.some((file) => {
          return /greeting/i.test(file);
        }),
      ).toBe(true);
      expect(
        files.some((file) => {
          return /hello/i.test(file);
        }),
      ).toBe(true);
    });

    test("skips generation when called twice with an unchanged schema", async () => {
      expect.assertions(4);

      const logSpy = vi.spyOn(console, "info");

      const config: GeneratorOptions = {
        baseURL: "graphql",
        diffMethod: { module: "@graphql-markdown/diff", method: "SCHEMA-HASH" },
        docOptions: {},
        homepageLocation: "/assets/generated.md",
        linkRoot: "docs",
        loaders: {
          ["GraphQLFileLoader" as ClassName]:
            "@graphql-tools/graphql-file-loader" as PackageName,
        },
        formatter: "mdx-parser-mock" as PackageName,
        metatags: [],
        onlyDocDirective: [],
        outputDir: "/output",
        prettify: false,
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          deprecated: DeprecatedOption.DEFAULT,
          hierarchy: TypeHierarchy.ENTITY,
        } as Required<ConfigPrintTypeOptions>,
        schemaLocation: join(__dirname, "../__data__/tweet.graphql"),
        skipDocDirective: [],
        tmpDir: "/temp",
      };

      vi.spyOn(diff, "checkSchemaChanges").mockResolvedValue(false);

      // no documentation yet: generated even though the schema is unchanged
      const first = await generateDocFromSchema(config);
      const files = vol.toJSON(config.outputDir, undefined, true);

      // documentation exists: skipped, nothing rewritten
      const second = await generateDocFromSchema(config);

      expect(first.skipped).toBe(false);
      expect(second).toMatchObject({ skipped: true, pages: 0 });
      expect(vol.toJSON(config.outputDir, undefined, true)).toStrictEqual(
        files,
      );
      expect(logSpy).toHaveBeenCalledWith(
        `No changes detected in schema "${String(config.schemaLocation)}": documentation not regenerated. Use --force to regenerate.`,
      );
    });

    test("Markdown document structure from GraphQL schema is correct when using grouping", async () => {
      expect.assertions(3);

      const config: GeneratorOptions = {
        ...GROUPING_BASE,
        docOptions: {},
        outputDir: "/output",
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          deprecated: DeprecatedOption.DEFAULT,
          hierarchy: TypeHierarchy.ENTITY,
        },
        tmpDir: "/temp",
      };

      await generateDocFromSchema(config);

      expect(vol.toJSON(config.outputDir, undefined, true)).toMatchSnapshot();
      expect(vol.toJSON(config.tmpDir, undefined, true)).toMatchSnapshot();
      expect(
        Object.keys(vol.toJSON(config.outputDir, undefined, true)).some(
          (pathName) => {
            return pathName.endsWith("grade/objects/analytics-query.mdx");
          },
        ),
      ).toBe(false);
    });

    test("Markdown document structure from GraphQL schema is correct when using api hierarchy", async () => {
      expect.assertions(2);

      const config: GeneratorOptions = {
        ...GROUPING_BASE,
        docOptions: {},
        groupByDirective: undefined,
        outputDir: "/output",
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          hierarchy: { [TypeHierarchy.API]: {} },
        },
        tmpDir: "/temp",
      };

      await generateDocFromSchema(config);

      expect(vol.toJSON(config.outputDir, undefined, true)).toMatchSnapshot();
      expect(vol.toJSON(config.tmpDir, undefined, true)).toMatchSnapshot();
    });

    test("generates nested query namespace pages under operations hierarchy", async () => {
      expect.assertions(4);

      const config: GeneratorOptions = {
        baseURL: "graphql",
        schemaLocation: join(
          __dirname,
          "../__data__/schema_nested_query_namespace.graphql",
        ),
        diffMethod: DiffMethod.NONE,
        docOptions: {},
        homepageLocation: "/assets/generated.md",
        linkRoot: "docs",
        loaders: {
          ["GraphQLFileLoader" as ClassName]:
            "@graphql-tools/graphql-file-loader" as PackageName,
        },
        formatter: "mdx-parser-mock" as PackageName,
        metatags: [],
        onlyDocDirective: [],
        outputDir: "/output-nested-namespace",
        prettify: false,
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          hierarchy: { [TypeHierarchy.API]: {} },
        },
        skipDocDirective: [],
        tmpDir: "/temp-nested-namespace",
      };

      await generateDocFromSchema(config);

      const outputJson = vol.toJSON(config.outputDir, undefined, true);
      const allPaths = Object.keys(outputJson);

      expect(
        allPaths.some((pathName) => {
          return pathName.endsWith(
            "operations/queries/analytics/aggregate-tournaments.mdx",
          );
        }),
      ).toBe(true);
      expect(
        allPaths.some((pathName) => {
          return pathName.endsWith(
            "operations/queries/analytics/top-players.mdx",
          );
        }),
      ).toBe(true);
      expect(
        allPaths.some((pathName) => {
          return pathName.includes("operations/queries/analytics");
        }),
      ).toBe(true);
      expect(
        allPaths.some((pathName) => {
          return pathName.endsWith("operations/queries/analytics.mdx");
        }),
      ).toBe(false);
    });

    test("Markdown document structure from GraphQL schema is correct when using flat hierarchy", async () => {
      expect.assertions(2);

      const config: GeneratorOptions = {
        ...GROUPING_BASE,
        docOptions: {},
        formatter: undefined,
        groupByDirective: undefined,
        outputDir: "/output",
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          hierarchy: { [TypeHierarchy.FLAT]: {} },
        },
        tmpDir: "/temp",
      };

      await generateDocFromSchema(config);

      expect(vol.toJSON(config.outputDir, undefined, true)).toMatchSnapshot();
      expect(vol.toJSON(config.tmpDir, undefined, true)).toMatchSnapshot();
    });

    test("categorySort automatically prefixes folders when enabled (with grouping)", async () => {
      expect.assertions(1);

      const config: GeneratorOptions = {
        ...GROUPING_BASE,
        docOptions: {
          categorySort: "natural",
        },
        outputDir: "/output-prefix",
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          deprecated: DeprecatedOption.DEFAULT,
          hierarchy: TypeHierarchy.ENTITY,
        },
        tmpDir: "/temp-prefix",
      };

      await generateDocFromSchema(config);

      const outputJson = vol.toJSON(config.outputDir, undefined, true);

      // Verify that folder names are prefixed with numbers
      // Look for patterns like "01-", "02-", etc. in folder paths
      const allPaths = Object.keys(outputJson);
      const prefixedFolders = allPaths.filter((p) => {
        return /\/\d{2}-[a-z]/.test(p);
      });

      // Should have at least some folders with numeric prefixes when categorySort is enabled
      expect(prefixedFolders.length).toBeGreaterThan(0);
    });

    test("categorySort automatically prefixes folders when enabled (with API hierarchy)", async () => {
      const config: GeneratorOptions = {
        ...GROUPING_BASE,
        docOptions: {
          categorySort: "natural",
        },
        outputDir: "/output-api-prefix",
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          deprecated: DeprecatedOption.DEFAULT,
          hierarchy: { [TypeHierarchy.API]: {} },
        },
        tmpDir: "/temp-api-prefix",
      };

      await generateDocFromSchema(config);

      const outputJson = vol.toJSON(config.outputDir, undefined, true);
      const allPaths = Object.keys(outputJson);

      // With API hierarchy + grouping and categorySort:
      // - Custom groups at root: "01-course", "02-grade", "03-misc"
      // - API groups nested: "01-operations", "02-types", etc.
      // - Entity categories nested further: "02-directives", "04-queries", etc.

      // Check for custom group folders at root
      const customGroupFolders = allPaths.filter((p) => {
        return /^\d{2}-(course|grade|misc)\//.test(p);
      });

      // Check for API group folders (should be nested, not at root)
      const apiGroupFoldersAtRoot = allPaths.filter((p) => {
        return /^\d{2}-(operations|types)\//.test(p);
      });

      // API groups should be NESTED under custom groups, not at root
      expect(apiGroupFoldersAtRoot.length).toBe(0);

      // Should have custom groups at root when using grouping
      expect(customGroupFolders.length).toBeGreaterThan(0);

      // Check for nested API groups under custom groups
      const nestedApiGroups = allPaths.filter((p) => {
        return /^\d{2}-(course|grade|misc)\/\d{2}-(operations|types)\//.test(p);
      });
      expect(nestedApiGroups.length).toBeGreaterThan(0);
    });

    test("categorySort creates correctly prefixed directory structure with grouping and entity hierarchy", async () => {
      expect.assertions(5);

      const config: GeneratorOptions = {
        ...GROUPING_BASE,
        docOptions: {
          categorySort: "natural",
        },
        outputDir: "/output-strict-test",
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          deprecated: DeprecatedOption.GROUP,
          hierarchy: TypeHierarchy.ENTITY,
        },
        tmpDir: "/temp-strict-test",
      };

      await generateDocFromSchema(config);

      const outputJson = vol.toJSON(config.outputDir, undefined, true);
      const allPaths = Object.keys(outputJson);

      // Custom groups (course, grade, misc) should be at ROOT level with prefixes
      // Pattern: 01-course/, 02-grade/, 03-misc/ (note: no leading /)
      const customGroupsWithPrefix = allPaths.filter((p) => {
        return /^\d{2}-(course|grade|misc)(\/|$)/.test(p);
      });
      expect(customGroupsWithPrefix.length).toBeGreaterThan(0);

      // Entity type folders (objects, scalars, enums, etc.) should be WITHIN custom groups
      // and should have prefixes when they exist
      // Pattern: 01-course/01-objects/, 01-course/02-scalars/, etc.
      const entityFoldersWithinCustomGroups = allPaths.filter((p) => {
        return /^\d{2}-(course|grade|misc)\/\d{2}-[a-z]+\//.test(p);
      });
      expect(entityFoldersWithinCustomGroups.length).toBeGreaterThan(0);

      // Verify that deprecated folder exists and is prefixed at root
      const deprecatedFolders = allPaths.filter((p) => {
        return /^\d{2}-deprecated(\/|$)/.test(p);
      });
      expect(deprecatedFolders.length).toBeGreaterThan(0);

      // Ensure NO unprefixed custom group folders exist at root
      // (they should all be prefixed)
      const unprefixedCustomGroups = allPaths.filter((p) => {
        return /^(course|grade|misc)(\/|$)/.test(p);
      });
      expect(unprefixedCustomGroups.length).toBe(0);

      // Ensure NO unprefixed entity type folders exist within custom groups
      const unprefixedEntityFolders = allPaths.filter((p) => {
        return /^\d{2}-(course|grade|misc)\/[a-z]+\//.test(p);
      });
      expect(unprefixedEntityFolders.length).toBe(0);
    });

    test("backward compatibility: directories are NOT prefixed when categorySort is not set", async () => {
      expect.assertions(3);

      const config: GeneratorOptions = {
        ...GROUPING_BASE,
        docOptions: {
          // categorySort is NOT set - no prefixes should be added
        },
        outputDir: "/output-backward-compat",
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          deprecated: DeprecatedOption.GROUP,
          hierarchy: TypeHierarchy.ENTITY,
        },
        tmpDir: "/temp-backward-compat",
      };

      await generateDocFromSchema(config);

      const outputJson = vol.toJSON(config.outputDir, undefined, true);
      const allPaths = Object.keys(outputJson);

      // Verify that custom groups are NOT prefixed (backward compatible behavior)
      // Should have folders like "course/", "grade/", "misc/" WITHOUT numeric prefixes
      const unprefixedCustomGroups = allPaths.filter((p) => {
        return /^(course|grade|misc)(\/|$)/.test(p);
      });
      expect(unprefixedCustomGroups.length).toBeGreaterThan(0);

      // Verify that entity type folders are NOT prefixed
      // Should have folders like "course/objects/", "course/queries/" WITHOUT numeric prefixes
      const unprefixedEntityFolders = allPaths.filter((p) => {
        return /^(course|grade|misc)\/[a-z]+\//.test(p);
      });
      expect(unprefixedEntityFolders.length).toBeGreaterThan(0);

      // Ensure NO prefixed folders exist
      const prefixedFolders = allPaths.filter((p) => {
        return /^\d{2}-/.test(p);
      });
      expect(prefixedFolders.length).toBe(0);
    });

    test("verifies prefixed directories are created at appropriate hierarchy levels", async () => {
      expect.assertions(2);

      const config: GeneratorOptions = {
        ...GROUPING_BASE,
        docOptions: {
          categorySort: "natural",
        },
        outputDir: "/output-category-files",
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          deprecated: DeprecatedOption.GROUP,
          hierarchy: TypeHierarchy.ENTITY,
        },
        tmpDir: "/temp-category-files",
      };

      await generateDocFromSchema(config);

      const outputJson = vol.toJSON(config.outputDir, undefined, true);
      const allPaths = Object.keys(outputJson);

      // Verify root-level prefixed directories exist (custom groups with prefixes)
      const rootPrefixedDirs = allPaths.filter((p) => {
        return /^\d{2}-(course|grade|misc)/.test(p);
      });
      expect(rootPrefixedDirs.length).toBeGreaterThan(0);

      // Verify entity-level prefixed directories exist within custom groups
      const entityPrefixedDirs = allPaths.filter((p) => {
        return /^\d{2}-(course|grade|misc)\/\d{2}-[a-z]+/.test(p);
      });
      expect(entityPrefixedDirs.length).toBeGreaterThan(0);
    });

    test("categorySort with flat hierarchy keeps folders at root level", async () => {
      expect.assertions(2);

      const config: GeneratorOptions = {
        ...GROUPING_BASE,
        docOptions: {
          categorySort: "natural",
        },
        outputDir: "/output-flat-prefix",
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          deprecated: DeprecatedOption.DEFAULT,
          hierarchy: TypeHierarchy.FLAT,
        },
        tmpDir: "/temp-flat-prefix",
      };

      await generateDocFromSchema(config);

      const outputJson = vol.toJSON(config.outputDir, undefined, true);
      const allPaths = Object.keys(outputJson);

      // With FLAT hierarchy, directories should be at root (no nesting)
      const nestedDirs = allPaths.filter((p) => {
        return /^\/[^/]+\/[^/]+\//.test(p);
      });
      expect(nestedDirs.length).toBe(0);

      // All files should be at root or one level deep
      const rootLevelFiles = allPaths.filter((p) => {
        return /^[^/]*$|^\/[^/]+$/.test(p);
      });
      expect(rootLevelFiles.length).toBeGreaterThan(0);
    });

    test("ensures consistent prefix numbering across directory hierarchy", async () => {
      expect.assertions(2);

      const config: GeneratorOptions = {
        ...GROUPING_BASE,
        docOptions: {
          categorySort: "natural",
        },
        outputDir: "/output-no-duplicate",
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          deprecated: DeprecatedOption.GROUP,
          hierarchy: TypeHierarchy.ENTITY,
        },
        tmpDir: "/temp-no-duplicate",
      };

      await generateDocFromSchema(config);

      const outputJson = vol.toJSON(config.outputDir, undefined, true);
      const allPaths = Object.keys(outputJson);

      // Collect all prefixes at root level
      const rootPrefixes = new Set<string>();
      for (const path of allPaths) {
        const match = /^(\d{2})-/.exec(path);
        if (match) {
          rootPrefixes.add(match[1]);
        }
      }

      // Verify prefixes are consistently formatted (2 digits)
      const prefixArray = Array.from(rootPrefixes);
      const validPrefixes = prefixArray.filter((p) => {
        return /^\d{2}$/.test(p);
      });
      expect(validPrefixes.length).toBe(prefixArray.length);

      // Verify we have multiple prefixes showing hierarchical organization
      expect(rootPrefixes.size).toBeGreaterThan(0);
    });

    test("maintains consistent prefix format across hierarchy levels", async () => {
      expect.assertions(1);

      const config: GeneratorOptions = {
        ...GROUPING_BASE,
        docOptions: {
          categorySort: "natural",
        },
        outputDir: "/output-many-cats",
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          deprecated: DeprecatedOption.GROUP,
          hierarchy: TypeHierarchy.ENTITY,
        },
        tmpDir: "/temp-many-cats",
      };

      await generateDocFromSchema(config);

      const outputJson = vol.toJSON(config.outputDir, undefined, true);
      const allPaths = Object.keys(outputJson);

      // Extract all prefixes used
      const allPrefixes: string[] = [];
      for (const path of allPaths) {
        const matches = path.match(/\/(\d{2})-/g);
        if (matches) {
          allPrefixes.push(
            ...matches.map((m) => {
              return m.replace(/[/-]/g, "");
            }),
          );
        }
      }

      // Verify prefix format is consistent (2 digits)
      const invalidPrefixes = allPrefixes.filter((p) => {
        return !/^\d{2}$/.test(p);
      });
      expect(invalidPrefixes.length).toBe(0);
    });

    test("ensures categorySort generates properly formatted documentation", async () => {
      expect.assertions(2);

      const config: GeneratorOptions = {
        ...GROUPING_BASE,
        docOptions: {
          categorySort: "natural",
        },
        outputDir: "/output-homepage-check",
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          deprecated: DeprecatedOption.GROUP,
          hierarchy: TypeHierarchy.ENTITY,
        },
        tmpDir: "/temp-homepage-check",
      };

      await generateDocFromSchema(config);

      const outputJson = vol.toJSON(config.outputDir, undefined, true);
      const allPaths = Object.keys(outputJson);

      // Generated markdown files should exist
      const markdownFiles = allPaths.filter((p) => {
        return /\.mdx?$/.test(p);
      });
      expect(markdownFiles.length).toBeGreaterThan(0);

      // Prefixed directories should be created
      const prefixedDirs = allPaths.filter((p) => {
        return /\/\d{2}-/.test(p);
      });
      expect(prefixedDirs.length).toBeGreaterThan(0);
    });
  });
});
