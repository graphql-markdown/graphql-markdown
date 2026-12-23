import * as core from "@graphql-markdown/core";
import Logger from "@graphql-markdown/logger";
import type * as SupervisorModule from "../../../src/watch/supervisor";

import { getGraphQLMarkdownCli, runGraphQLMarkdown } from "../../../src";
import { watchGraphQLMarkdown } from "../../../src/watch/watch";
import * as supervisor from "../../../src/watch/supervisor";

vi.mock("@graphql-markdown/core", () => {
  return {
    buildConfig: vi.fn(),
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
    LogLevel: { info: "info", warn: "warn" },
  };
});
vi.mock("../../../src/watch/supervisor", async (importOriginal) => {
  const actual = await importOriginal<typeof SupervisorModule>();
  return { ...actual, superviseWatch: vi.fn() };
});

const handle = { close: vi.fn() };

describe("watch mode", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env[supervisor.WATCH_CHILD_ENV];
    delete process.env[supervisor.WATCH_RESTART_ENV];
    process.exitCode = undefined;
    vi.mocked(Logger).mockResolvedValue(undefined as never);
    vi.mocked(core.startWatchSession).mockResolvedValue(handle);
    vi.mocked(core.buildConfig).mockResolvedValue({} as never);
  });

  describe("watchGraphQLMarkdown", () => {
    test("starts a session with the flags, marking the run as a watch", async () => {
      const hooks = { signal: new AbortController().signal };
      const result = await watchGraphQLMarkdown(
        { id: "docs" },
        { watchInterval: 30, watchClean: true },
        "logger",
        { trigger: "cli" },
        hooks,
      );

      expect(result).toBe(handle);
      expect(core.startWatchSession).toHaveBeenCalledWith(
        expect.objectContaining({
          configFileOpts: { id: "docs" },
          id: "docs",
          intervalSec: 30,
          clean: true,
          loggerModule: "logger",
          context: { trigger: "cli" },
          signal: hooks.signal,
          cliOptions: expect.objectContaining({ watch: true }),
        }),
      );
    });

    test("forwards the context watch paths to the session", async () => {
      await watchGraphQLMarkdown({ id: "docs" }, {}, "logger", {
        trigger: "docusaurus",
        watchPaths: ["/site/docusaurus.config.ts"],
      });

      expect(core.startWatchSession).toHaveBeenCalledWith(
        expect.objectContaining({
          watchPaths: ["/site/docusaurus.config.ts"],
        }),
      );
    });

    test("rejects --config before starting", async () => {
      await expect(
        watchGraphQLMarkdown({ id: "docs" }, { config: true }),
      ).rejects.toThrow("--watch cannot be used with --config.");
      expect(core.startWatchSession).not.toHaveBeenCalled();
    });

    test("rejects an interval below the minimum before starting", async () => {
      await expect(
        watchGraphQLMarkdown({ id: "docs" }, { watchInterval: 5 }),
      ).rejects.toThrow(/at least 20/);
    });
  });

  describe("runGraphQLMarkdown", () => {
    test("rejects watch flags without --watch", async () => {
      await expect(
        runGraphQLMarkdown({ id: "docs" }, { watchClean: true }),
      ).rejects.toThrow("--watch-clean requires --watch.");
    });

    test("points to watchGraphQLMarkdown when asked to watch", async () => {
      await expect(
        runGraphQLMarkdown({ id: "docs" }, { watch: true }),
      ).rejects.toThrow(/watchGraphQLMarkdown/);
      expect(core.buildConfig).not.toHaveBeenCalled();
    });
  });

  describe("command", () => {
    test("parses --watch-interval as a number and supervises the run", async () => {
      vi.mocked(supervisor.superviseWatch).mockResolvedValue(0);
      const command = getGraphQLMarkdownCli({ id: "docs" });

      await command.parseAsync([
        "node",
        "graphql-to-doc:docs",
        "--watch",
        "--watch-interval",
        "45",
      ]);

      expect(supervisor.superviseWatch).toHaveBeenCalledTimes(1);
      expect(core.buildConfig).not.toHaveBeenCalled();
      expect(process.exitCode).toBe(0);
    });

    test("runs the watch loop in the supervised child", async () => {
      process.env[supervisor.WATCH_CHILD_ENV] = "1";
      const command = getGraphQLMarkdownCli({ id: "docs" });

      await command.parseAsync([
        "node",
        "graphql-to-doc:docs",
        "--watch",
        "--watch-clean",
      ]);

      expect(supervisor.superviseWatch).not.toHaveBeenCalled();
      expect(core.startWatchSession).toHaveBeenCalledWith(
        expect.objectContaining({ clean: true }),
      );
      for (const signal of ["SIGINT", "SIGTERM"] as const) {
        process.removeAllListeners(signal);
      }
      process.removeAllListeners("disconnect");
    });

    test("runs the first run of a restarted child without telemetry", async () => {
      process.env[supervisor.WATCH_CHILD_ENV] = "1";
      process.env[supervisor.WATCH_RESTART_ENV] = "1";
      const command = getGraphQLMarkdownCli({ id: "docs" });

      await command.parseAsync(["node", "graphql-to-doc:docs", "--watch"]);

      expect(core.startWatchSession).toHaveBeenCalledWith(
        expect.objectContaining({
          cliOptions: expect.objectContaining({ telemetry: false }),
        }),
      );
      for (const signal of ["SIGINT", "SIGTERM"] as const) {
        process.removeAllListeners(signal);
      }
      process.removeAllListeners("disconnect");
    });

    test("keeps handling repeated signals while stopping", async () => {
      process.env[supervisor.WATCH_CHILD_ENV] = "1";
      const exit = vi.spyOn(process, "exit").mockImplementation(() => {
        return undefined as never;
      });
      const command = getGraphQLMarkdownCli({ id: "docs" });

      for (const signal of ["SIGINT", "SIGTERM"] as const) {
        handle.close.mockClear();
        exit.mockClear();
        await command.parseAsync(["node", "graphql-to-doc:docs", "--watch"]);

        process.emit(signal);
        process.emit(signal);

        expect(process.listenerCount(signal)).toBeGreaterThan(0);
        await vi.waitFor(() => {
          expect(exit).toHaveBeenCalledWith(0);
        });
        expect(handle.close).toHaveBeenCalledTimes(1);
        expect(exit).toHaveBeenCalledTimes(1);
        expect(
          exit.mock.calls.every(([code]) => {
            return code === 0;
          }),
        ).toBe(true);
      }

      exit.mockRestore();
      for (const signal of ["SIGINT", "SIGTERM"] as const) {
        process.removeAllListeners(signal);
      }
      process.removeAllListeners("disconnect");
    });

    test("tells the supervisor when a run is over", async () => {
      process.env[supervisor.WATCH_CHILD_ENV] = "1";
      const original = process.send;
      const send = vi.fn().mockReturnValue(true);
      process.send = send;
      const command = getGraphQLMarkdownCli({ id: "docs" });

      await command.parseAsync(["node", "graphql-to-doc:docs", "--watch"]);
      vi.mocked(core.startWatchSession).mock.calls[0][0].onAfterRun?.(
        {} as never,
      );

      expect(send).toHaveBeenCalledWith({ type: "watch-run-done" });

      process.send = original;
      for (const signal of ["SIGINT", "SIGTERM"] as const) {
        process.removeAllListeners(signal);
      }
      process.removeAllListeners("disconnect");
    });

    test("exits with the failure code when the first run fails", async () => {
      process.env[supervisor.WATCH_CHILD_ENV] = "1";
      vi.mocked(core.startWatchSession).mockRejectedValue(new Error("broken"));
      const exit = vi.spyOn(process, "exit").mockImplementation(() => {
        return undefined as never;
      });
      const command = getGraphQLMarkdownCli({ id: "docs" });

      await command.parseAsync(["node", "graphql-to-doc:docs", "--watch"]);

      await vi.waitFor(() => {
        expect(exit).toHaveBeenCalledWith(supervisor.FAILURE_EXIT_CODE);
      });
      expect(exit).toHaveBeenCalledTimes(1);

      exit.mockRestore();
      for (const signal of ["SIGINT", "SIGTERM"] as const) {
        process.removeAllListeners(signal);
      }
      process.removeAllListeners("disconnect");
    });

    test("rejects --watch-clean without --watch", async () => {
      const command = getGraphQLMarkdownCli({ id: "docs" });

      await expect(
        command.parseAsync(["node", "graphql-to-doc:docs", "--watch-clean"]),
      ).rejects.toThrow("--watch-clean requires --watch.");
    });

    test("rejects --watch with --config", async () => {
      const command = getGraphQLMarkdownCli({ id: "docs" });

      await expect(
        command.parseAsync([
          "node",
          "graphql-to-doc:docs",
          "--watch",
          "--config",
        ]),
      ).rejects.toThrow("--watch cannot be used with --config.");
    });

    test("rejects an interval below the minimum", async () => {
      const command = getGraphQLMarkdownCli({ id: "docs" });

      await expect(
        command.parseAsync([
          "node",
          "graphql-to-doc:docs",
          "--watch",
          "--watch-interval",
          "10",
        ]),
      ).rejects.toThrow(/at least 20/);
    });
  });
});
