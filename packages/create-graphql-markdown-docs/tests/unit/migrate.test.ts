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

import { main } from "../../lib/create.mjs";
import { WIRE_FRAMEWORKS } from "../../lib/frameworks/index.mjs";
import { toEnvHeaders } from "../../lib/migrate/headers.mjs";
import {
  detectSources,
  parseFromFlag,
  readSource,
} from "../../lib/migrate/index.mjs";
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
    }).toThrow(/Invalid --from "swagger" — expected one of: spectaql, dociql/);
  });
});

describe("scripts helpers", () => {
  it("tokenizes quotes", () => {
    expect(tokenize(`graphdoc -x "A: b c" -x 'D: e'`)).toEqual([
      "graphdoc",
      "-x",
      "A: b c",
      "-x",
      "D: e",
    ]);
  });

  it("finds an invocation and stops at a separator", () => {
    const pkg = { scripts: { docs: "echo hi && spectaql -c a.yml && echo" } };
    expect(findInvocation(pkg, "spectaql")).toEqual(["-c", "a.yml"]);
    expect(findInvocation(pkg, "dociql")).toBeUndefined();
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
    });
  });

  it("uppercases and replaces non-alphanumerics", () => {
    expect(toEnvHeaders({ "x-api.key": "v" }).envVars).toEqual([
      "GQLMD_HEADER_X_API_KEY",
    ]);
  });
});

describe("spectaql reader", () => {
  const config = `introspection:
  schemaFile: ../schema/api.graphql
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

  it("reads schema, headers, title, notes and converts paths", async () => {
    seed({ "config/spectaql.yml": config });
    const source = await readSource("spectaql", dir, "config/spectaql.yml");
    expect(source.schema).toEqual([
      "./schema/api.graphql",
      "https://api.example.com/graphql",
    ]);
    expect(source.headers).toEqual({ Authorization: "Bearer secret" });
    expect(source.title).toBe("My API");
    expect(source.outputHint).toBe("./config/build/docs");
    expect(source.notes).toEqual([
      "Intro content: move it to a page of your docs site",
      "servers have no equivalent: document endpoints on a page",
    ]);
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

describe("dociql reader", () => {
  it("accepts a plain URL introspection and reports domains", async () => {
    seed({
      "dociql.yml":
        "introspection: https://api.example.com/graphql\ndomains:\n  - name: a\n",
    });
    const source = await readSource("dociql", dir);
    expect(source.label).toBe("DociQL");
    expect(source.schema).toEqual(["https://api.example.com/graphql"]);
    expect(source.notes).toContain(
      "Use cases (domains): move them to pages of your docs site",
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

  it("converts sdl paths relative to the config", async () => {
    seed({
      "cfg/magidoc.mjs": `export default { introspection: { type: "sdl", paths: ["../schema/*.graphql"] } };\n`,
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

describe("graphdoc reader", () => {
  it("merges package.json config with script flags", async () => {
    seed({
      "package.json": JSON.stringify({
        graphdoc: {
          endpoint: "https://a.example.com/graphql",
          output: "./old",
        },
        scripts: {
          docs: `graphdoc -e https://b.example.com/graphql -o ./docs/schema -x "Authorization: Bearer t"`,
        },
      }),
    });
    const source = await readSource("graphdoc", dir);
    expect(source.schema).toEqual(["https://b.example.com/graphql"]);
    expect(source.headers).toEqual({ Authorization: "Bearer t" });
    expect(source.outputHint).toBe("./docs/schema");
  });

  it("falls back to ./schema.json", async () => {
    seed({ "package.json": "{}", "schema.json": "{}" });
    expect((await readSource("graphdoc", dir)).schema).toEqual([
      "./schema.json",
    ]);
  });

  it("throws without any schema", async () => {
    seed({ "package.json": "{}" });
    await expect(readSource("graphdoc", dir)).rejects.toThrow(
      /no endpoint or schema file/,
    );
  });
});

