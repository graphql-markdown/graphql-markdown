/**
 * Trust of every module specifier and path option, per source of the value.
 * A value is "untrusted" when it gets the strict check of the GraphQL Config
 * data file (`.graphqlrc.yml`).
 */
import type { CliOptions, ConfigOptions } from "@graphql-markdown/types";

import { buildConfig } from "../../../src/config/index";
import * as graphqlConfigModule from "../../../src/config/graphql-config";

vi.mock("@graphql-markdown/logger");
vi.mock("../../../src/config/graphql-config");

const VALUE = "/abs/value.mjs";
const OTHER = "/abs/other.mjs";

type Source = "cli" | "configFile" | "dataFile";

interface Option {
  name: string;
  cli?: (value: string | null) => unknown;
  config: (value: string) => unknown;
}

const OPTIONS: Option[] = [
  {
    name: "formatter",
    cli: (value) => {
      return { formatter: value };
    },
    config: (value) => {
      return { formatter: value };
    },
  },
  {
    name: "loaders (string)",
    config: (value) => {
      return { loaders: { GraphQLFileLoader: value } };
    },
  },
  {
    name: "loaders (object)",
    config: (value) => {
      return { loaders: { GraphQLFileLoader: { module: value } } };
    },
  },
  {
    name: "diffMethod.module",
    cli: (value) => {
      return {
        diff: value === null ? null : { module: value, method: "custom" },
      };
    },
    config: (value) => {
      return { diffMethod: { module: value, method: "custom" } };
    },
  },
  {
    name: "changelog.file",
    config: (value) => {
      return { changelog: { source: "snapshot", file: value } };
    },
  },
  {
    name: "changelog.diff.module",
    config: (value) => {
      return {
        changelog: {
          source: "snapshot",
          diff: { module: value, method: "custom" },
        },
      };
    },
  },
];

/** Values given by each source of a scenario. */
type Sources = Partial<Record<Source, string | null>>;

const SCENARIOS: Record<string, Sources> = {
  "CLI only": { cli: VALUE },
  "config file only": { configFile: VALUE },
  "data file only": { dataFile: VALUE },
  "same value": { configFile: VALUE, dataFile: VALUE },
  "different values": { configFile: VALUE, dataFile: OTHER },
  "CLI over data file": { cli: VALUE, dataFile: OTHER },
  // Only programmatic callers can pass `null`: it counts as not provided.
  "null CLI over data file": { cli: null, dataFile: VALUE },
  "null CLI over config file": { cli: null, configFile: VALUE },
};

/** `changelog.file` is not rejected here: its trust is carried to the page. */
const resolveTrust = async (
  option: Option,
  sources: Sources,
): Promise<"trusted" | "untrusted"> => {
  const { cli, configFile, dataFile } = sources;
  vi.mocked(graphqlConfigModule.loadConfiguration).mockResolvedValue(
    (dataFile === undefined ? undefined : option.config(dataFile!)) as never,
  );
  try {
    const config = await buildConfig(
      (configFile === undefined
        ? undefined
        : option.config(configFile!)) as ConfigOptions,
      (cli === undefined ? undefined : option.cli!(cli)) as CliOptions,
      "default",
      { skipTelemetry: true },
    );
    return config.changelogTrusted === false ? "untrusted" : "trusted";
  } catch (error) {
    expect((error as Error).message).toContain(
      "absolute paths are not allowed",
    );
    return "untrusted";
  }
};

describe("buildConfig() trust per option and source", () => {
  test.each(OPTIONS)("$name", async (option) => {
    const results: Record<string, string> = {};
    for (const [scenario, sources] of Object.entries(SCENARIOS)) {
      // Options without a CLI flag skip the CLI scenarios.
      if (sources.cli === undefined || option.cli) {
        results[scenario] = await resolveTrust(option, sources);
      }
    }

    expect(results).toStrictEqual({
      ...(option.cli
        ? {
            "CLI only": "trusted",
            "CLI over data file": "trusted",
            "null CLI over data file": "untrusted",
            "null CLI over config file": "trusted",
          }
        : {}),
      "config file only": "trusted",
      "data file only": "untrusted",
      "same value": "trusted",
      "different values": "trusted",
    });
  });
});
