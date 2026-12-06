import {
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createFileWatcher } from "../../../src/watch/file-watcher";

const waitFor = async (check: () => boolean, ms = 5000): Promise<boolean> => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await new Promise((done) => {
      return setTimeout(done, 25);
    });
  }
  return check();
};

describe("createFileWatcher", () => {
  let dir: string;
  let closers: (() => void)[];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "gqlmd-watch-"));
    closers = [];
  });
  afterEach(() => {
    closers.forEach((close) => {
      return close();
    });
    rmSync(dir, { recursive: true, force: true });
  });

  const start = (
    options: Omit<Parameters<typeof createFileWatcher>[0], "onChange">,
  ): string[] => {
    const seen: string[] = [];
    const watcher = createFileWatcher({
      ...options,
      onChange: (paths) => {
        return seen.push(...paths);
      },
    });
    closers.push(watcher.close);
    return seen;
  };

  test("reports changes to a watched file, also through an atomic rename", async () => {
    const file = join(dir, "schema.graphql");
    writeFileSync(file, "a");
    const seen = start({ files: [{ path: file }], globs: [], exclude: [] });
    writeFileSync(join(dir, "other.txt"), "x");
    let round = 0;
    expect(
      await waitFor(() => {
        writeFileSync(join(dir, "schema.graphql.tmp"), String(round++));
        renameSync(join(dir, "schema.graphql.tmp"), file);
        return seen.includes(file);
      }),
    ).toBe(true);
    expect(
      seen.every((path) => {
        return path === file;
      }),
    ).toBe(true);
  });

  test("watches glob trees, including new directories, and skips excluded ones", async () => {
    mkdirSync(join(dir, "schemas", "node_modules"), { recursive: true });
    const seen = start({
      files: [],
      globs: [
        {
          base: join(dir, "schemas"),
          pattern: join(dir, "schemas/**/*.graphql"),
          extension: ".graphql",
          recursive: true,
        },
      ],
      exclude: ["node_modules"],
    });
    writeFileSync(join(dir, "schemas", "ignored.txt"), "a");
    writeFileSync(join(dir, "schemas", "node_modules", "n.graphql"), "a");
    // native watchers can take a moment to arm: keep writing until seen
    let first = 0;
    expect(
      await waitFor(() => {
        writeFileSync(join(dir, "schemas", "a.graphql"), String(first++));
        return seen.includes(join(dir, "schemas", "a.graphql"));
      }),
    ).toBe(true);
    expect(
      seen.some((p) => {
        return p.endsWith("ignored.txt");
      }),
    ).toBe(false);
    expect(
      seen.some((p) => {
        return p.includes("node_modules");
      }),
    ).toBe(false);

    mkdirSync(join(dir, "schemas", "deep"));
    const deep = join(dir, "schemas", "deep", "b.graphql");
    // the watcher for the new directory is added asynchronously: keep writing
    let count = 0;
    expect(
      await waitFor(() => {
        writeFileSync(deep, String(count++));
        return seen.includes(deep);
      }),
    ).toBe(true);
  });

  test("does not watch excluded directories created after start", async () => {
    mkdirSync(join(dir, "schemas"));
    const seen = start({
      files: [],
      globs: [
        {
          base: join(dir, "schemas"),
          pattern: join(dir, "schemas/**/*.graphql"),
          extension: ".graphql",
          recursive: true,
        },
      ],
      exclude: ["node_modules"],
    });
    mkdirSync(join(dir, "schemas", "node_modules"));
    let round = 0;
    expect(
      await waitFor(() => {
        writeFileSync(
          join(dir, "schemas", "node_modules", "n.graphql"),
          String(round),
        );
        writeFileSync(join(dir, "schemas", "a.graphql"), String(round++));
        return seen.includes(join(dir, "schemas", "a.graphql"));
      }),
    ).toBe(true);
    let extra = 0;
    await waitFor(() => {
      writeFileSync(
        join(dir, "schemas", "node_modules", "n.graphql"),
        String(extra),
      );
      return extra++ >= 5;
    });
    expect(
      seen.some((p) => {
        return p.includes("node_modules");
      }),
    ).toBe(false);
  });

  test("a flat glob ignores subdirectories", async () => {
    mkdirSync(join(dir, "schemas", "nested"), { recursive: true });
    const seen = start({
      files: [],
      globs: [
        {
          base: join(dir, "schemas"),
          pattern: join(dir, "schemas/*.graphql"),
          extension: ".graphql",
          recursive: false,
        },
      ],
      exclude: [],
    });
    const nested = join(dir, "schemas", "nested", "n.graphql");
    let first = 0;
    expect(
      await waitFor(() => {
        writeFileSync(nested, String(first));
        writeFileSync(join(dir, "schemas", "a.graphql"), String(first++));
        return seen.includes(join(dir, "schemas", "a.graphql"));
      }),
    ).toBe(true);
    expect(seen).not.toContain(nested);
  });

  test("stops reporting after close", async () => {
    const file = join(dir, "schema.graphql");
    writeFileSync(file, "a");
    const seen: string[] = [];
    const watcher = createFileWatcher({
      files: [{ path: file }],
      globs: [],
      exclude: [],
      onChange: (paths) => {
        return seen.push(...paths);
      },
    });
    watcher.close();
    writeFileSync(file, "b");
    await new Promise((done) => {
      return setTimeout(done, 300);
    });
    expect(seen).toEqual([]);
  });

  test("tolerates missing directories", () => {
    expect(() => {
      return start({
        files: [{ path: join(dir, "nope", "x.graphql") }],
        globs: [{ base: join(dir, "nope2"), pattern: "x" }],
        exclude: [],
      });
    }).not.toThrow();
  });
});
