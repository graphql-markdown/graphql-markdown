import type * as FsPromises from "node:fs/promises";
import {
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>();
  return { ...actual, stat: vi.fn(actual.stat) };
});

import { withSnapshotLock } from "../../../src/snapshot/lock";

const statMock = vi.mocked(stat);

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
    await rm(dir, { recursive: true, force: true });
  });

  test("does not take over a lock replaced after it was judged stale", async () => {
    await writeAbandoned(lock);
    const judged = createGate();
    const resume = createGate();
    const actual = await vi.importActual<typeof FsPromises>("node:fs/promises");
    // The first contender reads the stale age, then is suspended.
    statMock.mockImplementationOnce(async (path) => {
      const stats = await actual.stat(path);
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

  test("leaves the lock to a takeover in progress", async () => {
    await writeAbandoned(lock);
    await writeFile(`${lock}.takeover-0`, "other");

    await expect(withSnapshotLock(dir, async () => {})).rejects.toThrow(
      /another changelog update is running/i,
    );
    expect(await readFile(lock, "utf8")).toBe("crashed");
  });
});
