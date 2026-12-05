import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  return {
    detect: vi.fn(),
    getUserAgent: vi.fn(),
    prompts: {
      intro: vi.fn(),
      outro: vi.fn(),
      cancel: vi.fn(),
      select: vi.fn(),
      text: vi.fn(),
      confirm: vi.fn(),
      note: vi.fn(),
      spinner: vi.fn(() => {
        return { start: vi.fn(), stop: vi.fn() };
      }),
      isCancel: vi.fn((v: unknown) => {
        return v === Symbol.for("cancel");
      }),
      log: {
        info: vi.fn(),
        success: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
      },
    },
  };
});

vi.mock("package-manager-detector", () => {
  return { detect: mocks.detect, getUserAgent: mocks.getUserAgent };
});
vi.mock("@clack/prompts", () => {
  return mocks.prompts;
});

import { main, promptCustomization } from "../../lib/create.mjs";
import { FRAMEWORKS, WIRE_FRAMEWORKS } from "../../lib/frameworks/index.mjs";
import { migratedLoaderSettings } from "../../lib/migrate/apply.mjs";
import { toEnvHeaders } from "../../lib/migrate/headers.mjs";
import {
  detectSources,
  parseFromFlag,
  readSource,
} from "../../lib/migrate/index.mjs";
import { stripComments } from "../../lib/migrate/graphql-docs.mjs";
import { findInvocation, tokenize } from "../../lib/migrate/scripts.mjs";
import { detectLoader } from "../../lib/schema.mjs";
import { buildGraphqlrc } from "../../lib/wire/plan.mjs";
import { toYaml } from "../../lib/wire/yaml.mjs";

let dir: string;

/** Writes a files map (relative path to content) into the fixture dir. */
const seed = (files: Record<string, string>): void => {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
};

const read = (name: string): string => {
  return fs.readFileSync(path.join(dir, name), "utf-8");
};

const errors = (): string => {
  return mocks.prompts.log.error.mock.calls
    .map((call) => {
      return String(call[0]);
    })
    .join("\n");
};

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "gqlmd-migrate-"));
  mocks.detect.mockResolvedValue({ name: "pnpm" });
  mocks.getUserAgent.mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  mocks.detect.mockReset();
  mocks.getUserAgent.mockReset();
  mocks.prompts.confirm.mockReset();
  for (const fn of Object.values(mocks.prompts.log)) fn.mockClear();
  mocks.prompts.outro.mockClear();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("parseFromFlag", () => {
  it("accepts a tool id", () => {
    expect(parseFromFlag("spectaql")).toEqual({ tool: "spectaql" });
  });

  it("accepts a tool id with a config path", () => {
    expect(parseFromFlag("magidoc:config/magidoc.mjs")).toEqual({
      tool: "magidoc",
      configPath: "config/magidoc.mjs",
    });
  });

  it("throws for an unknown tool", () => {
    expect(() => {
      return parseFromFlag("swagger");
    }).toThrow(/Invalid --from "swagger" — expected one of: spectaql, magidoc/);
  });
});

describe("scripts helpers", () => {
  it("tokenizes quotes", () => {
    expect(tokenize(`spectaql -x "A: b c" -x 'D: e'`)).toEqual([
      "spectaql",
      "-x",
      "A: b c",
      "-x",
      "D: e",
    ]);
  });

  it("honors backslash escapes and quotes", () => {
    expect(tokenize(String.raw`a\ b \; "x\"y\\z\$w\n" 'q\r;s'`)).toEqual([
      "a b",
      ";",
      String.raw`x"y\z$w\n`,
      String.raw`q\r;s`,
    ]);
  });

  it("parses JSON headers with escaped quotes", async () => {
    seed({
      "package.json": JSON.stringify({
        scripts: {
          docs: String.raw`spectaql -H "{\"Authorization\":\"Bearer secret\"}" spectaql.yml`,
        },
      }),
    });
    seed({
      "spectaql.yml":
        "introspection:\n  url: https://api.example.com/graphql\n",
    });
    const source = await readSource("spectaql", dir);
    expect(source.headers).toEqual({ Authorization: "Bearer secret" });
  });

  it("ends a command at a separator glued to a word", () => {
    expect(tokenize("spectaql config.yml; echo done")).toEqual([
      "spectaql",
      "config.yml",
      ";",
      "echo",
      "done",
    ]);
    expect(tokenize("a&&b||c|d&e")).toEqual([
      "a",
      "&",
      "&",
      "b",
      "|",
      "|",
      "c",
      "|",
      "d",
      "&",
      "e",
    ]);
    expect(
      findInvocation(
        { scripts: { docs: "spectaql config.yml; echo done" } },
        "spectaql",
      ),
    ).toEqual(["config.yml"]);
  });

  it("finds the command position, not any matching path word", () => {
    const find = (command: string) => {
      return findInvocation({ scripts: { clean: command } }, "spectaql");
    };
    expect(
      findInvocation(
        {
          scripts: {
            clean: "rimraf public/spectaql",
            docs: "spectaql config/api.yml",
          },
        },
        "spectaql",
      ),
    ).toEqual(["config/api.yml"]);
    expect(find("npx -y spectaql a.yml")).toEqual(["a.yml"]);
    expect(find("cross-env NODE_ENV=x spectaql a.yml")).toEqual(["a.yml"]);
    expect(find("env NODE_ENV=x spectaql a.yml")).toEqual(["a.yml"]);
    expect(find("pnpm spectaql a.yml")).toEqual(["a.yml"]);
    expect(find("pnpm exec spectaql a.yml")).toEqual(["a.yml"]);
    expect(find("yarn dlx spectaql a.yml")).toEqual(["a.yml"]);
    expect(find("./node_modules/.bin/spectaql a.yml")).toEqual(["a.yml"]);
    expect(find("echo x && spectaql a.yml")).toEqual(["a.yml"]);
    expect(find("rimraf dist/spectaql")).toBeUndefined();
  });

  it("finds an invocation and stops at a separator", () => {
    const pkg = { scripts: { docs: "echo hi && spectaql -c a.yml && echo" } };
    expect(findInvocation(pkg, "spectaql")).toEqual(["-c", "a.yml"]);
    expect(findInvocation(pkg, "magidoc")).toBeUndefined();
  });
});

