import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { join, relative } from "node:path";

import type { WatchRunInfo } from "@graphql-markdown/core";
import type * as LoggerModule from "@graphql-markdown/logger";

import { watchGraphQLMarkdown, type WatchHandle } from "../../src";

const mocks = vi.hoisted(() => {
  return { messages: [] as string[] };
});

vi.mock("@graphql-markdown/logger", async (importOriginal) => {
  const actual = await importOriginal<typeof LoggerModule>();
  return {
    ...actual,
    log: (message: string, level: string): void => {
      mocks.messages.push(`${level}: ${message}`);
    },
  };
});

/** Real-time wait, in turns of `SETTLE_TURN_MS`, for local sockets to answer. */
const SETTLE_TURNS = 400;
const SETTLE_TURN_MS = 5;
/** Simulated time added per turn while waiting for a poll (the poll interval is 20 s). */
const POLL_STEP_MS = 2000;

/**
 * The file watcher returns before the operating system really delivers events,
 * so a write within a few milliseconds of the "Watching for changes" message can
 * be missed: the write is repeated until it is seen. The interval is longer than
 * the watch debounce (200 ms), which repeated writes would otherwise keep
 * resetting.
 */
const REWRITE_INTERVAL_MS = 1000;
const REWRITE_TIMEOUT_MS = 10_000;
/** Longer than the waits, so that a failure reports what was waited for. */
const FILE_TEST_TIMEOUT_MS = 15_000;

/** Longer than the successive waits of the homepage test. */
const HOMEPAGE_TEST_TIMEOUT_MS = 45_000;

const LOADER = {
  GraphQLFileLoader: "@graphql-tools/graphql-file-loader",
} as const;

const SDL = (types: string[]): string => {
  return [
    `type Query { ${types
      .map((type) => {
        return `${type.toLowerCase()}: ${type}`;
      })
      .join(" ")} }`,
    ...types.map((type) => {
      return `type ${type} { id: ID }`;
    }),
  ].join("\n");
};

const listFiles = (dir: string): string[] => {
  return existsSync(dir)
    ? readdirSync(dir, { recursive: true, encoding: "utf8" })
    : [];
};

vi.setConfig({ testTimeout: FILE_TEST_TIMEOUT_MS });

