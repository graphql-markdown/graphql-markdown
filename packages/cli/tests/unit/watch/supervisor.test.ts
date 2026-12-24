import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  FAILURE_EXIT_CODE,
  MAX_MISSED_SAVE_RESTARTS,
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
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
const [, , log, mode] = process.argv;
appendFileSync(log, "start " + mode + "\\n");
appendFileSync(log, "restart-env " + (process.env[${JSON.stringify(WATCH_RESTART_ENV)}] ?? "unset") + "\\n");
process.send?.({ type: "watch-paths", paths: JSON.parse(process.env.CHILD_PATHS ?? "[]") });
if (mode === "restart-once" && !existsSync(log + ".restarted")) {
  writeFileSync(log + ".restarted", "");
  setTimeout(() => process.exit(${RESTART_EXIT_CODE}), 30);
} else if (mode === "save-then-crash" || mode === "succeed-save-crash") {
  // Saves a watched file after it was read, then fails. Only the first
  // SAVING_CHILDREN children save.
  if (mode === "succeed-save-crash") process.send({ type: "watch-run-done" });
  const children = readFileSync(log, "utf8").match(/^start /gm).length;
  if (children <= Number(process.env.SAVING_CHILDREN ?? 1)) {
    setTimeout(() => appendFileSync(JSON.parse(process.env.CHILD_PATHS)[0], "b"), 50);
  }
  setTimeout(() => process.exit(${FAILURE_EXIT_CODE}), 80);
} else if (mode === "handled-then-crash") {
  // Saves a watched file, reruns for it (which reports the paths), then fails.
  process.send({ type: "watch-run-done" });
  setTimeout(() => appendFileSync(JSON.parse(process.env.CHILD_PATHS)[0], "b"), 50);
  setTimeout(() => process.send({ type: "watch-paths", paths: JSON.parse(process.env.CHILD_PATHS) }), 150);
  setTimeout(() => process.exit(${FAILURE_EXIT_CODE}), 200);
} else if (mode === "rewrite-then-crash" || mode === "grow-then-crash") {
  // Like a configuration that writes a watched file each time it is loaded.
  const file = JSON.parse(process.env.CHILD_PATHS)[0];
  setTimeout(() => {
    if (mode === "grow-then-crash") appendFileSync(file, "b");
    else writeFileSync(file, readFileSync(file));
  }, 50);
  setTimeout(() => process.exit(${FAILURE_EXIT_CODE}), 80);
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

/** Long enough for the child to exit and the supervisor to look for a missed save. */
const SETTLED_MS = 1500;
/** Starting a node child can take seconds on a loaded machine. */
const CHILD_START_TIMEOUT_MS = 20_000;
/** Longer than the waits, so that a failure names its wait. */
const CHILD_TEST_TIMEOUT_MS = 30_000;

/** How far ahead of the clock the future-dated file is. */
const FUTURE_OFFSET_MS = 3_600_000;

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
  env: Record<string, string> = {},
): ReturnType<typeof superviseWatch> => {
  const script = join(dir, "child.mjs");
  writeFileSync(script, CHILD);
  return superviseWatch({
    execArgv: [],
    argv: ["node", script, logFile, mode],
    env: { ...process.env, ...env, CHILD_PATHS: JSON.stringify(paths) },
  });
};

const interrupt = (): void => {
  process.emit("SIGINT", "SIGINT");
};

vi.setConfig({ testTimeout: CHILD_TEST_TIMEOUT_MS });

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

    appendFileSync(watched, "b");
    await vi.waitFor(
      () => {
        expect(starts()).toBe(2);
      },
      { timeout: CHILD_START_TIMEOUT_MS },
    );
    expect(restartEnvs()).toEqual(["unset", "1"]);

    await new Promise((resolve) => {
      return setTimeout(resolve, 300);
    });
    interrupt();
    await expect(done).resolves.toBe(0);
  });

  test("starts again for a save made before the crashed child exited", async () => {
    const watched = join(dir, "config.yml");
    writeFileSync(watched, "a");
    const done = supervise("save-then-crash", [watched]);
    await vi.waitFor(
      () => {
        expect(starts()).toBe(2);
      },
      { timeout: CHILD_START_TIMEOUT_MS },
    );
    // The second child saved nothing: the supervisor waits.
    await new Promise((resolve) => {
      return setTimeout(resolve, SETTLED_MS);
    });
    expect(starts()).toBe(2);

    interrupt();
    await expect(done).resolves.toBe(0);
  });

  test("does not start again for a save the child handled itself", async () => {
    const watched = join(dir, "config.yml");
    writeFileSync(watched, "a");
    const done = supervise("handled-then-crash", [watched]);
    await vi.waitFor(
      () => {
        expect(starts()).toBe(1);
      },
      { timeout: CHILD_START_TIMEOUT_MS },
    );
    await new Promise((resolve) => {
      return setTimeout(resolve, SETTLED_MS);
    });
    expect(starts()).toBe(1);

    interrupt();
    await expect(done).resolves.toBe(0);
  });

  /** Starts, then returns the number of children once no more should start. */
  const settledStarts = async (
    mode: string,
    watched: string,
    expected: number,
    savingChildren = 1,
  ): Promise<number> => {
    const done = supervise(mode, [watched], {
      SAVING_CHILDREN: String(savingChildren),
    });
    await vi.waitFor(
      () => {
        expect(starts()).toBeGreaterThanOrEqual(expected);
      },
      { timeout: CHILD_START_TIMEOUT_MS },
    );
    await new Promise((resolve) => {
      return setTimeout(resolve, SETTLED_MS);
    });
    const count = starts();
    interrupt();
    await expect(done).resolves.toBe(0);
    return count;
  };

  test("does not restart for a file dated in the future", async () => {
    const watched = join(dir, "config.yml");
    writeFileSync(watched, "a");
    const future = new Date(Date.now() + FUTURE_OFFSET_MS);
    utimesSync(watched, future, future);

    await expect(settledStarts("crash", watched, 1)).resolves.toBe(1);
  });

  test("does not restart for a file the child rewrote as it was", async () => {
    const watched = join(dir, "config.yml");
    writeFileSync(watched, "a");

    await expect(settledStarts("rewrite-then-crash", watched, 1)).resolves.toBe(
      1,
    );
  });

  test("stops restarting at the limit for a file the child changes each time", async () => {
    const watched = join(dir, "config.yml");
    writeFileSync(watched, "a");
    const limit = 1 + MAX_MISSED_SAVE_RESTARTS;

    await expect(
      settledStarts("grow-then-crash", watched, limit),
    ).resolves.toBe(limit);
  });

  test("starts again for two missed saves in a row", async () => {
    const watched = join(dir, "config.yml");
    writeFileSync(watched, "a");

    await expect(settledStarts("save-then-crash", watched, 3, 2)).resolves.toBe(
      3,
    );
  });

  test("counts missed saves again after a successful run", async () => {
    const watched = join(dir, "config.yml");
    writeFileSync(watched, "a");
    const saves = MAX_MISSED_SAVE_RESTARTS + 2;

    await expect(
      settledStarts("succeed-save-crash", watched, saves + 1, saves),
    ).resolves.toBe(saves + 1);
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