describe("migratedLoaderSettings", () => {
  const source = {
    label: "SpectaQL",
    headers: { Authorization: "Bearer secret" },
    loaderOptions: { assumeValidSDL: true },
  };

  it("imports nothing without a source", () => {
    expect(migratedLoaderSettings(undefined, { id: "url" })).toEqual({
      envVars: [],
      warnings: [],
    });
  });

  it("imports nothing when --schema replaces the source", () => {
    const result = migratedLoaderSettings(
      source,
      { id: "url" },
      { schemaOverride: true },
    );
    expect(result.options).toBeUndefined();
    expect(result.headers).toBeUndefined();
    expect(result.warnings).toEqual([
      "SpectaQL request headers and loader options were not imported: --schema replaces its schema source.",
    ]);
  });

  it("warns that headers need a URL loader", () => {
    const result = migratedLoaderSettings(source, { id: "graphql-file" });
    expect(result.options).toEqual({ assumeValidSDL: true });
    expect(result.headers).toBeUndefined();
    expect(result.warnings[0]).toContain("the schema is not loaded from a URL");
  });

  it("converts headers to env references for a URL loader", () => {
    const result = migratedLoaderSettings(source, { id: "url" });
    expect(result.headers).toEqual({
      Authorization: "${GQLMD_HEADER_AUTHORIZATION}",
    });
    expect(result.envVars).toEqual(["GQLMD_HEADER_AUTHORIZATION"]);
    expect(result.warnings).toEqual([]);
  });
});

describe("toEnvHeaders", () => {
  it("never copies values and keeps existing references", () => {
    expect(
      toEnvHeaders({
        Authorization: "Bearer secret",
        "X-Api-Key": "${MY_KEY}",
      }),
    ).toEqual({
      headers: {
        Authorization: "${GQLMD_HEADER_AUTHORIZATION}",
        "X-Api-Key": "${MY_KEY}",
      },
      envVars: ["GQLMD_HEADER_AUTHORIZATION"],
      skipped: [],
    });
  });

  it("leaves out invalid header names and replaces non-reference values", () => {
    const result = toEnvHeaders({
      "X-Ok": "${A}",
      "bad: name\nx": "v",
      "X-Sneaky": "${A'}\nmalicious: yes",
    });
    expect(result.skipped).toEqual(["bad: name\nx"]);
    expect(result.headers).toEqual({
      "X-Ok": "${A}",
      "X-Sneaky": "${GQLMD_HEADER_X_SNEAKY}",
    });
  });

  it("gives colliding names distinct variables", () => {
    const result = toEnvHeaders({
      "X-Api-Key": "a",
      "X-Api.Key": "b",
      X_Api_Key: "c",
    });
    expect(result.envVars).toEqual([
      "GQLMD_HEADER_X_API_KEY",
      "GQLMD_HEADER_X_API_KEY_2",
      "GQLMD_HEADER_X_API_KEY_3",
    ]);
  });

  it("never generates a name used by a preserved reference", () => {
    const result = toEnvHeaders({
      "X-Api-Key": "a",
      Other: "${GQLMD_HEADER_X_API_KEY}",
    });
    expect(result.envVars).toEqual(["GQLMD_HEADER_X_API_KEY_2"]);
    expect(result.headers["X-Api-Key"]).toBe("${GQLMD_HEADER_X_API_KEY_2}");
  });

  it("uppercases and replaces non-alphanumerics", () => {
    expect(toEnvHeaders({ "x-api.key": "v" }).envVars).toEqual([
      "GQLMD_HEADER_X_API_KEY",
    ]);
  });
});

