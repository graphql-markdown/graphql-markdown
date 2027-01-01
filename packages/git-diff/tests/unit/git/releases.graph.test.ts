import { vi } from "vitest";

const { log, listTagsByCommit } = vi.hoisted(() => {
  return { log: vi.fn(), listTagsByCommit: vi.fn() };
});

vi.mock("isomorphic-git", () => {
  return { default: { log } };
});
vi.mock("../../../src/git/adapter.ts", () => {
  return { openRepository: vi.fn(), resolveHead: vi.fn() };
});
vi.mock("../../../src/git/tags.ts", () => {
  return { listTagsByCommit };
});

import { computeReleaseInfo } from "../../../src/git/releases";

const entry = (oid: string, ...parent: string[]) => {
  return { oid, commit: { parent } };
};

describe("computeReleaseInfo on crafted logs", () => {
  test("ignores a repeated oid, a duplicated parent and a parent outside the walked set", async () => {
    log.mockResolvedValue([
      entry("c", "b", "b", "outside"),
      entry("b", "a"),
      entry("b", "zzz"),
      entry("a"),
    ]);
    listTagsByCommit.mockResolvedValue(new Map([["b", ["v1"]]]));
    const info = await computeReleaseInfo("/repo", {});
    expect(Object.fromEntries(info.releaseByCommit)).toEqual({
      b: "v1",
      a: "v1",
    });
    expect(info.latestRelease).toBe("v1");
    expect(info.hasTags).toBe(true);
  });

  test("gives no release to a commit without a tagged descendant", async () => {
    log.mockResolvedValue([entry("b", "a"), entry("a")]);
    listTagsByCommit.mockResolvedValue(new Map());
    const info = await computeReleaseInfo("/repo", {});
    expect(info.releaseByCommit.size).toBe(0);
    expect(info.latestRelease).toBeUndefined();
    expect(info.hasTags).toBe(false);
  });
});
