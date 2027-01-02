// packages/cli/test/index.test.ts
import type { Options } from "@graphql-markdown/types";
import * as core from "@graphql-markdown/core";
import Logger from "@graphql-markdown/logger";

import { FORMAT_WITHOUT_PRINT_MESSAGE } from "../../src/config/print";
import { getGraphQLMarkdownCli, runGraphQLMarkdown } from "../../src/index";

// Mock dependencies
vi.mock("@graphql-markdown/core", () => {
  return {
    buildConfig: vi.fn(),
    maskPointer: (pointer: string) => {
      return pointer;
    },
    maskUrlsInText: (text: string) => {
      return text;
    },
    generateDocFromSchema: vi.fn(),
    startWatchSession: vi.fn(),
    createFileWatcher: vi.fn(),
    createScheduler: vi.fn(),
    DEFAULT_POLL_INTERVAL_SEC: 60,
    MIN_POLL_INTERVAL_SEC: 20,
  };
});

vi.mock("@graphql-markdown/logger", () => {
  return {
    default: vi.fn(),
    log: vi.fn(),
    LogLevel: { warn: "warn" },
  };
});

vi.mock("graphql-config", () => {
  return {
    loadConfig: vi.fn().mockResolvedValue({
      getDefault: vi.fn().mockReturnValue({
        schema: "./schema.graphql",
        documents: "./src/**/*.graphql",
        extensions: {
          "graphql-markdown": {
            rootPath: "./docs",
            baseURL: "api",
          },
        },
      }),
    }),
  };
});