describe("spectaql reader", () => {
  const config = `introspection:
  schemaFile: schema/api.graphql
  url: https://api.example.com/graphql
  headers:
    Authorization: Bearer secret
info:
  title: My API
  description: Intro
servers:
  - url: https://api.example.com
spectaql:
  targetDir: build/docs
`;

  it("reads schema, headers, title, notes and resolves paths from the project", async () => {
    seed({ "config/spectaql.yml": config });
    const source = await readSource("spectaql", dir, "config/spectaql.yml");
    expect(source.schema).toEqual(["./schema/api.graphql"]);
    expect(source.headers).toEqual({ Authorization: "Bearer secret" });
    expect(source.title).toBe("My API");
    expect(source.outputHint).toBe("./build/docs");
    expect(source.notes).toEqual([
      "Intro content: move it to a page of your docs site",
      "servers have no equivalent: document endpoints on a page",
    ]);
  });

  describe("@spectaql directive", () => {
    const sdl = `type Query {
  a: Int @spectaql(options: [{ key: "undocumented", value: "true" }])
  b: Int @spectaql(options: [{ key: "undocumented", value: "true" }, { key: "example", value: "1" }])
}
`;
    const yml = (extra = "") => {
      return `introspection:\n  schemaFile: api.graphql\n${extra}`;
    };

    it("loads an undefined directive with assumeValidSDL and warns", async () => {
      seed({ "spectaql.yml": yml(), "api.graphql": sdl });
      const source = await readSource("spectaql", dir);
      expect(source.loaderOptions).toEqual({ assumeValidSDL: true });
      expect(source.notes).toContainEqual(
        expect.stringContaining(
          "@spectaql` is used in the schema but not defined",
        ),
      );
      expect(source.notes).toContainEqual(
        expect.stringContaining("Examples from @spectaql"),
      );
      expect(source.warnings).toHaveLength(1);
      // Both point to the hook recipe that handles them
      const recipe =
        "/docs/customize/hooks#migrate-spectaqls-spectaql-directive";
      expect(source.warnings[0]).toContain(recipe);
      expect(source.notes.join("\n")).toContain(recipe);
      expect(source.warnings?.[0]).toContain("2 schema item(s)");
    });

    it("keeps default loading when the directive is defined", async () => {
      seed({
        "spectaql.yml": yml(),
        "api.graphql": `directive @spectaql(options: [O]) on FIELD_DEFINITION\ninput O { key: String! }\n${sdl}`,
      });
      const source = await readSource("spectaql", dir);
      expect(source.loaderOptions).toBeUndefined();
      expect(source.warnings).toHaveLength(1);
    });

    it("scans nothing when the directive is disabled", async () => {
      seed({
        "spectaql.yml": yml("  spectaqlDirective:\n    enable: false\n"),
        "api.graphql": sdl,
      });
      const source = await readSource("spectaql", dir);
      expect(source.loaderOptions).toBeUndefined();
      expect(source.warnings).toBeUndefined();
    });

    it("honours a custom directive name and expands globs", async () => {
      seed({
        "spectaql.yml":
          "introspection:\n  schemaFile: sdl/*.graphql\n  spectaqlDirective:\n    directiveName: docs\n",
        "sdl/a.graphql": sdl.replaceAll("@spectaql", "@docs"),
      });
      const source = await readSource("spectaql", dir);
      expect(source.loaderOptions).toEqual({ assumeValidSDL: true });
      expect(source.warnings?.[0]).toContain("@docs");
    });

    it("reads the directive name from introspection.spectaqlDirective", async () => {
      seed({
        "spectaql.yml":
          "introspection:\n  schemaFile: api.graphql\n  spectaqlDirective:\n    directiveName: docs\n",
        "api.graphql": "type Query {\n  a: Int @docs\n}\n",
      });
      const source = await readSource("spectaql", dir);
      expect(source.loaderOptions).toEqual({ assumeValidSDL: true });
      expect(source.notes).toContainEqual(
        expect.stringContaining("@docs` is used in the schema"),
      );
    });

    it("counts options in any order, without commas, or as a single object", async () => {
      seed({
        "spectaql.yml": yml(),
        "api.graphql": `type Query {
  a: Int @spectaql(options: [{ value: "true", key: "undocumented" }])
  b: Int @spectaql(options: [{ key: "undocumented" value: "TRUE" }])
  c: Int @spectaql(options: { key: "example", value: "x" })
}
`,
      });
      const source = await readSource("spectaql", dir);
      expect(source.warnings?.[0]).toContain("2 schema item(s)");
      expect(source.notes).toContainEqual(
        expect.stringContaining("Examples from @spectaql"),
      );
    });

    it("skips a file that fails to parse", async () => {
      seed({
        "spectaql.yml": "introspection:\n  schemaFile: '*.graphql'\n",
        "a.graphql": "type Query { a: Int @spectaql(",
        "b.graphql": sdl,
      });
      const source = await readSource("spectaql", dir);
      expect(source.warnings).toHaveLength(1);
    });

    it("does not scan introspection or URL sources", async () => {
      seed({
        "spectaql.yml": "introspection:\n  url: https://x/graphql\n",
        "api.graphql": sdl,
      });
      const source = await readSource("spectaql", dir);
      expect(source.loaderOptions).toBeUndefined();
      expect(source.warnings).toBeUndefined();
    });
  });

  it("finds the config from a package.json script", async () => {
    seed({
      "package.json": JSON.stringify({
        scripts: { docs: "spectaql -t out my-config.yml" },
      }),
      "my-config.yml": "introspection:\n  schemaFile: schema.graphql\n",
    });
    const source = await readSource("spectaql", dir);
    expect(source.schema).toEqual(["./schema.graphql"]);
    expect(source.outputHint).toBe("./public");
  });

  it("picks one schema source kind: schemaFile, introspectionFile, then url", async () => {
    seed({
      "a.yml":
        "introspection:\n  introspectionFile: i.json\n  url: https://x.example.com/graphql\n",
      "b.yml": "introspection:\n  url: https://x.example.com/graphql\n",
    });
    expect((await readSource("spectaql", dir, "a.yml")).schema).toEqual([
      "./i.json",
    ]);
    expect((await readSource("spectaql", dir, "b.yml")).schema).toEqual([
      "https://x.example.com/graphql",
    ]);
  });

  it("lets script flags override the YAML and reads the config past value flags", async () => {
    seed({
      "package.json": JSON.stringify({
        scripts: {
          docs: `spectaql -T custom-theme --schema-file a.graphql b.graphql -H '{"X-Key":"v"}' spectaql.yml; echo done`,
        },
      }),
      "spectaql.yml":
        "introspection:\n  url: https://x.example.com/graphql\n  headers:\n    Old: o\n",
    });
    const source = await readSource("spectaql", dir);
    expect(source.schema).toEqual(["./a.graphql", "./b.graphql"]);
    expect(source.headers).toEqual({ "X-Key": "v" });
  });

  it("ignores invalid JSON headers on the command line", async () => {
    seed({
      "package.json": JSON.stringify({
        scripts: { docs: `spectaql -H '{oops' spectaql.yml` },
      }),
      "spectaql.yml":
        "introspection:\n  url: https://x.example.com/graphql\n  headers:\n    Old: o\n",
    });
    expect((await readSource("spectaql", dir)).headers).toEqual({ Old: "o" });
  });

  it("finds the config after -T", async () => {
    seed({
      "package.json": JSON.stringify({
        scripts: { docs: "spectaql -T custom-theme spectaql.yml" },
      }),
      "spectaql.yml": "introspection:\n  schemaFile: s.graphql\n",
    });
    expect((await readSource("spectaql", dir)).schema).toEqual(["./s.graphql"]);
  });

  it("resolves absolute schema paths to project-relative ones", async () => {
    seed({
      "spectaql.yml": `introspection:\n  schemaFile: ${path.join(dir, "schema", "s.graphql")}\n`,
    });
    expect((await readSource("spectaql", dir)).schema).toEqual([
      "./schema/s.graphql",
    ]);
  });

  it("throws when the config is missing", async () => {
    await expect(readSource("spectaql", dir)).rejects.toThrow(
      /SpectaQL config not found/,
    );
  });

  it("throws when there is no schema source", async () => {
    seed({ "spectaql.yml": "introspection:\n  headers: {}\n" });
    await expect(readSource("spectaql", dir)).rejects.toThrow(
      /no schema source/,
    );
  });
});

describe("magidoc reader", () => {
  it("reads a url introspection", async () => {
    seed({
      "magidoc.mjs": `export default {
  introspection: { type: "url", url: "https://api.example.com/graphql", headers: { Authorization: "Bearer x" } },
  website: { template: "carbon-multi-page", output: "./site", options: { appTitle: "Mag", pages: [] } },
};
`,
    });
    const source = await readSource("magidoc", dir);
    expect(source.schema).toEqual(["https://api.example.com/graphql"]);
    expect(source.headers).toEqual({ Authorization: "Bearer x" });
    expect(source.title).toBe("Mag");
    expect(source.outputHint).toBe("./site");
    expect(source.notes).toHaveLength(2);
  });

  it("reads an introspection file", async () => {
    seed({
      "magidoc.mjs": `export default { introspection: { type: "file", location: "./schema.json" } };\n`,
    });
    const source = await readSource("magidoc", dir);
    expect(source.schema).toEqual(["./schema.json"]);
  });

  it("explains an introspection file without a location", async () => {
    seed({
      "magidoc.mjs": `export default { introspection: { type: "file" } };\n`,
    });
    await expect(readSource("magidoc", dir)).rejects.toThrow(
      /Magidoc introspection type "file" has no schema source.*--schema/,
    );
    const source = await readSource("magidoc", dir, undefined, {
      schemaOverride: true,
    });
    expect(source.schema).toEqual([]);
  });

  it("lets --schema stand in for a schema source the config cannot give", async () => {
    seed({
      "magidoc.mjs": `export default { introspection: { type: "raw", content: "x" }, website: { options: { appTitle: "Raw" } } };\n`,
    });
    const source = await readSource("magidoc", dir, undefined, {
      schemaOverride: true,
    });
    expect(source.title).toBe("Raw");
    expect(source.schema).toEqual([]);
    seed({
      "package.json": "{}",
      "README.md": "# Hi\n",
      "x.graphql": "type Query { a: Int }\n",
    });
    expect(
      await main([
        "--dir",
        dir,
        "--from",
        "magidoc",
        "--schema",
        path.join(dir, "x.graphql"),
        "--yes",
        "--output",
        "docs/api",
        "--framework",
        "generic",
      ]),
    ).toBe(0);
    expect(read(".graphqlrc")).toContain("x.graphql");
  });

  it("converts sdl paths relative to the project, not the config", async () => {
    seed({
      "cfg/magidoc.mjs": `export default { introspection: { type: "sdl", paths: ["schema/*.graphql"] } };\n`,
    });
    const source = await readSource("magidoc", dir, "cfg/magidoc.mjs");
    expect(source.schema).toEqual(["./schema/*.graphql"]);
  });

  it("throws for an introspection type without a schema source", async () => {
    seed({
      "magidoc.mjs": `export default { introspection: { type: "raw", content: "x" } };\n`,
    });
    await expect(readSource("magidoc", dir)).rejects.toThrow(
      'Magidoc introspection type "raw" has no schema source to import — pass --schema',
    );
  });

  it("throws when the config is missing", async () => {
    await expect(readSource("magidoc", dir)).rejects.toThrow(
      /Magidoc config not found/,
    );
  });
});