describe("docusaurus-graphql-plugin reader", () => {
  it("reads the plugin options as text", async () => {
    seed({
      "docusaurus.config.ts": `export default {
  plugins: [
    [
      "docusaurus-graphql-plugin",
      {
        schema: "./schema/api.graphql",
        routeBasePath: "/docs/graphql/",
      },
    ],
  ],
};
`,
    });
    const source = await readSource("docusaurus-graphql-plugin", dir);
    expect(source.schema).toEqual(["./schema/api.graphql"]);
    expect(source.framework).toBe("docusaurus");
    expect(source.outputHint).toBe("docs/graphql");
    expect(source.notes).toHaveLength(1);
  });

  it("defaults the route and throws without the entry", async () => {
    seed({
      "docusaurus.config.js": `module.exports = { plugins: ['docusaurus-graphql-plugin', { schema: 'schema.graphql' }] };\n`,
    });
    const source = await readSource("docusaurus-graphql-plugin", dir);
    expect(source.schema).toEqual(["./schema.graphql"]);
    expect(source.outputHint).toBe("docs/api");

    fs.rmSync(path.join(dir, "docusaurus.config.js"));
    seed({ "docusaurus.config.js": "module.exports = {};\n" });
    await expect(readSource("docusaurus-graphql-plugin", dir)).rejects.toThrow(
      /no "docusaurus-graphql-plugin" entry/,
    );
  });

  it("throws when there is no docusaurus config", async () => {
    await expect(readSource("docusaurus-graphql-plugin", dir)).rejects.toThrow(
      /docusaurus.config not found/,
    );
  });
});

describe("graphql-markdown (exogen) reader", () => {
  it("reads the CLI invocation", async () => {
    seed({
      "package.json": JSON.stringify({
        devDependencies: { "graphql-markdown": "^6.0.0" },
        scripts: {
          docs: `graphql-markdown schema.graphql --title "My API" --header Authorization=abc --update-file docs/API.md`,
        },
      }),
    });
    const source = await readSource("graphql-markdown-exogen", dir);
    expect(source.schema).toEqual(["./schema.graphql"]);
    expect(source.title).toBe("My API");
    expect(source.headers).toEqual({ Authorization: "abc" });
    expect(source.outputHint).toBe("docs/API.md");
  });

  it("throws without the dependency", async () => {
    seed({ "package.json": "{}" });
    await expect(readSource("graphql-markdown-exogen", dir)).rejects.toThrow(
      /does not list "graphql-markdown"/,
    );
  });
});

describe("detectSources", () => {
  it("finds tools from dependencies, scripts and files", () => {
    seed({ "magidoc.mjs": "export default {};\n" });
    const pkg = {
      devDependencies: { spectaql: "1", "docusaurus-graphql-plugin": "1" },
      scripts: { docs: "graphdoc -e x" },
    };
    expect(detectSources(dir, pkg)).toEqual([
      "spectaql",
      "magidoc",
      "graphdoc",
      "docusaurus-graphql-plugin",
    ]);
  });

  it("finds nothing in an empty project", () => {
    expect(detectSources(dir, null)).toEqual([]);
  });
});

describe("buildGraphqlrc with migrated settings", () => {
  const fw = WIRE_FRAMEWORKS as Record<string, any>;

  it("accepts an array schema and loader headers", () => {
    const url = "https://api.example.com/graphql";
    const cfg = buildGraphqlrc({
      descriptor: fw.generic,
      schema: [url, "./other.graphql"],
      loader: detectLoader(url),
      output: "docs/api",
      headers: { Authorization: "${GQLMD_HEADER_AUTHORIZATION}" },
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
    expect(outro).toContain("GQLMD_HEADER_AUTHORIZATION");
    expect(outro).toContain("remove spectaql");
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
  });

  it("wire mode fails on an unknown tool", async () => {
    seed({ "README.md": "# Hi\n" });
    expect(await main(["--dir", dir, "--from", "nope", "--yes"])).toBe(1);
    expect(errors()).toContain('Invalid --from "nope"');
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