describe("CLI Module", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(core.buildConfig).mockImplementation(
      async (config: Options): Promise<Options> => {
        return config;
      },
    );
    vi.mocked(core.generateDocFromSchema).mockResolvedValue(undefined);
    vi.mocked(Logger).mockResolvedValue({
      info: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    });
  });

  describe("getGraphQLMarkdownCli", () => {
    test("returns a configured commander command", () => {
      expect.assertions(3);

      const options = {
        schema: "./schema.graphql",
        rootPath: "./docs",
      };
      const loggerModule = "@docusaurus/logger";
      const mdxPackage = "@graphql-markdown/docusaurus/mdx";

      const command = getGraphQLMarkdownCli(options, loggerModule, mdxPackage);

      expect(command).toBeDefined();
      expect(command.description()).toBe(
        "Generate GraphQL Schema Documentation",
      );
      expect(command.options).toMatchInlineSnapshot(`
        [
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Schema location",
            "envVar": undefined,
            "flags": "-s, --schema <schema>",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--schema",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": true,
            "short": "-s",
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Root folder for doc generation",
            "envVar": undefined,
            "flags": "-r, --root <rootPath>",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--root",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": true,
            "short": "-r",
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Base URL to be used by static generator",
            "envVar": undefined,
            "flags": "-b, --base <baseURL>",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--base",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": true,
            "short": "-b",
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Root for links in documentation",
            "envVar": undefined,
            "flags": "-l, --link <linkRoot>",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--link",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": true,
            "short": "-l",
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "File location for doc landing page",
            "envVar": undefined,
            "flags": "--homepage <homepage>",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--homepage",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": true,
            "short": undefined,
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "attributeName": [Function],
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "",
            "envVar": undefined,
            "flags": "-h [homepage]",
            "helpGroupHeading": undefined,
            "hidden": true,
            "implied": undefined,
            "long": undefined,
            "mandatory": false,
            "negate": false,
            "optional": true,
            "parseArg": [Function],
            "presetArg": undefined,
            "required": false,
            "short": "-h",
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Schema entity hierarchy: \`api\`, \`entity\`, \`flat\`",
            "envVar": undefined,
            "flags": "--hierarchy <hierarchy>",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--hierarchy",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": true,
            "short": undefined,
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Disable parent type name as field prefix",
            "envVar": undefined,
            "flags": "--noParentType",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--noParentType",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": false,
            "short": undefined,
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Disable badges for types",
            "envVar": undefined,
            "flags": "--noTypeBadges",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--noTypeBadges",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": false,
            "short": undefined,
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Disable custom section header IDs for permalinks",
            "envVar": undefined,
            "flags": "--noSectionId",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--noSectionId",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": false,
            "short": undefined,
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Enable generated index for categories",
            "envVar": undefined,
            "flags": "--index",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--index",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": false,
            "short": undefined,
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Force document generation",
            "envVar": undefined,
            "flags": "-f, --force",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--force",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": false,
            "short": "-f",
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Set diff method: \`NONE\`, \`FORCE\`, or a method name (object form \`{ module, method, options? }\` available via config file)",
            "envVar": undefined,
            "flags": "-d, --diff <diffMethod>",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--diff",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": true,
            "short": "-d",
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Set temp dir for schema diff",
            "envVar": undefined,
            "flags": "-t, --tmp <tmpDir>",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--tmp",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": true,
            "short": "-t",
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Group documentation by directive",
            "envVar": undefined,
            "flags": "--groupByDirective <@directive(field|=fallback)>",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--groupByDirective",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": true,
            "short": undefined,
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Only print types with matching directive",
            "envVar": undefined,
            "flags": "--only <@directive...>",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--only",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": true,
            "short": undefined,
            "variadic": true,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Skip types with matching directive",
            "envVar": undefined,
            "flags": "--skip <@directive...>",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--skip",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": true,
            "short": undefined,
            "variadic": true,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Option for printing deprecated entities: \`default\`, \`group\` or \`skip\`",
            "envVar": undefined,
            "flags": "--deprecated <option>",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--deprecated",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": true,
            "short": undefined,
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Prettify generated files",
            "envVar": undefined,
            "flags": "--pretty",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--pretty",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": false,
            "short": undefined,
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Deprecated: use --print-config (or gqlmd config show)",
            "envVar": undefined,
            "flags": "--config",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--config",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": false,
            "short": undefined,
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Print the resolved configuration (for debugging)",
            "envVar": undefined,
            "flags": "--print-config",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--print-config",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": false,
            "short": undefined,
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Output format of the printed configuration: inspect, json, yaml, mjs",
            "envVar": undefined,
            "flags": "--format <format>",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--format",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": [Function],
            "presetArg": undefined,
            "required": true,
            "short": undefined,
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Regenerate when the schema changes (development only)",
            "envVar": undefined,
            "flags": "-w, --watch",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--watch",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": false,
            "short": "-w",
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Seconds between two polls of a remote schema (default: 60, requires --watch)",
            "envVar": undefined,
            "flags": "--watch-interval <seconds>",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--watch-interval",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": [Function],
            "presetArg": undefined,
            "required": true,
            "short": undefined,
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Empty the output folder on the first run (requires --watch)",
            "envVar": undefined,
            "flags": "--watch-clean",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--watch-clean",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": false,
            "short": undefined,
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Disable anonymous usage telemetry",
            "envVar": undefined,
            "flags": "--no-telemetry",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--no-telemetry",
            "mandatory": false,
            "negate": true,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": false,
            "short": undefined,
            "variadic": false,
          },
          Option {
            "argChoices": undefined,
            "conflictsWith": [],
            "defaultValue": undefined,
            "defaultValueDescription": undefined,
            "description": "Set formatter package (default: "@graphql-markdown/docusaurus/mdx")",
            "envVar": undefined,
            "flags": "--formatter <formatter>",
            "helpGroupHeading": undefined,
            "hidden": false,
            "implied": undefined,
            "long": "--formatter",
            "mandatory": false,
            "negate": false,
            "optional": false,
            "parseArg": undefined,
            "presetArg": undefined,
            "required": true,
            "short": undefined,
            "variadic": false,
          },
        ]
      `);
    });
  });

  test("returns a configured commander command with ID", () => {
    expect.assertions(2);

    const options = {
      id: "test",
      schema: "./schema.graphql",
      rootPath: "./docs",
    };
    const loggerModule = "@docusaurus/logger";
    const mdxPackage = "@graphql-markdown/docusaurus/mdx";

    const command = getGraphQLMarkdownCli(options, loggerModule, mdxPackage);

    expect(command).toBeDefined();
    expect(command.description()).toBe(
      "Generate GraphQL Schema Documentation for configuration with id test",
    );
  });

  test("returns a configured commander command without customMdxParser", () => {
    expect.assertions(2);

    const options = {
      schema: "./schema.graphql",
      rootPath: "./docs",
    };

    const command = getGraphQLMarkdownCli(options);

    expect(command).toBeDefined();
    expect(command.options).toMatchInlineSnapshot(`
      [
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Schema location",
          "envVar": undefined,
          "flags": "-s, --schema <schema>",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--schema",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": true,
          "short": "-s",
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Root folder for doc generation",
          "envVar": undefined,
          "flags": "-r, --root <rootPath>",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--root",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": true,
          "short": "-r",
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Base URL to be used by static generator",
          "envVar": undefined,
          "flags": "-b, --base <baseURL>",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--base",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": true,
          "short": "-b",
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Root for links in documentation",
          "envVar": undefined,
          "flags": "-l, --link <linkRoot>",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--link",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": true,
          "short": "-l",
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "File location for doc landing page",
          "envVar": undefined,
          "flags": "--homepage <homepage>",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--homepage",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": true,
          "short": undefined,
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "attributeName": [Function],
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "",
          "envVar": undefined,
          "flags": "-h [homepage]",
          "helpGroupHeading": undefined,
          "hidden": true,
          "implied": undefined,
          "long": undefined,
          "mandatory": false,
          "negate": false,
          "optional": true,
          "parseArg": [Function],
          "presetArg": undefined,
          "required": false,
          "short": "-h",
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Schema entity hierarchy: \`api\`, \`entity\`, \`flat\`",
          "envVar": undefined,
          "flags": "--hierarchy <hierarchy>",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--hierarchy",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": true,
          "short": undefined,
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Disable parent type name as field prefix",
          "envVar": undefined,
          "flags": "--noParentType",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--noParentType",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": false,
          "short": undefined,
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Disable badges for types",
          "envVar": undefined,
          "flags": "--noTypeBadges",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--noTypeBadges",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": false,
          "short": undefined,
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Disable custom section header IDs for permalinks",
          "envVar": undefined,
          "flags": "--noSectionId",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--noSectionId",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": false,
          "short": undefined,
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Enable generated index for categories",
          "envVar": undefined,
          "flags": "--index",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--index",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": false,
          "short": undefined,
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Force document generation",
          "envVar": undefined,
          "flags": "-f, --force",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--force",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": false,
          "short": "-f",
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Set diff method: \`NONE\`, \`FORCE\`, or a method name (object form \`{ module, method, options? }\` available via config file)",
          "envVar": undefined,
          "flags": "-d, --diff <diffMethod>",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--diff",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": true,
          "short": "-d",
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Set temp dir for schema diff",
          "envVar": undefined,
          "flags": "-t, --tmp <tmpDir>",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--tmp",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": true,
          "short": "-t",
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Group documentation by directive",
          "envVar": undefined,
          "flags": "--groupByDirective <@directive(field|=fallback)>",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--groupByDirective",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": true,
          "short": undefined,
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Only print types with matching directive",
          "envVar": undefined,
          "flags": "--only <@directive...>",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--only",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": true,
          "short": undefined,
          "variadic": true,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Skip types with matching directive",
          "envVar": undefined,
          "flags": "--skip <@directive...>",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--skip",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": true,
          "short": undefined,
          "variadic": true,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Option for printing deprecated entities: \`default\`, \`group\` or \`skip\`",
          "envVar": undefined,
          "flags": "--deprecated <option>",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--deprecated",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": true,
          "short": undefined,
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Prettify generated files",
          "envVar": undefined,
          "flags": "--pretty",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--pretty",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": false,
          "short": undefined,
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Deprecated: use --print-config (or gqlmd config show)",
          "envVar": undefined,
          "flags": "--config",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--config",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": false,
          "short": undefined,
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Print the resolved configuration (for debugging)",
          "envVar": undefined,
          "flags": "--print-config",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--print-config",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": false,
          "short": undefined,
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Output format of the printed configuration: inspect, json, yaml, mjs",
          "envVar": undefined,
          "flags": "--format <format>",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--format",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": [Function],
          "presetArg": undefined,
          "required": true,
          "short": undefined,
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Regenerate when the schema changes (development only)",
          "envVar": undefined,
          "flags": "-w, --watch",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--watch",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": false,
          "short": "-w",
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Seconds between two polls of a remote schema (default: 60, requires --watch)",
          "envVar": undefined,
          "flags": "--watch-interval <seconds>",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--watch-interval",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": [Function],
          "presetArg": undefined,
          "required": true,
          "short": undefined,
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Empty the output folder on the first run (requires --watch)",
          "envVar": undefined,
          "flags": "--watch-clean",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--watch-clean",
          "mandatory": false,
          "negate": false,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": false,
          "short": undefined,
          "variadic": false,
        },
        Option {
          "argChoices": undefined,
          "conflictsWith": [],
          "defaultValue": undefined,
          "defaultValueDescription": undefined,
          "description": "Disable anonymous usage telemetry",
          "envVar": undefined,
          "flags": "--no-telemetry",
          "helpGroupHeading": undefined,
          "hidden": false,
          "implied": undefined,
          "long": "--no-telemetry",
          "mandatory": false,
          "negate": true,
          "optional": false,
          "parseArg": undefined,
          "presetArg": undefined,
          "required": false,
          "short": undefined,
          "variadic": false,
        },
      ]
    `);
  });

  test("executes the configured command action", async () => {
    expect.assertions(1);

    const options = {
      schema: "./schema.graphql",
      rootPath: "./docs",
    };
    const command = getGraphQLMarkdownCli(options);

    await command.parseAsync(["node", "graphql-to-doc", "--config"]);

    expect(vi.mocked(core.buildConfig)).toHaveBeenCalledWith(
      options,
      expect.objectContaining({ config: true }),
      undefined,
      { defaults: { formatter: undefined }, skipTelemetry: true },
    );
  });

  describe("runGraphQLMarkdown", () => {
    test("returns the resolved configuration", async () => {
      expect.assertions(1);

      const resolved = { outputDir: "./docs/graphql" } as unknown as Options;
      vi.mocked(core.buildConfig).mockResolvedValueOnce(resolved);

      await expect(
        runGraphQLMarkdown({ schema: "./schema.graphql" }, {}),
      ).resolves.toBe(resolved);
    });

    test("initializes logger before buildConfig", async () => {
      expect.assertions(2);

      const callOrder: string[] = [];
      vi.mocked(Logger).mockImplementationOnce(async () => {
        callOrder.push("Logger");
        return undefined;
      });
      vi.mocked(core.buildConfig).mockImplementationOnce(
        async (config: Options) => {
          callOrder.push("buildConfig");
          return config;
        },
      );

      await runGraphQLMarkdown({ schema: "./schema.graphql" }, {});

      expect(callOrder[0]).toBe("Logger");
      expect(callOrder[1]).toBe("buildConfig");
    });

    test("handles errors during documentation generation", async () => {
      expect.assertions(1);

      const error = new Error("Generation failed");
      vi.mocked(core.generateDocFromSchema).mockRejectedValueOnce(error);

      const options = {
        schema: "./schema.graphql",
      };

      await expect(runGraphQLMarkdown(options, {})).rejects.toThrow(
        "Generation failed",
      );
    });

    test("prints JSON configuration if --config flag is set", async () => {
      expect.assertions(2);

      const options = {
        schema: "./schema.graphql",
        rootPath: "./docs",
      };
      const cliOptions = { config: true };

      const spy = vi
        .spyOn(globalThis.console, "dir")
        .mockImplementation(() => {});

      await runGraphQLMarkdown(options, cliOptions);

      expect(spy).toHaveBeenCalledWith(options, { depth: null });
      expect(vi.mocked(core.generateDocFromSchema)).not.toHaveBeenCalled();
    });

    test("runs documentation generation without CLI options", async () => {
      expect.assertions(2);

      const options = {
        schema: "./schema.graphql",
        rootPath: "./docs",
      };

      await runGraphQLMarkdown(options);

      expect(vi.mocked(core.buildConfig)).toHaveBeenCalledWith(
        options,
        undefined,
        undefined,
        undefined,
      );
      expect(vi.mocked(core.generateDocFromSchema)).toHaveBeenCalled();
    });

    test("forwards noSectionId CLI option to buildConfig", async () => {
      expect.assertions(1);

      const options = {
        schema: "./schema.graphql",
        rootPath: "./docs",
      };
      const cliOptions = {
        noSectionId: true,
      };

      await runGraphQLMarkdown(options, cliOptions);

      expect(vi.mocked(core.buildConfig)).toHaveBeenCalledWith(
        options,
        cliOptions,
        undefined,
        undefined,
      );
    });

    test("forwards the context to buildConfig", async () => {
      expect.assertions(1);

      const options = { schema: "./schema.graphql" };

      await runGraphQLMarkdown(options, {}, undefined, { trigger: "cli" });

      expect(vi.mocked(core.buildConfig)).toHaveBeenCalledWith(
        options,
        {},
        undefined,
        { trigger: "cli" },
      );
    });
  });

  describe("telemetry option", () => {
    test("maps --no-telemetry to telemetry: false and passes the context", async () => {
      expect.assertions(1);

      const options = { schema: "./schema.graphql" };
      const command = getGraphQLMarkdownCli(options, undefined, undefined, {
        trigger: "cli",
      });

      await command.parseAsync(["node", "graphql-to-doc", "--no-telemetry"]);

      expect(vi.mocked(core.buildConfig)).toHaveBeenCalledWith(
        options,
        expect.objectContaining({ telemetry: false }),
        undefined,
        { trigger: "cli", defaults: { formatter: undefined } },
      );
    });

    test("leaves telemetry unset without the flag", async () => {
      expect.assertions(1);

      const command = getGraphQLMarkdownCli({ schema: "./schema.graphql" });

      await command.parseAsync(["node", "graphql-to-doc"]);

      expect(vi.mocked(core.buildConfig).mock.calls[0][1]).not.toHaveProperty(
        "telemetry",
      );
    });
  });

  describe("formatter option", () => {
    const customFormatter = "@graphql-markdown/custom/formatter";

    test("passes customFormatter as a default, not as a CLI option", async () => {
      expect.assertions(2);

      const command = getGraphQLMarkdownCli(
        { schema: "./schema.graphql" },
        undefined,
        customFormatter,
      );

      await command.parseAsync(["node", "graphql-to-doc"]);

      const call = vi.mocked(core.buildConfig).mock.calls[0];

      expect(call[1]).not.toHaveProperty("formatter");
      expect(call[3]).toEqual({ defaults: { formatter: customFormatter } });
    });

    test("passes the --formatter flag to buildConfig", async () => {
      expect.assertions(1);

      const command = getGraphQLMarkdownCli(
        { schema: "./schema.graphql" },
        undefined,
        customFormatter,
      );

      await command.parseAsync(["node", "graphql-to-doc", "--formatter", "x"]);

      expect(vi.mocked(core.buildConfig).mock.calls[0][1]).toEqual(
        expect.objectContaining({ formatter: "x" }),
      );
    });
  });

  describe("print config", () => {
    const options = { schema: "./schema.graphql", rootPath: "./docs" };
    const warning = (replacement: string): string => {
      return `The --config flag is deprecated and will be removed in a future version. Use ${replacement} instead.`;
    };

    /**
     * Loads fresh copies of the module and its mocked logger, so the
     * once-per-process warning state is reset.
     */
    const loadFresh = async () => {
      vi.resetModules();
      const fresh = await import("../../src/index");
      const logger = await import("@graphql-markdown/logger");
      const freshCore = await import("@graphql-markdown/core");
      vi.mocked(freshCore.buildConfig).mockImplementation(
        async (config: Options): Promise<Options> => {
          return config;
        },
      );
      return { fresh, log: vi.mocked(logger.log), freshCore };
    };

    beforeEach(() => {
      vi.spyOn(globalThis.console, "dir").mockImplementation(() => {});
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    test("--print-config prints without generating", async () => {
      expect.assertions(3);

      const command = getGraphQLMarkdownCli(options);
      await command.parseAsync(["node", "graphql-to-doc", "--print-config"]);

      expect(vi.mocked(core.buildConfig).mock.calls[0][3]).toEqual(
        expect.objectContaining({ skipTelemetry: true }),
      );
      expect(vi.mocked(core.generateDocFromSchema)).not.toHaveBeenCalled();
      expect(console.dir).toHaveBeenCalledWith(options, { depth: null });
    });

    test("--config warns with the gqlmd wording under the cli trigger", async () => {
      expect.assertions(3);

      const { fresh, log, freshCore } = await loadFresh();
      const command = fresh.getGraphQLMarkdownCli(
        { id: "default" },
        undefined,
        undefined,
        {
          trigger: "cli",
        },
      );
      await command.parseAsync(["node", "graphql-to-doc", "--config"]);

      expect(log).toHaveBeenCalledWith(warning("gqlmd config show"), "warn");
      expect(vi.mocked(freshCore.generateDocFromSchema)).not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledTimes(1);
    });

    test("--watch --config errors without logging the deprecation warning", async () => {
      expect.assertions(2);

      const { fresh, log } = await loadFresh();
      const command = fresh.getGraphQLMarkdownCli({ id: "default" });
      await expect(
        command.parseAsync(["node", "graphql-to-doc", "--watch", "--config"]),
      ).rejects.toThrow("--watch cannot be used with --config.");

      expect(log).not.toHaveBeenCalled();
    });

    test("--config adds the project id to the gqlmd wording", async () => {
      expect.assertions(1);

      const { fresh, log } = await loadFresh();
      const command = fresh.getGraphQLMarkdownCli(
        { id: "other" },
        undefined,
        undefined,
        {
          trigger: "cli",
        },
      );
      await command.parseAsync(["node", "graphql-to-doc:other", "--config"]);

      expect(log).toHaveBeenCalledWith(
        warning("gqlmd config show --id other"),
        "warn",
      );
    });

    test("--config warns with the --print-config wording otherwise", async () => {
      expect.assertions(1);

      const { fresh, log } = await loadFresh();
      const command = fresh.getGraphQLMarkdownCli({ id: "default" });
      await command.parseAsync(["node", "graphql-to-doc", "--config"]);

      expect(log).toHaveBeenCalledWith(warning("--print-config"), "warn");
    });

    test("warns once per process", async () => {
      expect.assertions(1);

      const { fresh, log } = await loadFresh();
      for (let i = 0; i < 2; i++) {
        const command = fresh.getGraphQLMarkdownCli({ id: "default" });
        await command.parseAsync(["node", "graphql-to-doc", "--config"]);
      }

      expect(log).toHaveBeenCalledTimes(1);
    });

    test("programmatic config option prints without warning", async () => {
      expect.assertions(2);

      const { fresh, log } = await loadFresh();
      await fresh.runGraphQLMarkdown(options, { config: true });

      expect(console.dir).toHaveBeenCalledWith(options, { depth: null });
      expect(log).not.toHaveBeenCalled();
    });

    test("--format without a print flag throws", async () => {
      expect.assertions(1);

      const command = getGraphQLMarkdownCli(options);

      await expect(
        command.parseAsync(["node", "graphql-to-doc", "--format", "json"]),
      ).rejects.toThrow(FORMAT_WITHOUT_PRINT_MESSAGE);
    });

    test("--print-config with --watch throws", async () => {
      expect.assertions(1);

      const command = getGraphQLMarkdownCli(options);

      await expect(
        command.parseAsync([
          "node",
          "graphql-to-doc",
          "--print-config",
          "--watch",
        ]),
      ).rejects.toThrow("--watch cannot be used with --print-config.");
    });
  });
});
