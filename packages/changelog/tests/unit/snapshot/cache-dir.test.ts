import { join } from "node:path";

import { DEFAULT_SNAPSHOT_DIR } from "../../../src/snapshot/source";
import { defaultSnapshotDir } from "../../../src/snapshot/dir";

/** Cache folder of `@graphql-markdown/git-diff`, which can share the parent. */
const GIT_CACHE_DIR_NAME = "git-history-cache";

describe("snapshot folders next to the git history cache", () => {
  test("never uses a snapshot folder name for the cache", () => {
    expect.assertions(2);
    const cacheDir = join(".graphql-markdown", GIT_CACHE_DIR_NAME);
    expect(cacheDir).not.toBe(DEFAULT_SNAPSHOT_DIR);
    expect(cacheDir).not.toBe(defaultSnapshotDir("cache"));
  });
});
