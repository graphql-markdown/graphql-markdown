import type { OutputAdapter } from "@graphql-markdown/types";

import { createStagingAdapter } from "../../../src/fs/staging-adapter";

const makeTarget = (
  initial: Record<string, string> = {},
  withRemove = true,
) => {
  const files = new Map(Object.entries(initial));
  const target: OutputAdapter = {
    writeFile: vi.fn(async (p: string, c: string) => {
      files.set(p, c);
    }),
    readFile: vi.fn(async (p: string) => {
      return files.get(p);
    }),
    ensureDir: vi.fn(async () => {}),
  };
  if (withRemove) {
    target.removeFile = vi.fn(async (p: string) => {
      files.delete(p);
    });
  }
  return { files, target };
};

describe("createStagingAdapter", () => {
  test("writeFile() stages without touching the target", async () => {
    expect.assertions(2);
    const { target } = makeTarget();
    const { adapter, writtenPaths } = createStagingAdapter(target);

    await adapter.writeFile("a.md", "A");

    expect(target.writeFile).not.toHaveBeenCalled();
    expect([...writtenPaths()]).toStrictEqual(["a.md"]);
  });

  test("readFile() returns staged content over the target", async () => {
    expect.assertions(2);
    const { target } = makeTarget({ "a.md": "old" });
    const { adapter } = createStagingAdapter(target);

    await adapter.writeFile("a.md", "new");

    expect(await adapter.readFile("a.md")).toBe("new");
    expect(target.readFile).not.toHaveBeenCalled();
  });

  test("readFile() delegates to the target for unknown paths", async () => {
    expect.assertions(2);
    const { target } = makeTarget({ "b.md": "B" });
    const { adapter } = createStagingAdapter(target);

    expect(await adapter.readFile("b.md")).toBe("B");
    expect(target.readFile).toHaveBeenCalledWith("b.md");
  });

  test("readFile() hides previous paths until rewritten", async () => {
    expect.assertions(3);
    const { target } = makeTarget({ "toc.yml": "stale" });
    const { adapter } = createStagingAdapter(target, {
      previousPaths: new Set(["toc.yml"]),
    });

    expect(await adapter.readFile("toc.yml")).toBeUndefined();
    expect(target.readFile).not.toHaveBeenCalled();

    await adapter.writeFile("toc.yml", "fresh");

    expect(await adapter.readFile("toc.yml")).toBe("fresh");
  });

  test("ensureDir() creates the directory without emptying it", async () => {
    expect.assertions(1);
    const { target } = makeTarget();
    const { adapter } = createStagingAdapter(target);

    await adapter.ensureDir!("dir", { forceEmpty: true });

    expect(target.ensureDir).toHaveBeenCalledExactlyOnceWith("dir");
  });

  test("forceEmpty is applied on flush, before writing", async () => {
    expect.assertions(2);
    const { target } = makeTarget();
    const order: string[] = [];
    vi.mocked(target.ensureDir!).mockImplementation(async (_dir, options) => {
      if (options?.forceEmpty === true) {
        order.push("empty");
      }
    });
    vi.mocked(target.writeFile).mockImplementation(async (path) => {
      order.push(`write:${path}`);
    });
    const { adapter, flush } = createStagingAdapter(target);

    await adapter.ensureDir!("dir", { forceEmpty: true });
    await adapter.writeFile("dir/a.md", "a");

    expect(order).toStrictEqual([]);
    await flush();
    expect(order).toStrictEqual(["empty", "write:dir/a.md"]);
  });

  test("a run that is never flushed leaves the target untouched", async () => {
    expect.assertions(2);
    const { target } = makeTarget();
    const { adapter } = createStagingAdapter(target);

    await adapter.ensureDir!("dir", { forceEmpty: true });
    await adapter.writeFile("dir/a.md", "a");

    expect(target.ensureDir).not.toHaveBeenCalledWith("dir", {
      forceEmpty: true,
    });
    expect(target.writeFile).not.toHaveBeenCalled();
  });

  test("ensureDir is absent when the target has none", () => {
    expect.assertions(1);
    const { target } = makeTarget();
    delete target.ensureDir;

    expect(createStagingAdapter(target).adapter.ensureDir).toBeUndefined();
  });

  test("flush() writes new and changed pages, skips unchanged", async () => {
    expect.assertions(4);
    const { files, target } = makeTarget({ "same.md": "S", "diff.md": "old" });
    const { adapter, flush } = createStagingAdapter(target);

    await adapter.writeFile("same.md", "S");
    await adapter.writeFile("diff.md", "new");
    await adapter.writeFile("fresh.md", "F");
    const result = await flush();

    expect(result).toStrictEqual({
      written: ["diff.md", "fresh.md"],
      unchanged: ["same.md"],
      removed: [],
      stale: [],
    });
    expect(target.writeFile).toHaveBeenCalledTimes(2);
    expect(files.get("diff.md")).toBe("new");
    expect(files.get("fresh.md")).toBe("F");
  });

  test("flush() removes previous paths not rewritten", async () => {
    expect.assertions(3);
    const { files, target } = makeTarget({ "keep.md": "K", "gone.md": "G" });
    const { adapter, flush } = createStagingAdapter(target, {
      previousPaths: new Set(["keep.md", "gone.md"]),
    });

    await adapter.writeFile("keep.md", "K");
    const result = await flush();

    expect(result.removed).toStrictEqual(["gone.md"]);
    expect(target.removeFile).toHaveBeenCalledWith("gone.md");
    expect(files.has("gone.md")).toBeFalsy();
  });

  test("flush() reports stale paths when the target has no removeFile", async () => {
    expect.assertions(2);
    const { files, target } = makeTarget({ "gone.md": "G" }, false);
    const { flush } = createStagingAdapter(target, {
      previousPaths: new Set(["gone.md"]),
    });

    const result = await flush();

    expect(result).toStrictEqual({
      written: [],
      unchanged: [],
      removed: [],
      stale: ["gone.md"],
    });
    expect(files.has("gone.md")).toBeTruthy();
  });

  test("nothing reaches the target unless flush() is called", async () => {
    expect.assertions(3);
    const { target } = makeTarget({ "gone.md": "G" });
    const { adapter } = createStagingAdapter(target, {
      previousPaths: new Set(["gone.md"]),
    });

    await adapter.writeFile("a.md", "A");

    expect(target.writeFile).not.toHaveBeenCalled();
    expect(target.removeFile).not.toHaveBeenCalled();
    expect(target.readFile).not.toHaveBeenCalled();
  });

  test("each call returns a new adapter identity", () => {
    expect.assertions(1);
    const { target } = makeTarget();

    expect(createStagingAdapter(target).adapter).not.toBe(
      createStagingAdapter(target).adapter,
    );
  });
});
