/**
 * Saves of a restart input during the first run, with the real file watchers.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import type * as LoggerModule from "@graphql-markdown/logger";

import { startWatchSession } from "../../../src/watch/session";

const mocks = vi.hoisted(() => {
  return { buildConfig: vi.fn(), loadSchema: vi.fn() };
});

vi.mock("../../../src/config", () => {
  return { buildConfig: mocks.buildConfig };
});
vi.mock("../../../src/generator", () => {
  return {
    generateDocFromSchema: vi
      .fn()
      .mockResolvedValue({ pages: 0, noSchema: false, skipped: true }),
    loadGraphqlSchema: mocks.loadSchema,
  };
});
vi.mock("../../../src/config/graphql-config", () => {
  return { loadConfiguration: vi.fn(), getConfigFilepath: vi.fn() };
});
vi.mock("../../../src/watch/schema-hash", () => {
  return {
    resolveSchemaHasher: async (): Promise<() => string> => {
      return () => {
        return "hash";
      };
    },
  };
});
vi.mock("@graphql-markdown/logger", async (importOriginal) => {
  const actual = await importOriginal<typeof LoggerModule>();
  return { ...actual, log: vi.fn() };
});

/** Time for a file watcher to start, then to deliver its events. */
const EVENT_DELAY_MS = 500;

describe("startWatchSession with file events", () => {
  let dir: string;
  let formatter: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "gqlmd-events-"));
    formatter = join(dir, "formatter.mjs");
    writeFileSync(formatter, "a");
    mocks.buildConfig.mockReset().mockResolvedValue({
      schemaLocation: join(dir, "schema.graphql"),
      outputDir: join(dir, "docs"),
      formatter,
    });
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const restartsAfterSaving = async (
    ...contents: string[]
  ): Promise<string[][]> => {
    mocks.loadSchema.mockReset().mockImplementationOnce(async () => {
      for (const content of contents) {
        await sleep(EVENT_DELAY_MS);
        writeFileSync(formatter, content);
      }
      await sleep(EVENT_DELAY_MS);
      return {};
    });
    const restarts: string[][] = [];
    const session = await startWatchSession({
      configFileOpts: {},
      id: "default",
      onRestartRequired: (paths) => {
        restarts.push(paths);
      },
    });
    await sleep(EVENT_DELAY_MS);
    await session.close();
    return restarts;
  };

  test("does not restart for a save that kept the content", async () => {
    await expect(restartsAfterSaving("a")).resolves.toStrictEqual([]);
  });

  test("restarts for a change undone before the first run ended", async () => {
    await expect(restartsAfterSaving("changed", "a")).resolves.toStrictEqual([
      [formatter],
    ]);
  });

  test("restarts once, naming the changed file once", async () => {
    await expect(restartsAfterSaving("changed")).resolves.toStrictEqual([
      [formatter],
    ]);
  });
});