describe("graphql-docs reader", () => {
  const read1 = async (
    files: Record<string, string>,
    pkg: object | null = null,
  ) => {
    seed(files);
    if (pkg) seed({ "package.json": JSON.stringify(pkg) });
    return readSource("graphql-docs", dir, undefined, {
      schemaOverride: true,
    });
  };

  it("reads filename and output_dir options", async () => {
    const source = await read1({
      Rakefile: `GraphQLDocs.build(filename: 'schema.graphql', output_dir: "./docs")\n`,
    });
    expect(source.schema).toEqual(["./schema.graphql"]);
    expect(source.outputHint).toBe("./docs");
    expect(source.title).toBeUndefined();
  });

  it("only reads filename inside GraphQLDocs.build", async () => {
    const source = await read1({
      Rakefile: `build_report(filename: "report.csv")\nGraphQLDocs.build(filename: "schema.graphql", output_dir: Rails.root.join("docs").to_s)\n`,
    });
    expect(source.schema).toEqual(["./schema.graphql"]);
    expect(source.outputHint).toBe("./docs");
    const none = await read1({
      Rakefile: `build_report(filename: "report.csv")\n`,
    });
    expect(none.schema).toEqual([]);
  });

  it("ignores comments", async () => {
    const source = await read1({
      Rakefile: `# GraphQLDocs.build(filename: "old.graphql")\n=begin\nGraphQLDocs.build(filename: "block.graphql")\n=end\nGraphQLDocs.build(filename: "new.graphql")\n`,
    });
    expect(source.schema).toEqual(["./new.graphql"]);
  });

  it("ignores trailing comments in .env", async () => {
    const env = await read1({
      ".env": "GRAPHQL_SCHEMA_FILE=a.graphql # old b.graphql\n",
    });
    expect(env.schema).toEqual(["./a.graphql"]);
  });

  it("keeps # inside strings", async () => {
    expect(stripComments('a "#{x}" "a#b" # c')).toBe('a "#{x}" "a#b" ');
  });

  it("reads options[:filename] and joins Rails.root.join literals", async () => {
    const source = await read1({
      "lib/tasks/docs.rake": `options[:filename] = Rails.root.join("app/graphql", "schema.graphql").to_s\n`,
    });
    expect(source.schema).toEqual(["./app/graphql/schema.graphql"]);
  });

  it("ignores interpolated paths", async () => {
    const source = await read1({
      Rakefile:
        'GraphQLDocs.build(filename: "#{File.dirname(__FILE__)}/s.graphql")\n',
    });
    expect(source.schema).toEqual([]);
  });

  it("reads Rake::Task invoke arguments", async () => {
    const source = await read1({
      Rakefile: `Rake::Task["graphql-docs:generate"].invoke("app/graphql/schema.graphql","public/api-docs","/api-docs","true")\n`,
    });
    expect(source.schema).toEqual(["./app/graphql/schema.graphql"]);
    expect(source.outputHint).toBe("./public/api-docs");
  });

  it("reads rake task arguments from a Makefile", async () => {
    const source = await read1({
      Makefile:
        "docs:\n\trake graphql-docs:generate[schema.graphql,./docs,/api,true]\n",
    });
    expect(source.schema).toEqual(["./schema.graphql"]);
    expect(source.outputHint).toBe("./docs");
  });

  it("reads GRAPHQL_SCHEMA_FILE from .env and Ruby", async () => {
    const env = await read1({
      ".env":
        'GRAPHQL_SCHEMA_FILE="api/schema.graphql"\nGRAPHQL_OUTPUT_DIR=site\n',
    });
    expect(env.schema).toEqual(["./api/schema.graphql"]);
    expect(env.outputHint).toBe("./site");
    fs.rmSync(path.join(dir, ".env"));
    const ruby = await read1({
      Rakefile:
        'ENV["GRAPHQL_SCHEMA_FILE"] = Rails.root.join("app/graphql/schema.graphql").to_s\n',
    });
    expect(ruby.schema).toEqual(["./app/graphql/schema.graphql"]);
  });

  it("reads the CLI from a package.json script", async () => {
    const source = await read1(
      {},
      { scripts: { docs: "graphql-docs -o out -b /x schema.graphql" } },
    );
    expect(source.schema).toEqual(["./schema.graphql"]);
    expect(source.outputHint).toBe("./out");
  });

  it("reads the CLI from bin scripts", async () => {
    const source = await read1({
      "bin/docs": "#!/bin/sh\ngraphql-docs api.graphql\n",
    });
    expect(source.schema).toEqual(["./api.graphql"]);
    expect(source.outputHint).toBe("./output");
  });

  it("reads chained CLI commands with environment and bundle prefixes", async () => {
    const source = await read1({
      "bin/docs":
        "echo before && GRAPHQL_ENV=prod bundle exec graphql-docs -o out schema.graphql; echo after\n",
    });
    expect(source.schema).toEqual(["./schema.graphql"]);
    expect(source.outputHint).toBe("./out");
  });

  it("reads a Make recipe with the silent @ prefix", async () => {
    const source = await read1({
      Makefile: "docs:\n\t@graphql-docs schema.graphql\n",
    });
    expect(source.schema).toEqual(["./schema.graphql"]);
  });

  it("ignores CLI mentions in comments and non-command positions", async () => {
    const source = await read1({
      Rakefile:
        "# graphql-docs comment.graphql\necho graphql-docs echoed.graphql\n",
    });
    expect(source.schema).toEqual([]);
  });

  it("prefers the options form over later forms", async () => {
    const source = await read1({
      Rakefile: 'GraphQLDocs.build(filename: "a.graphql")\n',
      ".env": "GRAPHQL_SCHEMA_FILE=b.graphql\n",
    });
    expect(source.schema).toEqual(["./a.graphql"]);
  });

  it("hints to dump a Ruby schema class", async () => {
    seed({ Rakefile: "GraphQLDocs.build(schema: MySchema)\n" });
    await expect(readSource("graphql-docs", dir)).rejects.toThrow(
      /Ruby schema class MySchema — dump it to SDL first \(graphql-ruby: rake graphql:schema:idl, or MySchema.to_definition\) and pass --schema <file>\./,
    );
  });

  it("hints when nothing is found", async () => {
    await expect(readSource("graphql-docs", dir)).rejects.toThrow(
      /graphql-docs schema not found — pass --from graphql-docs:<file that calls it> or --schema\./,
    );
  });

  it("reads an explicit file and collects notes", async () => {
    await read1({
      "config/docs.rb": `GraphQLDocs::App.new(schema: S, landing_pages: {}, templates: {}, base_url: "/x")
GraphQLDocs.build(filename: "s.graphql")\n`,
    });
    const explicit = await readSource("graphql-docs", dir, "config/docs.rb");
    expect(explicit.schema).toEqual(["./s.graphql"]);
    expect(explicit.notes).toHaveLength(4);
    await expect(readSource("graphql-docs", dir, "missing.rb")).rejects.toThrow(
      /config not found/,
    );
  });
});