describe("watch mode on the file system", () => {
  let dir: string;
  let handle: WatchHandle | undefined;
  let runs: WatchRunInfo[];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "gqlmd-watch-"));
    runs = [];
    mocks.messages.length = 0;
  });
  afterEach(async () => {
    await handle?.close();
    handle = undefined;
    rmSync(dir, { recursive: true, force: true });
  });

  test("removes the page of a renamed type and cleans the DocFX toc.yml", async () => {
    const schema = join(dir, "schema.graphql");
    writeFileSync(schema, SDL(["Alpha", "Beta"]));
    const docs = join(dir, "docs");

    handle = await watchGraphQLMarkdown(
      {
        id: "default",
        schema,
        rootPath: docs,
        baseURL: "api",
        loaders: LOADER,
        formatter: "@graphql-markdown/formatters/docfx",
        tmpDir: join(dir, ".tmp"),
        telemetry: false,
      } as never,
      { telemetry: false },
      undefined,
      undefined,
      {
        onAfterRun: (info) => {
          runs.push(info);
        },
      },
    );
    const files = (): string[] => {
      return listFiles(join(docs, "api"));
    };
    expect(
      files().some((file) => {
        return file.endsWith("beta.md");
      }),
    ).toBe(true);

    await vi.waitFor(
      () => {
        if (runs.length < 2) {
          writeFileSync(schema, SDL(["Alpha", "Gamma"]));
        }
        expect(runs.length).toBeGreaterThanOrEqual(2);
      },
      { interval: REWRITE_INTERVAL_MS, timeout: REWRITE_TIMEOUT_MS },
    );

    expect(
      files().some((file) => {
        return file.endsWith("gamma.md");
      }),
    ).toBe(true);
    expect(
      files().some((file) => {
        return file.endsWith("beta.md");
      }),
    ).toBe(false);
    const tocs = files().filter((file) => {
      return file.endsWith("toc.yml");
    });
    expect(tocs.length).toBeGreaterThan(0);
    for (const toc of tocs) {
      const content = readFileSync(join(docs, "api", toc), "utf8");
      expect(content).not.toMatch(/beta/i);
    }
    expect(runs[1]).toMatchObject({
      skipped: false,
      removed: expect.any(Number),
    });
    expect(runs[1].removed).toBeGreaterThan(0);
  });

  test("a save that changes nothing does not regenerate", async () => {
    const schema = join(dir, "schema.graphql");
    writeFileSync(schema, SDL(["Alpha"]));

    handle = await watchGraphQLMarkdown(
      {
        id: "default",
        schema,
        rootPath: join(dir, "docs"),
        baseURL: "api",
        loaders: LOADER,
        tmpDir: join(dir, ".tmp"),
      } as never,
      { telemetry: false },
      undefined,
      undefined,
      {
        onAfterRun: (info) => {
          runs.push(info);
        },
      },
    );
    await vi.waitFor(
      () => {
        if (runs.length < 2) {
          writeFileSync(schema, SDL(["Alpha"]));
        }
        expect(runs.length).toBeGreaterThanOrEqual(2);
      },
      { interval: REWRITE_INTERVAL_MS, timeout: REWRITE_TIMEOUT_MS },
    );

    expect(runs[1].skipped).toBe(true);
  });

  // Repeats `change` until `done`: the watcher may not be listening yet.
  const until = async (
    change: () => void,
    done: () => boolean,
  ): Promise<void> => {
    await vi.waitFor(
      () => {
        if (!done()) change();
        expect(done()).toBe(true);
      },
      { interval: REWRITE_INTERVAL_MS, timeout: REWRITE_TIMEOUT_MS },
    );
  };

  test(
    "follows a homepage that is saved, deleted and written back",
    {
      timeout: HOMEPAGE_TEST_TIMEOUT_MS,
    },
    async () => {
      const schema = join(dir, "schema.graphql");
      const homepage = join(dir, "home.md");
      writeFileSync(schema, SDL(["Alpha"]));
      writeFileSync(homepage, "first");
      const page = join(dir, "docs", "api", "home.md");

      handle = await watchGraphQLMarkdown(
        {
          id: "default",
          schema,
          rootPath: join(dir, "docs"),
          baseURL: "api",
          homepage,
          loaders: LOADER,
          tmpDir: join(dir, ".tmp"),
          telemetry: false,
        } as never,
        { telemetry: false },
        undefined,
        undefined,
        {
          onAfterRun: (info) => {
            runs.push(info);
          },
        },
      );
      expect(readFileSync(page, "utf8")).toContain("first");
      const read = (): string => {
        return existsSync(page) ? readFileSync(page, "utf8") : "";
      };
      const save = (content: string) => {
        return (): void => {
          writeFileSync(homepage, content);
        };
      };
      const remove = async (): Promise<void> => {
        const before = runs.length;
        await until(
          () => {
            rmSync(homepage, { force: true });
          },
          () => {
            return runs.length > before;
          },
        );
      };

      await until(save("second"), () => {
        return read().includes("second");
      });

      await remove();
      expect(read()).toContain("second");
      await until(save("third"), () => {
        return read().includes("third");
      });

      // A run made while the file is missing drops the page, which comes back.
      await remove();
      await until(
        () => {
          writeFileSync(schema, SDL(["Alpha", "Beta"]));
        },
        () => {
          return !existsSync(page);
        },
      );
      await until(save("third"), () => {
        return read().includes("third");
      });
    },
  );

  test(
    "follows a homepage whose folder is created after the start",
    {
      timeout: HOMEPAGE_TEST_TIMEOUT_MS,
    },
    async () => {
      const schema = join(dir, "schema.graphql");
      const folder = join(dir, "sub", "deep");
      const homepage = join(folder, "home.md");
      writeFileSync(schema, SDL(["Alpha"]));
      const page = join(dir, "docs", "api", "home.md");

      handle = await watchGraphQLMarkdown(
        {
          id: "default",
          schema,
          rootPath: join(dir, "docs"),
          baseURL: "api",
          homepage,
          loaders: LOADER,
          tmpDir: join(dir, ".tmp"),
          telemetry: false,
        } as never,
        { telemetry: false },
      );
      const read = (): string => {
        return existsSync(page) ? readFileSync(page, "utf8") : "";
      };

      mkdirSync(folder, { recursive: true });
      writeFileSync(homepage, "first");
      await until(
        () => {
          writeFileSync(schema, SDL(["Alpha", "Beta"]));
        },
        () => {
          return read().includes("first");
        },
      );
      await until(
        () => {
          writeFileSync(homepage, "second");
        },
        () => {
          return read().includes("second");
        },
      );
    },
  );
});

