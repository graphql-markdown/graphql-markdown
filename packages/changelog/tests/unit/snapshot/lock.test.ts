import type * as FsPromises from "node:fs/promises";
import {
  lstat,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>();
  return {
    ...actual,
    lstat: vi.fn(actual.lstat),
    readFile: vi.fn(actual.readFile),
    rm: vi.fn(actual.rm),
  };
});

import { withSnapshotLock } from "../../../src/snapshot/lock";

const lstatMock = vi.mocked(lstat);
const readFileMock = vi.mocked(readFile);
const rmMock = vi.mocked(rm);

/** Age, well past the lock staleness delay, given to abandoned files. */
const ABANDONED_AGE_MS = 120_000;

const createGate = (): { opened: Promise<void>; open: () => void } => {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
};

describe("withSnapshotLock", () => {
  let dir: string;
  let lock: string;

  const writeAbandoned = async (path: string): Promise<void> => {
    await writeFile(path, "crashed");
    const past = new Date(Date.now() - ABANDONED_AGE_MS);
    await utimes(path, past, past);
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "gqlmd-lock-"));
    lock = join(dir, ".update.lock");
  });

  afterEach(async () => {
    vi.useRealTimers();
    await rm(dir, { recursive: true, force: true });
  });

  test("does not take over a lock replaced after it was judged stale", async () => {
    await writeAbandoned(lock);
    const judged = createGate();
    const resume = createGate();
    const actual = await vi.importActual<typeof FsPromises>("node:fs/promises");
    // The first contender reads the stale age, then is suspended.
    lstatMock.mockImplementationOnce(async (path) => {
      const stats = await actual.lstat(path);
      judged.open();
      await resume.opened;
      return stats;
    });
    const slowUpdate = vi.fn(async () => {});
    const slow = withSnapshotLock(dir, slowUpdate);
    const slowResult = expect(slow).rejects.toThrow(
      /another changelog update is running/i,
    );
    await judged.opened;

    // Meanwhile a second contender takes the lock over and keeps it.
    const entered = createGate();
    const done = createGate();
    let owner = "";
    const fast = withSnapshotLock(dir, async () => {
      owner = await readFile(lock, "utf8");
      entered.open();
      await done.opened;
    });
    await entered.opened;

    resume.open();
    await slowResult;
    expect(slowUpdate).not.toHaveBeenCalled();
    expect(await readFile(lock, "utf8")).toBe(owner);
    done.open();
    await fast;
    expect(await readdir(dir)).toEqual([]);
  });

  test("takes over despite claims left by crashed takeovers", async () => {
    await writeAbandoned(lock);
    await writeAbandoned(`${lock}.takeover-0`);
    await writeAbandoned(`${lock}.takeover-1`);

    await expect(
      withSnapshotLock(dir, async () => {
        return "updated";
      }),
    ).resolves.toBe("updated");
    expect(await readdir(dir)).toEqual([]);
  });

  test.each([
    ["nothing", undefined],
    ["a file", "kept"],
  ])("replaces a lock which is a link to %s", async (_name, content) => {
    const target = join(dir, "target");
    if (content !== undefined) {
      await writeFile(target, content);
    }
    await symlink(target, lock);

    await withSnapshotLock(dir, async () => {
      expect((await lstat(lock)).isFile()).toBe(true);
    });

    expect(await readdir(dir)).toEqual(content === undefined ? [] : ["target"]);
    if (content !== undefined) {
      expect(await readFile(target, "utf8")).toBe(content);
    }
  });

  test("skips and removes a claim which is a link", async () => {
    await writeAbandoned(lock);
    await symlink(join(dir, "nowhere"), `${lock}.takeover-0`);

    await withSnapshotLock(dir, async () => {});

    expect(await readdir(dir)).toEqual([]);
  });

  test("asks to retry later when the lock is held", async () => {
    await writeFile(lock, "other");

    await expect(withSnapshotLock(dir, async () => {})).rejects.toThrow(
      /a previous one was interrupted: retry in 60 seconds\.$/,
    );
  });

  test("leaves the lock to a takeover in progress", async () => {
    await writeAbandoned(lock);
    await writeFile(`${lock}.takeover-0`, "other");

    await expect(withSnapshotLock(dir, async () => {})).rejects.toThrow(
      /another changelog update is running/i,
    );
    expect(await readFile(lock, "utf8")).toBe("crashed");
  });

  test("removes stale claims once the lock is held, keeping fresh ones", async () => {
    await writeAbandoned(`${lock}.takeover-0`);
    await writeFile(`${lock}.takeover-1`, "other");

    await withSnapshotLock(dir, async () => {
      expect(await readdir(dir)).toEqual([
        ".update.lock",
        ".update.lock.takeover-1",
      ]);
    });
  });

  test("reports a stale lock that cannot be removed", async () => {
    await writeAbandoned(lock);
    const cause = Object.assign(new Error("EPERM: operation not permitted"), {
      code: "EPERM",
    });
    rmMock.mockRejectedValueOnce(cause);

    await expect(withSnapshotLock(dir, async () => {})).rejects.toMatchObject({
      message: expect.stringMatching(
        /^The lock file "\.update\.lock" left by an interrupted changelog update could not be removed: delete it and retry\. Cause: permission denied, EPERM/,
      ),
      cause,
    });
    expect(await readdir(dir)).toEqual([".update.lock"]);
  });

  test("refreshes its lock while the update runs, then stops", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });

    await withSnapshotLock(dir, async () => {
      const past = new Date(Date.now() - ABANDONED_AGE_MS);
      await utimes(lock, past, past);
      await vi.advanceTimersToNextTimerAsync();
      await vi.waitFor(async () => {
        const { mtimeMs } = await stat(lock);
        expect(mtimeMs).toBeGreaterThan(past.getTime());
      });
    });

    expect(vi.getTimerCount()).toBe(0);
  });

  test("does not refresh a lock holding another token", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });

    await withSnapshotLock(dir, async () => {
      await writeAbandoned(lock);
      const { mtimeMs } = await stat(lock);
      readFileMock.mockClear();
      await vi.advanceTimersToNextTimerAsync();
      await readFileMock.mock.results[0]!.value;
      await new Promise(setImmediate);
      expect((await stat(lock)).mtimeMs).toBe(mtimeMs);
    });
  });
});