describe("redocly reader", () => {
  const read1 = async (
    files: Record<string, string>,
    pkg: object | null = null,
  ) => {
    seed(files);
    if (pkg) seed({ "package.json": JSON.stringify(pkg) });
    return readSource("redocly", dir, undefined, { schemaOverride: true });
  };

  it("reads the apis roots relative to redocly.yaml", async () => {
    const source = await read1({
      "redocly.yaml":
        "apis:\n  main@v1:\n    root: graphql/schema.graphql\n    graphql:\n      info:\n        title: Per API\ngraphql:\n  info:\n    title: Top\n",
    });
    expect(source.schema).toEqual(["./graphql/schema.graphql"]);
    expect(source.title).toBe("Per API");
    expect(source.outputHint).toBe("graphql");
  });

  it("returns several roots and uses the top-level title", async () => {
    const source = await read1({
      "redocly.yaml":
        "apis:\n  a@v1:\n    root: a.graphql\n  b@v1:\n    root: b.gql\n  c@v1:\n    root: openapi.yaml\ngraphql:\n  info:\n    title: Top\n",
    });
    expect(source.schema).toEqual(["./a.graphql", "./b.gql"]);
    expect(source.title).toBe("Top");
  });

  it("falls back to a bounded walk that skips noise folders", async () => {
    const source = await read1({
      "redocly.yaml": "graphql:\n  showBuiltInScalars: true\n",
      "apis/schema.graphql": "type Query { a: Int }\n",
      "node_modules/x/s.graphql": "",
      ".hidden/s.graphql": "",
      "dist/s.graphql": "",
      "@l10n/fr/s.graphql": "",
      "a/b/c/d/e/f/g/deep.graphql": "",
    });
    expect(source.schema).toEqual(["./apis/schema.graphql"]);
    expect(source.outputHint).toBe("apis");
  });

  it("keeps schema files and skips operation documents in the walk", async () => {
    const source = await read1({
      "redocly.yaml": "graphql:\n  info:\n    title: Shop\n",
      "schema/api.graphql": "type Query { a: Int }\n",
      "src/queries/getA.graphql": "query GetA { a }\n",
    });
    expect(source.schema).toEqual(["./schema/api.graphql"]);
  });

  it("collects notes", async () => {
    const source = await read1({
      "redocly.yaml":
        "apis:\n  a@v1:\n    root: a.graphql\n    graphql:\n      mockServer:\n        url: http://x\ngraphql:\n  info:\n    description: Hi\n",
      "sidebars.yaml": "- page: a.graphql\n",
    });
    const notes = source.notes.join("\n");
    expect(source.notes).toHaveLength(4);
    expect(notes).toContain("Overview page");
    expect(notes).toContain("Sidebars");
    expect(notes).toContain("Mock server");
    expect(notes).toContain("--framework generic");
  });

  it("explains a missing schema and accepts --schema", async () => {
    seed({ "redocly.yaml": "graphql:\n  info:\n    title: T\n" });
    await expect(readSource("redocly", dir)).rejects.toThrow(
      /No GraphQL schema found for Redocly.*--schema\./,
    );
    const source = await readSource("redocly", dir, undefined, {
      schemaOverride: true,
    });
    expect(source.schema).toEqual([]);
  });

  it("reads an explicit config path", async () => {
    await expect(
      readSource("redocly", dir, "docs/redocly.yaml"),
    ).rejects.toThrow(/Redocly config not found/);
    seed({ "docs/redocly.yaml": "apis:\n  a@v1:\n    root: s.graphql\n" });
    const source = await readSource("redocly", dir, "docs/redocly.yaml");
    expect(source.schema).toEqual(["./docs/s.graphql"]);
  });
});

describe("detectSources", () => {
  it("detects Redocly only with GraphQL config", () => {
    seed({ "redocly.yaml": "apis:\n  a@v1:\n    root: openapi.yaml\n" });
    const pkg = { devDependencies: { "@redocly/cli": "1" } };
    expect(detectSources(dir, pkg)).toEqual([]);
    seed({ "redocly.yaml": "apis:\n  a@v1:\n    root: s.graphql\n" });
    expect(detectSources(dir, null)).toEqual(["redocly"]);
    seed({ "redocly.yaml": "graphql:\n  fieldExpandLevel: 1\n" });
    expect(detectSources(dir, null)).toEqual(["redocly"]);
  });

  it("finds tools from dependencies, scripts and files", () => {
    seed({ "magidoc.mjs": "export default {};\n" });
    const pkg = {
      devDependencies: { spectaql: "1" },
    };
    expect(detectSources(dir, pkg)).toEqual(["spectaql", "magidoc"]);
  });

  it("finds graphql-docs from a Gemfile or Gemfile.lock", () => {
    seed({ Gemfile: "source 'https://rubygems.org'\ngem 'graphql-docs'\n" });
    expect(detectSources(dir, null)).toEqual(["graphql-docs"]);
    fs.rmSync(path.join(dir, "Gemfile"));
    seed({ "Gemfile.lock": "GEM\n  specs:\n    graphql-docs (6.0.0)\n" });
    expect(detectSources(dir, null)).toEqual(["graphql-docs"]);
  });

  it("finds nothing in an empty project", () => {
    expect(detectSources(dir, null)).toEqual([]);
  });
});