// `@graphql-tools/url-loader` is not a dependency of this repository, so a
// small loader module stands in for it: it fetches SDL over HTTP and forwards
// the `headers` loader option, as the real one does.
const HTTP_LOADER = `
import { get } from "node:http";
export class HttpLoader {
  loaderId() { return "http"; }
  async canLoad(pointer) { return /^https?:/.test(pointer); }
  canLoadSync() { return false; }
  load(pointer, options) {
    return new Promise((resolve, reject) => {
      get(pointer, { headers: options?.headers, agent: false }, (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => { body += chunk; });
        response.on("end", () => {
          if (response.statusCode !== 200) {
            const error = new Error("HTTP " + response.statusCode);
            error.status = response.statusCode;
            reject(error);
            return;
          }
          resolve([{ location: pointer, rawSDL: body }]);
        });
      }).on("error", reject);
    });
  }
}
`;

describe("watch mode on a remote schema", () => {
  let dir: string;
  let server: Server;
  let url: string;
  let handle: WatchHandle | undefined;
  let runs: WatchRunInfo[];
  let body: string;
  let status: number;
  const seen: IncomingHttpHeaders[] = [];

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    dir = mkdtempSync(join(tmpdir(), "gqlmd-remote-"));
    writeFileSync(join(dir, "loader.mjs"), HTTP_LOADER);
    runs = [];
    seen.length = 0;
    mocks.messages.length = 0;
    body = SDL(["Alpha"]);
    status = 200;
    server = createServer((request, response) => {
      seen.push(request.headers);
      response.statusCode = status;
      response.end(body);
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/schema`;
  });
  afterEach(async () => {
    await handle?.close();
    handle = undefined;
    await new Promise((resolve) => {
      server.close(resolve);
    });
    vi.useRealTimers();
    rmSync(dir, { recursive: true, force: true });
  });

  // Network I/O is real: let the event loop turn until the condition holds.
  const settle = async (
    condition: () => boolean,
    stepMs = 0,
  ): Promise<void> => {
    for (let turn = 0; turn < SETTLE_TURNS && !condition(); turn += 1) {
      // node:timers is not faked: this is real time for the sockets to answer
      await sleep(SETTLE_TURN_MS);
      await vi.advanceTimersByTimeAsync(stepMs);
    }
    expect(condition()).toBe(true);
  };

  const start = async (): Promise<void> => {
    // Module specifiers are validated at the config parsing boundary:
    // absolute paths are rejected, so the loader is referenced relative to
    // the working directory (the loader resolution resolves it back to an
    // absolute file URL from the same working directory).
    const loaderModule = relative(process.cwd(), join(dir, "loader.mjs"));
    handle = await watchGraphQLMarkdown(
      {
        id: "default",
        schema: url,
        rootPath: join(dir, "docs"),
        baseURL: "api",
        tmpDir: join(dir, ".tmp"),
        loaders: {
          HttpLoader: {
            module: loaderModule.startsWith(".")
              ? loaderModule
              : `./${loaderModule}`,
            options: { headers: { authorization: "Bearer secret" } },
          },
        },
      } as never,
      { telemetry: false, watchInterval: 20 },
      undefined,
      undefined,
      {
        onAfterRun: (info) => {
          runs.push(info);
        },
      },
    );
  };

  const hasPage = (name: string): boolean => {
    return listFiles(join(dir, "docs", "api")).some((file) => {
      return file.endsWith(`${name}.md`);
    });
  };

  test("regenerates when the endpoint changes, reports outages, recovers, and forwards headers", async () => {
    await start();
    expect(hasPage("alpha")).toBe(true);
    expect(seen[0].authorization).toBe("Bearer secret");

    // unchanged: polled, nothing regenerated
    await settle(() => {
      return seen.length >= 2;
    }, POLL_STEP_MS);
    expect(runs).toHaveLength(1);

    // changed: one rerun, with the headers
    body = SDL(["Alpha", "Delta"]);
    await settle(() => {
      return runs.length === 2;
    }, POLL_STEP_MS);
    expect(hasPage("delta")).toBe(true);
    expect(seen.at(-1)?.authorization).toBe("Bearer secret");

    // down: one message, the pages stay
    status = 404;
    await settle(() => {
      return mocks.messages.some((message) => {
        return message.includes("Check the URL or path.");
      });
    }, POLL_STEP_MS);
    expect(hasPage("delta")).toBe(true);
    expect(runs).toHaveLength(2);

    // up with a change: recovered, regenerated
    status = 200;
    body = SDL(["Alpha"]);
    await settle(() => {
      return runs.length === 3;
    }, POLL_STEP_MS);
    expect(hasPage("delta")).toBe(false);
    expect(mocks.messages).toContain(
      "info: The remote schema is reachable again.",
    );
  });
});
