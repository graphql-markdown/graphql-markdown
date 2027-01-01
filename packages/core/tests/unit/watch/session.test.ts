import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { OutputAdapter } from "@graphql-markdown/types";

import type * as PollerModule from "../../../src/watch/poller";
import type * as LoggerModule from "@graphql-markdown/logger";

import { getConfigFilepath } from "../../../src/config/graphql-config";
import { startWatchSession } from "../../../src/watch/session";
import type { WatchSessionParams } from "../../../src/watch/session";

const mocks = vi.hoisted(() => {
  return {
    buildConfig: vi.fn(),
    generate: vi.fn(),
    loadSchema: vi.fn(),
    log: vi.fn(),
    resolveHasher: vi.fn(),
    watchers: [] as {
      files: { path: string }[];
      onChange: (paths: string[]) => void;
      close: ReturnType<typeof vi.fn>;
    }[],
    pollers: [] as {
      options: Record<string, (...args: unknown[]) => unknown>;
      pause: ReturnType<typeof vi.fn>;
      resume: ReturnType<typeof vi.fn>;
      close: ReturnType<typeof vi.fn>;
    }[],
  };
});

vi.mock("../../../src/config", () => {
  return { buildConfig: mocks.buildConfig };
});
vi.mock("../../../src/generator", () => {
  return {
    generateDocFromSchema: mocks.generate,
    loadGraphqlSchema: mocks.loadSchema,
  };
});
vi.mock("../../../src/config/graphql-config", () => {
  return {
    loadConfiguration: vi.fn().mockResolvedValue({}),
    getConfigFilepath: vi.fn().mockReturnValue("/p/.graphqlrc.yml"),
  };
});
vi.mock("../../../src/watch/schema-hash", () => {
  return {
    resolveSchemaHasher: async (
      ...args: unknown[]
    ): Promise<(schema: unknown) => string> => {
      mocks.resolveHasher(...args);
      return (schema) => {
        return (schema as { id: string }).id;
      };
    },
  };
});
vi.mock("../../../src/watch/file-watcher", () => {
  return {
    createFileWatcher: (options: {
      files: { path: string }[];
      onChange: (paths: string[]) => void;
    }) => {
      const watcher = { ...options, close: vi.fn() };
      mocks.watchers.push(watcher);
      return watcher;
    },
  };
});
vi.mock("../../../src/watch/poller", async (importOriginal) => {
  const actual = await importOriginal<typeof PollerModule>();
  return {
    ...actual,
    createPoller: (
      options: Record<string, (...args: unknown[]) => unknown>,
    ) => {
      const poller = {
        options,
        pause: vi.fn(),
        resume: vi.fn(),
        close: vi.fn(),
      };
      mocks.pollers.push(poller);
      return poller;
    },
  };
});
vi.mock("@graphql-markdown/logger", async (importOriginal) => {
  const actual = await importOriginal<typeof LoggerModule>();
  return { ...actual, log: mocks.log };
});

const schema = (id: string): { id: string } => {
  return { id };
};

interface Target extends OutputAdapter {
  files: Map<string, string>;
}

const makeTarget = (withRemove = true): Target => {
  const files = new Map<string, string>();
  const target: Target = {
    files,
    writeFile: async (path, content) => {
      files.set(path, content);
    },
    readFile: async (path) => {
      return files.get(path);
    },
  };
  if (withRemove) {
    target.removeFile = async (path) => {
      files.delete(path);
    };
  }
  return target;
};

let pagesOnRun: string[] = [];
let target: Target;

const baseConfig = (): Record<string, unknown> => {
  return {
    schemaLocation: "/p/schema.graphql",
    outputDir: "/p/docs",
    tmpDir: "/p/.tmp",
    force: false,
    diffMethod: "SCHEMA-HASH",
    outputAdapter: target,
    telemetryContext: { trigger: "cli" },
  };
};

const start = async (
  extra: Partial<WatchSessionParams> = {},
): ReturnType<typeof startWatchSession> => {
  return startWatchSession({
    configFileOpts: { id: "default" },
    cliOptions: { watch: true },
    id: "default",
    context: { trigger: "cli" },
    ...extra,
  });
};

const touch = async (path = "/p/schema.graphql"): Promise<void> => {
  mocks.watchers[0].onChange([path]);
  await vi.advanceTimersByTimeAsync(250);
};