describe("promptCustomization with a migrated title", () => {
  const { docusaurus } = FRAMEWORKS as Record<string, any>;

  it("keeps the migrated title when customization is declined", async () => {
    mocks.prompts.confirm.mockResolvedValueOnce(false);
    const { title } = await promptCustomization({}, docusaurus, "Imported");
    expect(title).toBe("Imported");
    expect(mocks.prompts.text).not.toHaveBeenCalled();
  });

  it("offers the migrated title as the prompt default", async () => {
    mocks.prompts.confirm.mockResolvedValueOnce(true);
    mocks.prompts.text.mockResolvedValueOnce("");
    const { title } = await promptCustomization({}, docusaurus, "Imported");
    expect(title).toBe("Imported");
    expect(mocks.prompts.text).toHaveBeenCalledWith(
      expect.objectContaining({
        defaultValue: "Imported",
        initialValue: "Imported",
      }),
    );
  });

  it("lets --title win over the migrated title", async () => {
    const { title } = await promptCustomization(
      { title: "Mine", yes: true },
      docusaurus,
      "Imported",
    );
    expect(title).toBe("Mine");
  });
});

describe("buildGraphqlrc with migrated settings", () => {
  const fw = WIRE_FRAMEWORKS as Record<string, any>;

  it("accepts an array schema and loader headers", () => {
    const url = "https://api.example.com/graphql";
    const cfg = buildGraphqlrc({
      descriptor: fw.generic,
      schema: [url, "./other.graphql"],
      loader: {
        ...detectLoader(url),
        options: {
          ...detectLoader(url).options,
          headers: { Authorization: "${GQLMD_HEADER_AUTHORIZATION}" },
        },
      },
      output: "docs/api",
    });
    expect(cfg.schema).toEqual([url, "./other.graphql"]);
    expect(cfg.extensions["graphql-markdown"].loaders.UrlLoader).toEqual({
      module: "@graphql-tools/url-loader",
      options: {
        method: "POST",
        headers: { Authorization: "${GQLMD_HEADER_AUTHORIZATION}" },
      },
    });
    expect(toYaml(cfg)).toContain(
      "schema:\n  - 'https://api.example.com/graphql'\n  - './other.graphql'\n",
    );
  });
});

