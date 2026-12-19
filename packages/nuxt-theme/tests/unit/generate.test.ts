import { join } from "node:path";
import { describe, it, expect, vi, beforeEach } from "vitest";

const runGraphQLMarkdown = vi.fn(async (..._args: unknown[]) => {
  return { outputDir: join("./content", "api-reference") };
});

const watchGraphQLMarkdown = vi.fn(async (..._args: unknown[]) => {
  return { close: async () => {} };
});

vi.mock("@graphql-markdown/cli", () => {
  return {
    watchGraphQLMarkdown: async (...args: unknown[]) => {
      return watchGraphQLMarkdown(...args);
    },
    runGraphQLMarkdown: async (...args: unknown[]) => {
      return runGraphQLMarkdown(...args);
    },
  };
});

const rename = vi.fn(async () => {});

vi.mock("node:fs/promises", () => {
  return {
    rename: async (...args: unknown[]) => {
      return rename(...args);
    },
  };
});

vi.mock("@nuxt/kit", () => {
  return {
    useLogger: () => {
      return { info: vi.fn(), error: vi.fn(), warn: vi.fn() };
    },
  };
});

const { createGenerateDocs, combineGenerateDocs } =
  await import("../../generate");

describe("createGenerateDocs", () => {
  beforeEach(() => {
    runGraphQLMarkdown.mockClear();
    rename.mockClear();
    watchGraphQLMarkdown.mockClear();
  });

  it("passes the nuxt telemetry trigger", async () => {
    await createGenerateDocs({ schema: "./schema.graphql" })();

    expect(runGraphQLMarkdown.mock.calls[0]![3]).toMatchObject({
      trigger: "nuxt",
    });
  });

  it("forwards a custom homepage and stores it as generated.md", async () => {
    const generate = createGenerateDocs({
      schema: "./schema.graphql",
      homepage: "./docs/intro.md",
    });
    await generate();

    const [options] = runGraphQLMarkdown.mock.calls[0]!;
    expect(options.homepage).toBe("./docs/intro.md");
    expect(rename).toHaveBeenCalledTimes(1);
    expect(rename).toHaveBeenCalledWith(
      join("./content", "api-reference", "intro.md"),
      join("./content", "api-reference", "generated.md"),
    );
  });

  it("renames the homepage in the output directory resolved by GraphQL-Markdown", async () => {
    // e.g. rootPath/baseURL set in GraphQL Config rather than in the module options
    runGraphQLMarkdown.mockResolvedValueOnce({
      outputDir: join("./docs", "graphql"),
    });
    await createGenerateDocs({
      schema: "./schema.graphql",
      homepage: "./docs/intro.md",
    })();

    expect(rename).toHaveBeenCalledWith(
      join("./docs", "graphql", "intro.md"),
      join("./docs", "graphql", "generated.md"),
    );
  });

  it("skips the rename when core did not render the homepage (ENOENT)", async () => {
    rename.mockRejectedValueOnce(
      Object.assign(new Error("missing"), { code: "ENOENT" }),
    );
    const generate = createGenerateDocs({
      schema: "./schema.graphql",
      homepage: "./docs/intro.md",
    });

    await expect(generate()).resolves.toBeUndefined();
  });

  it("fails generation when the homepage rename fails for another reason", async () => {
    rename.mockRejectedValueOnce(
      Object.assign(new Error("denied"), { code: "EACCES" }),
    );
    const generate = createGenerateDocs({
      schema: "./schema.graphql",
      homepage: "./docs/intro.md",
    });

    await expect(generate()).rejects.toThrow(
      "GraphQL Markdown generation failed",
    );
  });

  it("does not rename a homepage already named generated.md", async () => {
    const generate = createGenerateDocs({
      schema: "./schema.graphql",
      homepage: "./docs/generated.md",
    });
    await generate();

    expect(rename).not.toHaveBeenCalled();
  });

  it("forwards `homepage: false` without renaming anything", async () => {
    const generate = createGenerateDocs({
      schema: "./schema.graphql",
      homepage: false,
    });
    await generate();

    const [options] = runGraphQLMarkdown.mock.calls[0]!;
    expect(options.homepage).toBe(false);
    expect(rename).not.toHaveBeenCalled();
  });

  it("omits `homepage` from options when not provided", async () => {
    const generate = createGenerateDocs({ schema: "./schema.graphql" });
    await generate();

    const [options] = runGraphQLMarkdown.mock.calls[0]!;
    expect(options).not.toHaveProperty("homepage");
    expect(rename).not.toHaveBeenCalled();
  });

  it("forwards `telemetry: false` to runGraphQLMarkdown", async () => {
    const generate = createGenerateDocs({
      schema: "./schema.graphql",
      telemetry: false,
    });
    await generate();

    const [options] = runGraphQLMarkdown.mock.calls[0]!;
    expect(options.telemetry).toBe(false);
  });

  // Unset options are omitted, so core applies GraphQL Config or the theme defaults
  it.each([
    "telemetry",
    "decorators",
    "baseURL",
    "rootPath",
    "formatter",
    "loaders",
    "printTypeOptions",
  ])("omits `%s` from options when not provided", async (key) => {
    const generate = createGenerateDocs({ schema: "./schema.graphql" });
    await generate();

    const [options] = runGraphQLMarkdown.mock.calls[0]!;
    expect(options).not.toHaveProperty(key);
  });

  it("forwards `pretty` and `groupByDirective` to runGraphQLMarkdown", async () => {
    const generate = createGenerateDocs({
      schema: "./schema.graphql",
      pretty: true,
      groupByDirective: { directive: "group", field: "name" },
    });
    await generate();

    const [options] = runGraphQLMarkdown.mock.calls[0]!;
    expect(options.pretty).toBe(true);
    expect(options.groupByDirective).toEqual({
      directive: "group",
      field: "name",
    });
  });

  it("keeps the theme's linkRoot even when a cast option tries to override it", async () => {
    const generate = createGenerateDocs({
      schema: "./schema.graphql",
      linkRoot: "/other/",
    } as never);
    await generate();

    const [options] = runGraphQLMarkdown.mock.calls[0]!;
    expect(options.linkRoot).toBe("/");
  });

  it("returns a callable function", () => {
    const generate = createGenerateDocs({ schema: "./schema.graphql" });
    expect(typeof generate).toBe("function");
  });

  it("passes the theme defaults as context defaults, not as options", async () => {
    const generate = createGenerateDocs({ schema: "./schema.graphql" });
    await generate();

    expect(runGraphQLMarkdown).toHaveBeenCalledTimes(1);
    const [options, , , context] = runGraphQLMarkdown.mock.calls[0]!;

    expect(options).toEqual({ schema: "./schema.graphql", linkRoot: "/" });
    expect(context.defaults).toMatchObject({
      rootPath: "./content",
      baseURL: "api-reference",
      loaders: { GraphQLFileLoader: "@graphql-tools/graphql-file-loader" },
      printTypeOptions: { parentTypePrefix: false, typeBadges: true },
    });
    // Absolute path (no file:// scheme) passes core's scheme validation.
    // Loaded by a native import() from node_modules, where Node will not strip
    // types — the default must stay plain JS.
    expect(context.defaults.formatter).toMatch(/formatter\.mjs$/);
    expect(context.defaults.formatter).not.toMatch(/^file:\/\//);
    expect(context.defaults.formatter).toMatch(/^\//);
  });

  it("forwards only the user printTypeOptions (defaults are merged by core)", async () => {
    const generate = createGenerateDocs({
      schema: "./schema.graphql",
      printTypeOptions: { exampleSection: { directive: "example" } },
    });
    await generate();

    const [options] = runGraphQLMarkdown.mock.calls[0]!;
    expect(options.printTypeOptions).toEqual({
      exampleSection: { directive: "example" },
    });
  });

  it("passes through hierarchy untouched", async () => {
    const generate = createGenerateDocs({
      schema: "./schema.graphql",
      printTypeOptions: { hierarchy: "entity" },
    });
    await generate();

    const [options] = runGraphQLMarkdown.mock.calls[0]!;
    expect(options.printTypeOptions).toEqual({
      hierarchy: "entity",
    });
  });

  it("passes through the object form of hierarchy (customized api group names) untouched", async () => {
    const hierarchy = { api: { operations: "api" } };
    const generate = createGenerateDocs({
      schema: "./schema.graphql",
      printTypeOptions: { hierarchy },
    });
    await generate();

    const [options] = runGraphQLMarkdown.mock.calls[0]!;
    expect(options.printTypeOptions).toEqual({
      hierarchy,
    });
  });

  it("passes through decorators untouched, with no default", async () => {
    const decorators = {
      customTag: {
        predicate: () => {
          return true;
        },
        position: { into: "tags" as const },
        render: () => {
          return "custom";
        },
      },
    };
    const generate = createGenerateDocs({
      schema: "./schema.graphql",
      decorators,
    });
    await generate();

    const [options] = runGraphQLMarkdown.mock.calls[0]!;
    expect(options.decorators).toBe(decorators);
  });

  it("respects an explicit rootPath, loaders, and formatter override", async () => {
    const generate = createGenerateDocs({
      schema: "./schema.graphql",
      rootPath: "./custom-content",
      loaders: { CustomLoader: "@custom/loader" },
      formatter: "custom-formatter.ts",
    });
    await generate();

    const [options] = runGraphQLMarkdown.mock.calls[0]!;
    expect(options.rootPath).toBe("./custom-content");
    expect(options.loaders).toEqual({ CustomLoader: "@custom/loader" });
    expect(options.formatter).toBe("custom-formatter.ts");
  });

  it("wraps a generation failure in a descriptive error", async () => {
    runGraphQLMarkdown.mockRejectedValueOnce(new Error("boom"));
    const generate = createGenerateDocs({ schema: "./schema.graphql" });

    await expect(generate()).rejects.toThrow(
      "GraphQL Markdown generation failed",
    );
  });

  it("passes through a custom baseURL when provided", async () => {
    const generate = createGenerateDocs({
      schema: "./schema.graphql",
      baseURL: "custom-root",
    });
    await generate();

    const [options] = runGraphQLMarkdown.mock.calls[0]!;
    expect(options.baseURL).toBe("custom-root");
  });
});

const runInfo = {
  reasons: [],
  skipped: false,
  pages: 1,
  written: 1,
  removed: 0,
  outputDir: join("./content", "api-reference"),
};

describe("createGenerateDocs().watch", () => {
  beforeEach(() => {
    watchGraphQLMarkdown.mockClear();
    rename.mockClear();
  });

  it("forwards options, context and consola to the watch engine", async () => {
    const onRestartRequired = vi.fn();
    await createGenerateDocs({ schema: "./schema.graphql" }).watch({
      onRestartRequired,
    });

    const [options, cliOptions, logger, context, hooks] = watchGraphQLMarkdown
      .mock.calls[0]! as any[];
    expect(options).toEqual({ schema: "./schema.graphql", linkRoot: "/" });
    expect(cliOptions).toEqual({});
    expect(logger).toEqual(expect.any(String));
    expect(context).toMatchObject({ trigger: "nuxt" });
    expect(context.defaults.rootPath).toBe("./content");
    expect(hooks.onRestartRequired).toBe(onRestartRequired);
  });

  it("disables telemetry when restarted", async () => {
    await createGenerateDocs({ schema: "./schema.graphql" }).watch({
      restarted: true,
    });

    expect(watchGraphQLMarkdown.mock.calls[0]![1]).toEqual({
      telemetry: false,
    });
  });

  it("renames the homepage after a run that wrote pages", async () => {
    await createGenerateDocs({
      schema: "./schema.graphql",
      homepage: "./docs/intro.md",
    }).watch();
    const { onAfterRun } = watchGraphQLMarkdown.mock.calls[0]![4] as any;

    onAfterRun({ ...runInfo, written: 0 });
    await vi.waitFor(() => {
      return expect(rename).not.toHaveBeenCalled();
    });

    onAfterRun(runInfo);
    await vi.waitFor(() => {
      return expect(rename).toHaveBeenCalledTimes(1);
    });
    expect(rename).toHaveBeenCalledWith(
      join("./content", "api-reference", "intro.md"),
      join("./content", "api-reference", "generated.md"),
    );
  });

  it("logs, and does not throw, when the rename fails after a run", async () => {
    rename.mockRejectedValueOnce(
      Object.assign(new Error("denied"), { code: "EACCES" }),
    );
    await createGenerateDocs({
      schema: "./schema.graphql",
      homepage: "./docs/intro.md",
    }).watch();
    const { onAfterRun } = watchGraphQLMarkdown.mock.calls[0]![4] as any;

    expect(() => {
      return onAfterRun(runInfo);
    }).not.toThrow();
    await vi.waitFor(() => {
      return expect(rename).toHaveBeenCalledTimes(1);
    });
  });

  it("delegates close() to the watch session", async () => {
    const close = vi.fn(async () => {});
    watchGraphQLMarkdown.mockResolvedValueOnce({ close });
    const handle = await createGenerateDocs({
      schema: "./schema.graphql",
    }).watch();

    await handle.close();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("waits for the first run's homepage rename before resolving", async () => {
    let finishRename: () => void = () => {};
    rename.mockImplementationOnce(async () => {
      await new Promise<void>((done) => {
        finishRename = done;
      });
    });
    watchGraphQLMarkdown.mockImplementationOnce(async (...args: unknown[]) => {
      (args[4] as any).onAfterRun(runInfo);
      return { close: async () => {} };
    });
    let resolved = false;
    const pending = createGenerateDocs({
      schema: "./schema.graphql",
      homepage: "./docs/intro.md",
    })
      .watch()
      .then(() => {
        resolved = true;
      });

    await vi.waitFor(() => {
      return expect(rename).toHaveBeenCalledTimes(1);
    });
    await Promise.resolve();
    expect(resolved).toBe(false);

    finishRename();
    await pending;
    expect(resolved).toBe(true);
  });

  it("closes the session and rejects when the first run's rename fails", async () => {
    const close = vi.fn(async () => {});
    rename.mockRejectedValueOnce(
      Object.assign(new Error("denied"), { code: "EACCES" }),
    );
    watchGraphQLMarkdown.mockImplementationOnce(async (...args: unknown[]) => {
      (args[4] as any).onAfterRun(runInfo);
      return { close };
    });

    await expect(
      createGenerateDocs({
        schema: "./schema.graphql",
        homepage: "./docs/intro.md",
      }).watch(),
    ).rejects.toThrow("GraphQL Markdown generation failed");
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("wraps a first-run failure", async () => {
    watchGraphQLMarkdown.mockRejectedValueOnce(new Error("boom"));

    await expect(
      createGenerateDocs({ schema: "./schema.graphql" }).watch(),
    ).rejects.toThrow("GraphQL Markdown generation failed");
  });
});

describe("combineGenerateDocs", () => {
  const makeGenerator = (name: string, order: string[]) => {
    const close = vi.fn(async () => {
      order.push(`close ${name}`);
    });
    const generate = Object.assign(
      async () => {
        order.push(`run ${name}`);
      },
      {
        watch: vi.fn(async () => {
          order.push(`watch ${name}`);
          return { close };
        }),
      },
    );
    return { generate, close };
  };

  it("runs each generator in order", async () => {
    const order: string[] = [];
    const a = makeGenerator("a", order);
    const b = makeGenerator("b", order);

    await combineGenerateDocs(a.generate, b.generate)();

    expect(order).toEqual(["run a", "run b"]);
  });

  it("watches in order and closes all", async () => {
    const order: string[] = [];
    const a = makeGenerator("a", order);
    const b = makeGenerator("b", order);
    const hooks = { restarted: true };

    const handle = await combineGenerateDocs(a.generate, b.generate).watch(
      hooks,
    );
    expect(a.generate.watch).toHaveBeenCalledWith(hooks);
    expect(order).toEqual(["watch a", "watch b"]);

    await handle.close();
    expect(a.close).toHaveBeenCalledTimes(1);
    expect(b.close).toHaveBeenCalledTimes(1);
  });

  it("closes the started ones and rethrows when a later one fails", async () => {
    const order: string[] = [];
    const a = makeGenerator("a", order);
    const b = makeGenerator("b", order);
    b.generate.watch.mockRejectedValueOnce(new Error("boom"));

    await expect(
      combineGenerateDocs(a.generate, b.generate).watch(),
    ).rejects.toThrow("boom");
    expect(a.close).toHaveBeenCalledTimes(1);
    expect(b.close).not.toHaveBeenCalled();
  });
});
