import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  FAILURE_EXIT_CODE,
  RESTART_EXIT_CODE,
  superviseWatch,
  WATCH_RESTART_ENV,
} from "../../../src/watch/supervisor";

vi.mock("@graphql-markdown/logger", () => {
  return { log: vi.fn(), LogLevel: { warn: "warn" } };
});

// A tiny real child: reports its paths, then restarts, crashes, exits or stays
// alive depending on the mode given in argv. A child that stays alive logs
// "ready" once its signal handlers are installed: a signal sent before that
// would kill it without logging "stopped".
const CHILD = `
import { appendFileSync, existsSync, writeFileSync } from "node:fs";
const [, , log, mode] = process.argv;
appendFileSync(log, "start " + mode + "\\n");
appendFileSync(log, "restart-env " + (process.env[${JSON.stringify(WATCH_RESTART_ENV)}] ?? "unset") + "\\n");
process.send?.({ type: "watch-paths", paths: JSON.parse(process.env.CHILD_PATHS ?? "[]") });
if (mode === "restart-once" && !existsSync(log + ".restarted")) {
  writeFileSync(log + ".restarted", "");
  setTimeout(() => process.exit(${RESTART_EXIT_CODE}), 30);
} else if (mode === "crash") {
  setTimeout(() => process.exit(${FAILURE_EXIT_CODE}), 30);
} else if (mode === "exit") {
  setTimeout(() => process.exit(0), 30);
} else {
  const stop = () => { appendFileSync(log, "stopped\\n"); process.exit(0); };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  appendFileSync(log, "ready\\n");
  setInterval(() => {}, 1000);
}
`;

/**
 * After a crash, the supervisor watches the files only once the child has
 * exited. The test cannot see that exit, and a write made before it reaches no
 * watcher, so the write is repeated. The interval is longer than the watch
 * debounce (200 ms), which repeated writes would otherwise keep resetting.
 */
const REWRITE_INTERVAL_MS = 1000;
const REWRITE_TIMEOUT_MS = 5000;
/** Longer than the two waits of a test, so that a failure names its wait. */
const RESTART_TEST_TIMEOUT_MS = 15_000;

let dir: string;
let logFile: string;

const restartEnvs = (): string[] => {
  return existsSync(logFile)
    ? readFileSync(logFile, "utf8")
        .split("\n")
        .filter((line) => {
          return line.startsWith("restart-env ");
        })
        .map((line) => {
          return line.slice("restart-env ".length);
        })
    : [];
};

const countLines = (prefix: string): number => {
  return existsSync(logFile)
    ? readFileSync(logFile, "utf8")
        .split("\n")
        .filter((line) => {
          return line.startsWith(prefix);
        }).length
    : 0;
};

const starts = (): number => {
  return countLines("start ");
};

const readyChildren = (): number => {
  return countLines("ready");
};

const supervise = async (
  mode: string,
  paths: string[] = [],
): ReturnType<typeof superviseWatch> => {
  const script = join(dir, "child.mjs");
  writeFileSync(script, CHILD);
  return superviseWatch({
    execArgv: [],
    argv: ["node", script, logFile, mode],
    env: { ...process.env, CHILD_PATHS: JSON.stringify(paths) },
  });
};

const interrupt = (): void => {
  process.emit("SIGINT", "SIGINT");
};

vi.setConfig({ testTimeout: RESTART_TEST_TIMEOUT_MS });

describe("superviseWatch", () => {
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "gqlmd-supervisor-"));
    logFile = join(dir, "child.log");
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("starts a new child when the child asks for a restart, and stops on a signal", async () => {
    const done = supervise("restart-once");
    await vi.waitFor(
      () => {
        expect(starts()).toBe(2);
        expect(readyChildren()).toBe(1);
      },
      { timeout: 5000 },
    );
    interrupt();

    await expect(done).resolves.toBe(0);
    expect(readFileSync(logFile, "utf8")).toContain("stopped");
    expect(restartEnvs()).toEqual(["unset", "1"]);
  });

  test("exits 0 when the child exits 0 by itself", async () => {
    // With a watch path, a missing `code === 0` exit would hang on the watcher.
    const watched = join(dir, "config.yml");
    writeFileSync(watched, "a");

    await expect(supervise("exit", [watched])).resolves.toBe(0);
    expect(starts()).toBe(1);
  });

  test("returns the exit code of a crash when no path can bring it back", async () => {
    await expect(supervise("crash")).resolves.toBe(1);
    expect(starts()).toBe(1);
  });

  test("after a crash, waits for a change instead of looping, then starts again", async () => {
    const watched = join(dir, "config.yml");
    writeFileSync(watched, "a");
    const done = supervise("crash", [watched]);
    await vi.waitFor(
      () => {
        expect(starts()).toBe(1);
      },
      { timeout: 5000 },
    );
    await new Promise((resolve) => {
      return setTimeout(resolve, 500);
    });
    expect(starts()).toBe(1);

    await vi.waitFor(
      () => {
        if (starts() < 2) {
          appendFileSync(watched, "b");
        }
        expect(starts()).toBeGreaterThanOrEqual(2);
      },
      { interval: REWRITE_INTERVAL_MS, timeout: REWRITE_TIMEOUT_MS },
    );
    // A repeated write may already have started a third child.
    expect(restartEnvs().slice(0, 2)).toEqual(["unset", "1"]);

    await new Promise((resolve) => {
      return setTimeout(resolve, 300);
    });
    interrupt();
    await expect(done).resolves.toBe(0);
  });

  test("forwards the signal to the child and waits for it to exit", async () => {
    const done = supervise("stay");
    await vi.waitFor(
      () => {
        expect(readyChildren()).toBe(1);
      },
      { timeout: 5000 },
    );
    interrupt();

    await expect(done).resolves.toBe(0);
    expect(readFileSync(logFile, "utf8")).toContain("stopped");
  });
});
