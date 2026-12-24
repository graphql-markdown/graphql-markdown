import {
  mkdtempSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { changedInputs, readInputState } from "../../../src/watch/input-state";

/** Longer than the granularity of file system timestamps. */
const TIMESTAMP_STEP_MS = 50;

describe("readInputState", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "gqlmd-state-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("sees a save that keeps the size and the modification time", async () => {
    const path = join(dir, "schema.graphql");
    writeFileSync(path, "a");
    const { atime, mtime } = statSync(path);
    const read = (): ReturnType<typeof readInputState> => {
      return readInputState({
        files: [{ path }],
        globs: [],
        restart: [],
        exclude: [],
      });
    };
    utimesSync(path, atime, mtime);
    const before = read();

    await sleep(TIMESTAMP_STEP_MS);
    writeFileSync(path, "b");
    utimesSync(path, atime, mtime);

    expect(changedInputs(before, read())).toStrictEqual([path]);
  });
});