describe("--from end to end", () => {
  it("wire mode imports the schema and headers from SpectaQL", async () => {
    seed({
      "spectaql.yml": `introspection:
  url: https://api.example.com/graphql
  headers:
    Authorization: Bearer secret
info:
  title: Wired
`,
      "README.md": "# Hi\n",
    });
    expect(
      await main([
        "--dir",
        dir,
        "--from",
        "spectaql",
        "--yes",
        "--output",
        "docs/api",
        "--framework",
        "generic",
      ]),
    ).toBe(0);
    const rc = read(".graphqlrc");
    expect(rc).toContain("schema: 'https://api.example.com/graphql'");
    expect(rc).toContain("Authorization: '${GQLMD_HEADER_AUTHORIZATION}'");
    expect(rc).not.toContain("secret");
    const outro = String(mocks.prompts.outro.mock.calls.at(-1)?.[0]);
    expect(outro).toContain("Migrated from SpectaQL");
    expect(outro).toContain(
      "Migration guide: https://graphql-markdown.dev/docs/guides/migrate#from-spectaql",
    );
    expect(outro).toContain("GQLMD_HEADER_AUTHORIZATION");
    expect(outro).toContain("remove spectaql");
  });

  it("scaffold mode accepts the undefined @spectaql directive", async () => {
    const source = path.join(dir, "source");
    seed({
      "source/package.json": "{}",
      "source/spectaql.yml":
        "introspection:\n  schemaFile: ./schema*.graphql\n",
      "source/schema.graphql":
        'type Query { a: Int @spectaql(options: [{ key: "undocumented", value: "true" }]) }\n',
    });
    vi.spyOn(process, "cwd").mockReturnValue(source);
    const code = await main([
      "--dir",
      path.join(dir, "site"),
      "--from",
      "spectaql",
      "--framework",
      "markdown",
      "--yes",
      "--no-install",
      "--no-git",
      "--no-telemetry",
    ]);
    expect([code, errors()]).toEqual([0, ""]);
    expect(String(mocks.prompts.log.warn.mock.calls.flat())).not.toContain(
      "did not parse",
    );
  });

  it("wire mode warns when an imported schema file does not exist", async () => {
    seed({
      "spectaql.yml": "introspection:\n  schemaFile: ./missing.graphql\n",
      "README.md": "# Hi\n",
    });
    expect(
      await main([
        "--dir",
        dir,
        "--from",
        "spectaql",
        "--yes",
        "--output",
        "docs/api",
        "--framework",
        "generic",
      ]),
    ).toBe(0);
    expect(String(mocks.prompts.log.warn.mock.calls.flat())).toContain(
      "SpectaQL schema file not found: ./missing.graphql",
    );
    expect(read(".graphqlrc")).toContain("missing.graphql");
  });

  it("wire mode reads the --from config path from the current folder", async () => {
    seed({
      "proj/spectaql.yml":
        "introspection:\n  url: https://api.example.com/graphql\n",
      "proj/README.md": "# Hi\n",
    });
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    expect(
      await main([
        "--dir",
        path.join(dir, "proj"),
        "--from",
        "spectaql:proj/spectaql.yml",
        "--yes",
        "--output",
        "docs/api",
        "--framework",
        "generic",
        "--dry-run",
      ]),
    ).toBe(0);
    expect(errors()).toBe("");
    expect(String(mocks.prompts.note.mock.calls.flat())).toContain(
      "https://api.example.com/graphql",
    );
  });

  it("names the config path that was tried when it is missing", async () => {
    await expect(
      readSource("spectaql", dir, "nope/spectaql.yml"),
    ).rejects.toThrow(/config not found: .*nope\/spectaql\.yml/);
    await expect(
      readSource("magidoc", dir, "nope/magidoc.mjs"),
    ).rejects.toThrow(/config not found: .*nope\/magidoc\.mjs/);
    await expect(
      readSource("redocly", dir, "nope/redocly.yaml"),
    ).rejects.toThrow(/config not found: .*nope\/redocly\.yaml/);
    await expect(
      readSource("graphql-docs", dir, "nope/Rakefile"),
    ).rejects.toThrow(/config not found: .*nope\/Rakefile/);
  });

  it("wire mode drops imported headers when --schema replaces the source", async () => {
    seed({
      "spectaql.yml": `introspection:
  url: https://api.example.com/graphql
  headers:
    Authorization: Bearer secret
`,
      "README.md": "# Hi\n",
    });
    expect(
      await main([
        "--dir",
        dir,
        "--from",
        "spectaql",
        "--schema",
        "https://b.example/graphql",
        "--yes",
        "--output",
        "docs/api",
        "--framework",
        "generic",
      ]),
    ).toBe(0);
    const rc = read(".graphqlrc");
    expect(rc).toContain("https://b.example/graphql");
    expect(rc).not.toContain("headers:");
    expect(rc).not.toContain("GQLMD_HEADER");
    expect(String(mocks.prompts.log.warn.mock.calls.flat())).toContain(
      "--schema replaces its schema source",
    );
  });

  it("scaffold mode drops imported headers when --schema replaces the source", async () => {
    const source = path.join(dir, "source");
    seed({
      "source/package.json": "{}",
      "source/spectaql.yml": `introspection:
  url: https://api.example.com/graphql
  headers:
    Authorization: Bearer secret
`,
    });
    vi.spyOn(process, "cwd").mockReturnValue(source);
    const site = path.join(dir, "site");
    expect(
      await main([
        "--dir",
        site,
        "--from",
        "spectaql",
        "--schema",
        "https://b.example/graphql",
        "--framework",
        "docusaurus",
        "--yes",
        "--no-install",
        "--no-git",
      ]),
    ).toBe(0);
    const rc = fs.readFileSync(path.join(site, ".graphqlrc"), "utf8");
    expect(rc).toContain("https://b.example/graphql");
    expect(rc).not.toContain("headers:");
    expect(rc).not.toContain("GQLMD_HEADER");
  });

  it("wire mode loads an undefined @spectaql directive with assumeValidSDL", async () => {
    seed({
      "spectaql.yml": "introspection:\n  schemaFile: api.graphql\n",
      "api.graphql":
        'type Query { a: Int @spectaql(options: [{ key: "undocumented", value: "true" }]) }\n',
      "README.md": "# Hi\n",
    });
    expect(
      await main([
        "--dir",
        dir,
        "--from",
        "spectaql",
        "--yes",
        "--output",
        "docs/api",
        "--framework",
        "generic",
      ]),
    ).toBe(0);
    const rc = read(".graphqlrc");
    expect(rc).toContain("GraphQLFileLoader:");
    expect(rc).toContain("module: '@graphql-tools/graphql-file-loader'");
    expect(rc).toContain("assumeValidSDL: true");
    expect(String(mocks.prompts.log.warn.mock.calls.flat())).toContain(
      "1 schema item(s)",
    );
  });

  it("names every detected tool and imports none when several are found", async () => {
    seed({
      "package.json": JSON.stringify({ devDependencies: { spectaql: "1" } }),
      "redocly.yaml": "graphql:\n  fieldExpandLevel: 1\n",
      "README.md": "# Hi\n",
    });
    // Later prompts are unmocked; only the detection step matters here.
    await main([
      "--dir",
      dir,
      "--output",
      "docs/api",
      "--framework",
      "generic",
    ]).catch(() => {
      return undefined;
    });
    expect(String(mocks.prompts.log.info.mock.calls)).toContain(
      "Detected SpectaQL, Redocly — rerun with --from <tool> to import settings.",
    );
    expect(mocks.prompts.confirm).not.toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("Import") }),
    );
  });

  it("never offers to run a detected magidoc.mjs", async () => {
    seed({
      "magidoc.mjs":
        'import fs from "node:fs";\nfs.writeFileSync(new URL("./ran", import.meta.url), "");\nexport default {};\n',
      "README.md": "# Hi\n",
    });
    // Later prompts are unmocked; only the detection step matters here.
    await main([
      "--dir",
      dir,
      "--output",
      "docs/api",
      "--framework",
      "generic",
    ]).catch(() => {
      return undefined;
    });
    expect(mocks.prompts.confirm).not.toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("Magidoc") }),
    );
    expect(String(mocks.prompts.log.info.mock.calls)).toContain(
      "rerun with --from magidoc",
    );
    expect(fs.existsSync(path.join(dir, "ran"))).toBe(false);
  });

  it("warns before running magidoc.mjs on --from magidoc", async () => {
    seed({
      "magidoc.mjs":
        'export default { introspection: { type: "url", url: "https://api.example.com/graphql" } };\n',
      "README.md": "# Hi\n",
    });
    expect(
      await main([
        "--dir",
        dir,
        "--from",
        "magidoc",
        "--yes",
        "--output",
        "docs/api",
        "--framework",
        "generic",
      ]),
    ).toBe(0);
    expect(String(mocks.prompts.log.warn.mock.calls)).toContain(
      "runs it as code",
    );
    expect(mocks.prompts.confirm).not.toHaveBeenCalled();
  });

  it("asks before running magidoc.mjs and stops when declined", async () => {
    seed({
      "magidoc.mjs":
        'import fs from "node:fs";\nfs.writeFileSync(new URL("./ran", import.meta.url), "");\nexport default {};\n',
      "README.md": "# Hi\n",
    });
    // The first confirm continues in the existing project; the second is ours.
    mocks.prompts.confirm.mockResolvedValueOnce(true).mockResolvedValue(false);
    expect(
      await main([
        "--dir",
        dir,
        "--existing",
        "--from",
        "magidoc",
        "--output",
        "docs/api",
        "--framework",
        "generic",
        "--schema",
        "https://api.example.com/graphql",
      ]),
    ).toBe(1);
    expect(mocks.prompts.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("runs it as code"),
        initialValue: false,
      }),
    );
    expect(fs.existsSync(path.join(dir, "ran"))).toBe(false);
    expect(fs.existsSync(path.join(dir, ".graphqlrc"))).toBe(false);
  });

  it("wire mode fails on an unknown tool", async () => {
    seed({ "README.md": "# Hi\n" });
    expect(await main(["--dir", dir, "--from", "nope", "--yes"])).toBe(1);
    expect(errors()).toContain('Invalid --from "nope"');
  });

  it("wire mode rejects schema sources of different kinds", async () => {
    seed({
      "package.json": "{}",
      "README.md": "# Hi\n",
      "spectaql.yml":
        "introspection:\n  schemaFile:\n    - a.graphql\n    - b.json\n",
    });
    expect(
      await main([
        "--dir",
        dir,
        "--from",
        "spectaql",
        "--yes",
        "--output",
        "docs/api",
        "--framework",
        "generic",
      ]),
    ).toBe(1);
    expect(errors()).toContain(
      "SpectaQL lists schema sources of different kinds (file, json) — pass --schema with one of them.",
    );
  });

  it("scaffold mode takes title and headers from the source", async () => {
    const source = path.join(dir, "source");
    seed({
      "source/package.json": "{}",
      "source/spectaql.yml": `introspection:
  url: https://api.example.com/graphql
  headers:
    Authorization: Bearer secret
info:
  title: Scaffolded
`,
    });
    vi.spyOn(process, "cwd").mockReturnValue(source);
    const site = path.join(dir, "site");
    expect(
      await main([
        "--dir",
        site,
        "--from",
        "spectaql",
        "--framework",
        "docusaurus",
        "--yes",
        "--no-install",
        "--no-git",
      ]),
    ).toBe(0);
    const rc = fs.readFileSync(path.join(site, ".graphqlrc"), "utf8");
    expect(rc).toContain("headers:");
    expect(rc).toContain("Authorization: '${GQLMD_HEADER_AUTHORIZATION}'");
    expect(rc).not.toContain("secret");
    expect(
      fs.readFileSync(path.join(site, "docusaurus.config.js"), "utf8"),
    ).toContain("Scaffolded");
    expect(String(mocks.prompts.outro.mock.calls.at(-1)?.[0])).toContain(
      "GQLMD_HEADER_AUTHORIZATION",
    );
  });

  it("scaffold mode expands a glob that matches one file", async () => {
    const source = path.join(dir, "source");
    seed({
      "source/spectaql.yml":
        "introspection:\n  schemaFile: ./schema/*.graphql\n",
      "source/schema/api.graphql": "type Query { a: Int }\n",
    });
    vi.spyOn(process, "cwd").mockReturnValue(source);
    const site = path.join(dir, "site");
    expect(
      await main([
        "--dir",
        site,
        "--from",
        "spectaql",
        "--framework",
        "docusaurus",
        "--yes",
        "--no-install",
        "--no-git",
      ]),
    ).toBe(0);
    expect(
      fs.readFileSync(path.join(site, "schema/schema.graphql"), "utf8"),
    ).toContain("a: Int");
  });

  it("scaffold mode keeps an existing file whose name looks like a glob", async () => {
    const source = path.join(dir, "source");
    seed({
      "source/spectaql.yml":
        "introspection:\n  schemaFile: ./app/[slug]/schema.graphql\n",
      "source/app/[slug]/schema.graphql": "type Query { slug: Int }\n",
    });
    vi.spyOn(process, "cwd").mockReturnValue(source);
    const site = path.join(dir, "site");
    expect(
      await main([
        "--dir",
        site,
        "--from",
        "spectaql",
        "--framework",
        "docusaurus",
        "--yes",
        "--no-install",
        "--no-git",
      ]),
    ).toBe(0);
    expect(
      fs.readFileSync(path.join(site, "schema/schema.graphql"), "utf8"),
    ).toContain("slug: Int");
  });

  it("scaffold mode refuses a glob that matches several files", async () => {
    const source = path.join(dir, "source");
    seed({
      "source/spectaql.yml":
        "introspection:\n  schemaFile: ./schema/*.graphql\n",
      "source/schema/a.graphql": "type Query { a: Int }\n",
      "source/schema/b.graphql": "type Query { b: Int }\n",
    });
    vi.spyOn(process, "cwd").mockReturnValue(source);
    expect(
      await main([
        "--dir",
        path.join(dir, "site"),
        "--from",
        "spectaql",
        "--yes",
        "--no-install",
        "--no-git",
      ]),
    ).toBe(1);
    expect(errors()).toContain(
      "schema glob ./schema/*.graphql matches 2 files",
    );
  });

  it("scaffold mode refuses several schema sources", async () => {
    const source = path.join(dir, "source");
    seed({
      "source/spectaql.yml":
        "introspection:\n  schemaFile:\n    - a.graphql\n    - b.graphql\n",
    });
    vi.spyOn(process, "cwd").mockReturnValue(source);
    expect(
      await main([
        "--dir",
        path.join(dir, "new-site"),
        "--from",
        "spectaql",
        "--yes",
        "--no-install",
        "--no-git",
      ]),
    ).toBe(1);
    expect(errors()).toContain("lists several schema sources");
  });
});