describe("startWatchSession", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.watchers.length = 0;
    mocks.pollers.length = 0;
    target = makeTarget();
    pagesOnRun = ["/p/docs/a.md", "/p/docs/b.md"];
    mocks.buildConfig.mockReset().mockImplementation(async () => {
      return baseConfig();
    });
    mocks.loadSchema.mockReset().mockResolvedValue(schema("one"));
    mocks.log.mockReset();
    mocks.generate.mockReset().mockImplementation(async (options) => {
      for (const path of pagesOnRun) {
        await options.outputAdapter.writeFile(path, `# ${path}`);
      }
      return { pages: pagesOnRun.length, noSchema: false, skipped: false };
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("rejects an interval below the minimum", async () => {
    await expect(start({ intervalSec: 5 })).rejects.toThrow(/at least 20/);
  });

  test("runs once at start through a staging adapter and flushes it", async () => {
    const onAfterRun = vi.fn();
    const session = await start({ onAfterRun });

    expect(mocks.generate).toHaveBeenCalledTimes(1);
    const options = mocks.generate.mock.calls[0][0];
    expect(options.preloadedSchema).toStrictEqual(schema("one"));
    expect(options.outputAdapter).not.toBe(target);
    expect([...target.files.keys()].sort()).toStrictEqual(pagesOnRun);
    expect(onAfterRun).toHaveBeenCalledWith(
      expect.objectContaining({
        reasons: ["initial"],
        pages: 2,
        written: 2,
        outputDir: "/p/docs",
      }),
    );
    await session.close();
  });

  test("gives the schema location to the diff module", async () => {
    const session = await start();

    expect(mocks.resolveHasher).toHaveBeenCalledWith(
      "SCHEMA-HASH",
      expect.objectContaining({ schemaLocation: "/p/schema.graphql" }),
    );
    await session.close();
  });

  test("resolves the hasher again only when the schema location changes", async () => {
    const session = await start();
    mocks.resolveHasher.mockClear();
    await touch();

    expect(mocks.resolveHasher).not.toHaveBeenCalled();

    mocks.buildConfig.mockImplementation(async () => {
      return { ...baseConfig(), schemaLocation: "/p/other.graphql" };
    });
    await touch();

    expect(mocks.resolveHasher).toHaveBeenCalledExactlyOnceWith(
      "SCHEMA-HASH",
      expect.objectContaining({ schemaLocation: "/p/other.graphql" }),
    );
    await session.close();
  });

  test("applies --watch-clean to the first run only", async () => {
    const session = await start({ clean: true });
    await touch();

    expect(mocks.buildConfig.mock.calls[0][1]).toMatchObject({ force: true });
    expect(mocks.buildConfig.mock.calls[1]?.[1]).toMatchObject({
      force: false,
    });
    await session.close();
  });

  test("reports telemetry once: reruns carry no trigger and no telemetry context", async () => {
    const session = await start();
    mocks.loadSchema.mockResolvedValue(schema("two"));
    await touch();

    const [, , , rerunContext] = mocks.buildConfig.mock.calls[1];
    expect(mocks.buildConfig.mock.calls[0][3]).toStrictEqual({
      trigger: "cli",
    });
    expect(rerunContext.trigger).toBeUndefined();
    expect(mocks.buildConfig.mock.calls[1][1]).toMatchObject({
      telemetry: false,
    });
    expect(mocks.generate.mock.calls[0][0].telemetryContext).toStrictEqual({
      trigger: "cli",
    });
    expect(mocks.generate.mock.calls[1][0].telemetryContext).toBeUndefined();
    await session.close();
  });

  test("skips a rerun when the schema and the configuration are unchanged", async () => {
    mocks.loadSchema.mockResolvedValue(schema("one"));
    const onAfterRun = vi.fn();
    const session = await start({ onAfterRun });
    await touch();

    expect(mocks.generate).toHaveBeenCalledTimes(1);
    expect(onAfterRun).toHaveBeenLastCalledWith(
      expect.objectContaining({ skipped: true, pages: 0 }),
    );
    await session.close();
  });

  test("regenerates when only the configuration changed", async () => {
    mocks.loadSchema.mockResolvedValue(schema("one"));
    const session = await start();
    mocks.buildConfig.mockImplementation(async () => {
      return { ...baseConfig(), linkRoot: "/other" };
    });
    await touch();

    expect(mocks.generate).toHaveBeenCalledTimes(2);
    await session.close();
  });

  test("ignores force and diffMethod when comparing configurations", async () => {
    const session = await start({ clean: true });
    mocks.buildConfig.mockImplementation(async () => {
      return { ...baseConfig(), diffMethod: "NONE" };
    });
    await touch();

    expect(mocks.generate).toHaveBeenCalledTimes(1);
    await session.close();
  });

  test("removes the pages of types that disappeared", async () => {
    const session = await start();
    pagesOnRun = ["/p/docs/a.md"];
    mocks.loadSchema.mockResolvedValue(schema("two"));
    await touch();

    expect([...target.files.keys()]).toStrictEqual(["/p/docs/a.md"]);
    await session.close();
  });

  describe("credentials in log messages", () => {
    const leaky = new Error(
      "Failed to find any GraphQL type definitions in: http://user:pass@127.0.0.1:9/graphql?token=SECRET123#token=SECRET456; - connect ECONNREFUSED",
    );
    const expectMasked = (): void => {
      const text = mocks.log.mock.calls
        .map(([message]: [string]) => {
          return message;
        })
        .join("\n");
      expect(text).toContain("connect ECONNREFUSED");
      for (const secret of ["user:pass", "SECRET123", "SECRET456"]) {
        expect(text).not.toContain(secret);
      }
    };

    test("masks the pointer in a failed run", async () => {
      const session = await start();
      mocks.buildConfig.mockRejectedValueOnce(leaky);
      await touch();

      expectMasked();
      await session.close();
    });

    test("masks the pointer in the degraded start warning", async () => {
      mocks.buildConfig.mockImplementation(async () => {
        return {
          ...baseConfig(),
          schemaLocation: ["/p/schema.graphql", "http://127.0.0.1:9/graphql"],
        };
      });
      mocks.loadSchema
        .mockRejectedValueOnce(leaky)
        .mockResolvedValueOnce(schema("local"));
      const session = await start();

      expectMasked();
      await session.close();
    });

    test("masks the pointer when the poller reports the remote down", async () => {
      mocks.buildConfig.mockImplementation(async () => {
        return {
          ...baseConfig(),
          schemaLocation: "http://127.0.0.1:9/graphql",
        };
      });
      const session = await start();
      mocks.pollers[0].options.onStateChange("down", leaky, { gitHost: false });

      expectMasked();
      await session.close();
    });
  });

  test("keeps the output when a rerun throws, then recovers", async () => {
    const onAfterRun = vi.fn();
    const session = await start({ onAfterRun });
    mocks.buildConfig.mockRejectedValueOnce(new Error("broken config"));
    await touch();

    expect(onAfterRun).toHaveBeenLastCalledWith(
      expect.objectContaining({ error: expect.any(Error) }),
    );
    expect(target.files.size).toBe(2);
    expect(mocks.log).toHaveBeenCalledWith(
      expect.stringContaining("broken config"),
      "error",
    );

    pagesOnRun = ["/p/docs/a.md"];
    mocks.loadSchema.mockResolvedValue(schema("two"));
    await touch();
    expect([...target.files.keys()]).toStrictEqual(["/p/docs/a.md"]);
    await session.close();
  });

  test("never prunes when the schema cannot be loaded", async () => {
    const session = await start();
    mocks.loadSchema.mockResolvedValue(undefined);
    await touch();

    expect(target.files.size).toBe(2);
    await session.close();
  });

  test("never prunes when the run reports no schema", async () => {
    const session = await start();
    mocks.loadSchema.mockResolvedValue(schema("two"));
    mocks.generate.mockResolvedValueOnce({
      pages: 0,
      noSchema: true,
      skipped: false,
    });
    await touch();

    expect(target.files.size).toBe(2);
    await session.close();
  });

  test("never prunes when the run generates no page", async () => {
    const session = await start();
    pagesOnRun = [];
    mocks.loadSchema.mockResolvedValue(schema("two"));
    await touch();

    expect(target.files.size).toBe(2);
    await session.close();
  });

  test("warns about stale pages when the adapter cannot remove files", async () => {
    target = makeTarget(false);
    const session = await start();
    pagesOnRun = ["/p/docs/a.md"];
    mocks.loadSchema.mockResolvedValue(schema("two"));
    await touch();

    expect(mocks.log).toHaveBeenCalledWith(
      expect.stringContaining("/p/docs/b.md"),
      "warn",
    );
    await session.close();
  });

  describe("remote schemas", () => {
    const remote = "https://x.test/graphql?token=secret";
    const remoteConfig = (): Record<string, unknown> => {
      return { ...baseConfig(), schemaLocation: remote };
    };

    beforeEach(() => {
      mocks.buildConfig.mockImplementation(async () => {
        return remoteConfig();
      });
    });

    test("starts a poller seeded with the first run's hash and masks credentials", async () => {
      const session = await start({ intervalSec: 30 });

      expect(mocks.pollers).toHaveLength(1);
      expect(mocks.pollers[0].options.initialHash).toBe("one");
      expect(mocks.pollers[0].options.intervalSec).toBe(30);
      const startup = mocks.log.mock.calls
        .map(([message]) => {
          return String(message);
        })
        .find((message) => {
          return message.startsWith("Watching");
        });
      expect(startup).toContain("polling every 30s");
      expect(startup).not.toContain("secret");
      await session.close();
      expect(mocks.pollers[0].close).toHaveBeenCalledTimes(1);
    });

    test("re-binds the poller without the old hash when diffMethod changes (L10/L13c)", async () => {
      // A config edit that changes diffMethod re-binds the poller with the
      // new hasher. The stored hash was produced by the old hasher algorithm,
      // so it must not seed the re-bound poller: the poller starts fresh
      // (initialHash undefined) instead of comparing apples to oranges.
      const session = await start({ intervalSec: 30 });

      expect(mocks.pollers).toHaveLength(1);
      expect(mocks.pollers[0].options.initialHash).toBe("one");

      mocks.buildConfig.mockImplementation(async () => {
        return {
          ...remoteConfig(),
          diffMethod: {
            module: "@graphql-markdown/diff",
            method: "SCHEMA-DIFF",
          },
        };
      });
      await touch();

      expect(mocks.pollers).toHaveLength(2);
      expect(mocks.pollers[1].options.initialHash).toBeUndefined();
      await session.close();
    });

    test("regenerates from the schema the poller loaded, without loading it again", async () => {
      const session = await start();
      mocks.loadSchema.mockClear();
      mocks.pollers[0].options.onChange(schema("two"));
      await vi.advanceTimersByTimeAsync(250);

      expect(mocks.loadSchema).not.toHaveBeenCalled();
      expect(mocks.generate).toHaveBeenCalledTimes(2);
      expect(mocks.generate.mock.calls[1][0].preloadedSchema).toStrictEqual(
        schema("two"),
      );
      await session.close();
    });

    test("pauses the poller while a run is in flight", async () => {
      const session = await start();
      await touch();

      expect(mocks.pollers[0].pause).toHaveBeenCalledTimes(1);
      expect(mocks.pollers[0].resume).toHaveBeenCalledTimes(1);
      await session.close();
    });

    test("logs poller failures with a hint, and the recovery", async () => {
      const session = await start();
      const { onStateChange } = mocks.pollers[0].options;
      onStateChange("down", new Error("HTTP 404"), {
        hint: "not-found",
        gitHost: false,
      });
      onStateChange("up");

      expect(mocks.log).toHaveBeenCalledWith(
        expect.stringContaining("Check the URL or path."),
        "warn",
      );
      expect(mocks.log).toHaveBeenCalledWith(
        expect.stringContaining("reachable again"),
        "info",
      );
      await session.close();
    });

    test("two sessions on the same endpoint share one poller", async () => {
      const first = await start();
      const second = await start();

      expect(mocks.pollers).toHaveLength(1);
      await first.close();
      expect(mocks.pollers[0].close).not.toHaveBeenCalled();
      await second.close();
      expect(mocks.pollers[0].close).toHaveBeenCalledTimes(1);
    });

    test("starts from the local pointers when the remote one is down", async () => {
      mocks.buildConfig.mockImplementation(async () => {
        return {
          ...baseConfig(),
          schemaLocation: ["/p/schema.graphql", remote],
        };
      });
      mocks.loadSchema
        .mockRejectedValueOnce(new Error("ECONNREFUSED"))
        .mockResolvedValueOnce(schema("local"));
      const session = await start();

      expect(mocks.generate).toHaveBeenCalledTimes(1);
      expect(mocks.loadSchema.mock.calls[1][0]).toStrictEqual([
        "/p/schema.graphql",
      ]);
      expect(mocks.log).toHaveBeenCalledWith(
        expect.stringContaining("Starting with the local ones"),
        "warn",
      );
      // the first successful poll must count as a change
      expect(mocks.pollers[0].options.initialHash).toBe("remote-unavailable");
      await session.close();
    });

    test("fails with the normal error when nothing local can start", async () => {
      mocks.loadSchema.mockRejectedValueOnce(new Error("ECONNREFUSED"));

      await expect(start()).rejects.toThrow("ECONNREFUSED");
    });
  });

  test("tells restart-class changes apart from reruns", async () => {
    mocks.buildConfig.mockImplementation(async () => {
      return { ...baseConfig(), formatter: "./formatter.mjs" };
    });
    const onRestartRequired = vi.fn();
    const session = await start({ onRestartRequired });
    const restart = mocks.watchers.find((watcher) => {
      return watcher.files.some(({ path }) => {
        return path.endsWith("formatter.mjs");
      });
    });
    restart?.onChange(["/p/formatter.mjs"]);
    await vi.advanceTimersByTimeAsync(250);

    expect(onRestartRequired).toHaveBeenCalledTimes(1);
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    await session.close();
  });

  test("logs that a restart is needed without a callback", async () => {
    mocks.buildConfig.mockImplementation(async () => {
      return { ...baseConfig(), formatter: "./formatter.mjs" };
    });
    const session = await start();
    mocks.watchers
      .find((watcher) => {
        return watcher.files.some(({ path }) => {
          return path.endsWith("formatter.mjs");
        });
      })
      ?.onChange(["/p/formatter.mjs"]);
    await vi.advanceTimersByTimeAsync(250);

    expect(mocks.log).toHaveBeenCalledWith(
      expect.stringContaining("restart to apply"),
      "warn",
    );
    await session.close();
  });

  test("reports the local paths to the supervisor", async () => {
    const onWatchPaths = vi.fn();
    const session = await start({ onWatchPaths });

    expect(onWatchPaths).toHaveBeenCalledWith(["/p/.graphqlrc.yml"]);
    await session.close();
  });

  test("reports the absolute extra watch paths with the config file", async () => {
    const onWatchPaths = vi.fn();
    const session = await start({
      onWatchPaths,
      watchPaths: ["site/docusaurus.config.ts"],
    });

    expect(onWatchPaths).toHaveBeenCalledWith([
      "/p/.graphqlrc.yml",
      resolve("site/docusaurus.config.ts"),
    ]);
    await session.close();
  });

  test("reports only the absolute extra watch paths when there is no config file", async () => {
    vi.mocked(getConfigFilepath).mockReturnValue(undefined as never);
    try {
      const onWatchPaths = vi.fn();
      const session = await start({
        onWatchPaths,
        watchPaths: ["site/docusaurus.config.ts"],
      });

      expect(onWatchPaths.mock.calls[0][0]).toStrictEqual([
        resolve("site/docusaurus.config.ts"),
      ]);
      await session.close();
    } finally {
      vi.mocked(getConfigFilepath).mockReturnValue("/p/.graphqlrc.yml");
    }
  });

  test("skips the startup report when there is neither a config file nor watch paths", async () => {
    vi.mocked(getConfigFilepath).mockReturnValue(undefined as never);
    try {
      const onWatchPaths = vi.fn();
      const session = await start({ onWatchPaths });

      expect(onWatchPaths).toHaveBeenCalledTimes(1);
      await session.close();
    } finally {
      vi.mocked(getConfigFilepath).mockReturnValue("/p/.graphqlrc.yml");
    }
  });

  test("stops when the signal aborts", async () => {
    const controller = new AbortController();
    await start({ signal: controller.signal });
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);

    expect(mocks.watchers[0].close).toHaveBeenCalled();
  });

  describe("saves made during the first run", () => {
    let dir: string;
    let schemaFile: string;
    let formatterFile: string;

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "gqlmd-session-"));
      schemaFile = join(dir, "schema.graphql");
      formatterFile = join(dir, "formatter.mjs");
      writeFileSync(schemaFile, "a");
      writeFileSync(formatterFile, "a");
      mocks.buildConfig.mockImplementation(async () => {
        return {
          ...baseConfig(),
          schemaLocation: schemaFile,
          formatter: formatterFile,
        };
      });
    });
    afterEach(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    test("holds a reported save until the first run is over, then reruns", async () => {
      let generatedDuringFirstRun = 0;
      mocks.loadSchema.mockImplementationOnce(async () => {
        mocks.watchers[0]?.onChange([schemaFile]);
        await vi.advanceTimersByTimeAsync(250);
        generatedDuringFirstRun = mocks.buildConfig.mock.calls.length - 1;
        mocks.loadSchema.mockResolvedValue(schema("two"));
        return schema("one");
      });
      const session = await start();
      await vi.advanceTimersByTimeAsync(250);

      expect(generatedDuringFirstRun).toBe(0);
      expect(mocks.generate).toHaveBeenCalledTimes(2);
      await session.close();
    });

    test("reruns for a save no watcher reported", async () => {
      mocks.loadSchema.mockImplementationOnce(async () => {
        writeFileSync(schemaFile, "changed");
        mocks.loadSchema.mockResolvedValue(schema("two"));
        return schema("one");
      });
      const session = await start();
      await vi.advanceTimersByTimeAsync(250);

      expect(mocks.generate).toHaveBeenCalledTimes(2);
      await session.close();
    });

    test("requires a restart for an unreported save of a restart input", async () => {
      mocks.loadSchema.mockImplementationOnce(async () => {
        writeFileSync(formatterFile, "changed");
        return schema("one");
      });
      const onRestartRequired = vi.fn();
      const session = await start({ onRestartRequired });
      await vi.advanceTimersByTimeAsync(250);

      expect(onRestartRequired).toHaveBeenCalledWith([formatterFile]);
      await session.close();
    });

    test("requires a restart for an extra path saved while the config is built", async () => {
      const extra = join(dir, "site.config.js");
      writeFileSync(extra, "a");
      const build = mocks.buildConfig.getMockImplementation();
      mocks.buildConfig.mockImplementationOnce(async () => {
        writeFileSync(extra, "changed");
        return build?.();
      });
      const onRestartRequired = vi.fn();
      const session = await start({ onRestartRequired, watchPaths: [extra] });
      await vi.advanceTimersByTimeAsync(250);

      expect(onRestartRequired).toHaveBeenCalledWith([extra]);
      await session.close();
    });

    test("does not restart for a reported save that kept the content", async () => {
      mocks.loadSchema.mockImplementationOnce(async () => {
        mocks.watchers[1].onChange([formatterFile]);
        return schema("one");
      });
      const onRestartRequired = vi.fn();
      const session = await start({ onRestartRequired });
      await vi.advanceTimersByTimeAsync(250);

      expect(onRestartRequired).not.toHaveBeenCalled();
      await session.close();
    });

    test("names a restart input once when it is reported twice", async () => {
      const onRestartRequired = vi.fn();
      const session = await start({ onRestartRequired });
      mocks.watchers[1].onChange([formatterFile]);
      mocks.watchers[1].onChange([formatterFile]);
      await vi.advanceTimersByTimeAsync(250);

      expect(onRestartRequired).toHaveBeenCalledWith([formatterFile]);
      await session.close();
    });

    test("does not run again when nothing was saved", async () => {
      const onRestartRequired = vi.fn();
      mocks.loadSchema.mockImplementationOnce(async () => {
        // Same content: enough to leave a restart input alone.
        writeFileSync(formatterFile, "a");
        return schema("one");
      });
      const session = await start({ onRestartRequired });
      await vi.advanceTimersByTimeAsync(250);

      expect(mocks.buildConfig).toHaveBeenCalledTimes(1);
      expect(onRestartRequired).not.toHaveBeenCalled();
      await session.close();
    });

    test("leaves no watcher open when the first run fails", async () => {
      mocks.loadSchema.mockRejectedValue(new Error("broken"));

      await expect(start()).rejects.toThrow("broken");

      expect(mocks.watchers).toHaveLength(2);
      for (const watcher of mocks.watchers) {
        expect(watcher.close).toHaveBeenCalled();
      }
    });
  });
});