describe("graphql-docs in a Ruby-only project", () => {
  it("wires without a package.json and removes the gem with bundler", async () => {
    seed({
      Gemfile: 'gem "graphql-docs"\n',
      Rakefile: 'GraphQLDocs.build(filename: "schema.graphql")\n',
      "schema.graphql": "type Query { a: Int }\n",
    });
    expect(
      await main([
        "--dir",
        dir,
        "--from",
        "graphql-docs",
        "--existing",
        "--framework",
        "generic",
        "--output",
        "docs/api",
        "--yes",
      ]),
    ).toBe(0);
    expect(read(".graphqlrc")).toContain("schema: './schema.graphql'");
    expect(fs.existsSync(path.join(dir, "package.json"))).toBe(false);
    const outro = String(mocks.prompts.outro.mock.calls.at(-1)?.[0]);
    expect(outro).toContain("Migrated from graphql-docs");
    expect(outro).toContain("/docs/guides/migrate#from-graphql-docs");
    expect(outro).toContain("bundle remove graphql-docs");
  });
});

describe("redocly end to end", () => {
  it("wires a Redocly project", async () => {
    seed({
      "redocly.yaml": "apis:\n  a@v1:\n    root: apis/schema.graphql\n",
      "apis/schema.graphql": "type Query { a: Int }\n",
      "package.json": JSON.stringify({
        devDependencies: { "@redocly/realm": "1" },
      }),
    });
    expect(
      await main([
        "--dir",
        dir,
        "--from",
        "redocly",
        "--existing",
        "--framework",
        "generic",
        "--output",
        "docs/api",
        "--yes",
      ]),
    ).toBe(0);
    expect(read(".graphqlrc")).toContain("schema: './apis/schema.graphql'");
    const outro = String(mocks.prompts.outro.mock.calls.at(-1)?.[0]);
    expect(outro).toContain("Migrated from Redocly");
    expect(outro).not.toContain("Remove Redocly");
    expect(outro).not.toContain("@redocly/realm");
  });
});
