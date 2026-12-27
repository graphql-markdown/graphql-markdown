import {
  cp,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema } from "graphql";

vi.mock("@graphql-markdown/logger", () => {
  return {
    log: vi.fn(),
    LogLevel: {
      debug: "debug",
      error: "error",
      info: "info",
      log: "log",
      success: "success",
      warn: "warn",
    },
  };
});

import { log } from "@graphql-markdown/logger";

import {
  readSnapshotEntries,
  updateSnapshot,
} from "../../../src/snapshot/source";

const added = (name: string): string => {
  return `Object field 'Query.${name}' was added`;
};
const removed = (name: string): string => {
  return `Object field 'Query.${name}' was removed`;
};

/** A `Query` with the fields, each `name` or `name: Type`. */
const query = (...fields: string[]) => {
  const list = fields.map((field) => {
    return field.includes(":") ? field : `${field}: Int`;
  });
  return buildSchema(`type Query { ${["_: Int", ...list].join(" ")} }`);
};

let root: string;
let count: number;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "changelog-baseline-"));
  count = 0;
});

afterEach(async () => {
  vi.clearAllMocks();
  await rm(root, { recursive: true, force: true });
});

/** A branch holding the entries of the given ones, as after a git merge. */
const branch = async (...from: string[]): Promise<string> => {
  const dir = join(root, String(++count));
  for (const source of from) {
    await cp(source, dir, { recursive: true });
  }
  return dir;
};

const record = async (dir: string, ...fields: string[]): Promise<string[]> => {
  const entry = await updateSnapshot(query(...fields), dir);
  return entry.changes
    .map((change) => {
      return change.message;
    })
    .sort();
};

const files = async (dir: string): Promise<string[]> => {
  return (await readdir(dir)).sort();
};

const load = async (dir: string, name: string) => {
  return JSON.parse(await readFile(join(dir, name), "utf8")) as {
    date: string;
    parents?: string[];
  };
};

const save = async (dir: string, name: string, entry: unknown) => {
  await writeFile(join(dir, name), JSON.stringify(entry));
};

/** Records the fields one after the other and returns the file names. */
const chain = async (dir: string, ...steps: string[][]): Promise<string[]> => {
  for (const fields of steps) {
    await record(dir, ...fields);
  }
  return files(dir);
};

/** Two branches which added `a` and `b` to a common entry, then merged. */
const merged = async (): Promise<string> => {
  const base = await branch();
  await record(base);
  const left = await branch(base);
  const right = await branch(base);
  await record(left, "a");
  await record(right, "b");
  return branch(left, right);
};

describe("update after a merge", () => {
  test("writes nothing when both branches recorded their change", async () => {
    const dir = await merged();
    const before = await files(dir);

    await expect(record(dir, "a", "b")).resolves.toEqual([]);

    await expect(files(dir)).resolves.toEqual(before);
  });

  test("records a removal and follows both entries", async () => {
    const dir = await merged();
    const before = await files(dir);
    const heads = before.slice(1);

    await expect(record(dir, "b")).resolves.toEqual([removed("a")]);

    const written = (await files(dir)).at(-1)!;
    await expect(load(dir, written)).resolves.toMatchObject({
      parents: heads,
    });
    await expect(record(dir, "b")).resolves.toEqual([]);
  });

  test("records the final change of a field changed on both branches", async () => {
    const base = await branch();
    await record(base, "a");
    const left = await branch(base);
    const right = await branch(base);
    await record(left, "a: String");
    await record(right, "a: Boolean");

    await expect(record(await branch(left, right), "a: ID")).resolves.toEqual([
      "Field 'Query.a' changed type from 'Boolean' to 'ID'",
      "Field 'Query.a' changed type from 'String' to 'ID'",
    ]);
  });

  test("records a change the other branch made and undid", async () => {
    const base = await branch();
    await record(base);
    const left = await branch(base);
    const right = await branch(base);
    await record(left, "x");
    await record(right, "x");
    await record(right);

    await expect(record(await branch(left, right), "x")).resolves.toEqual([
      added("x"),
    ]);
  });

  test("records a removal hidden by a later change back", async () => {
    const base = await branch();
    await record(base, "c");
    const left = await branch(base);
    const right = await branch(base);
    await record(left);
    await record(right, "c: String");
    await record(right, "c");

    await expect(record(await branch(left, right))).resolves.toEqual([
      removed("c"),
    ]);
  });

  test("merges three branches", async () => {
    const base = await branch();
    await record(base);
    const branches: string[] = [];
    for (const name of ["a", "b", "c"]) {
      const dir = await branch(base);
      await record(dir, name);
      branches.push(dir);
    }
    const dir = await branch(...branches);

    await expect(record(dir, "a", "b", "c")).resolves.toEqual([]);
    await expect(record(dir, "a", "b")).resolves.toEqual([removed("c")]);
  });

  test("merges two first entries", async () => {
    const left = await branch();
    const right = await branch();
    await record(left, "a");
    await record(right, "b");

    await expect(record(await branch(left, right), "a", "b")).resolves.toEqual([
      added("a"),
      added("b"),
    ]);
  });
});

describe("update of an unusual history", () => {
  test("compares entries without `parents` with the previous one", async () => {
    const dir = await branch();
    const names = await chain(dir, [], ["a"]);
    for (const name of names) {
      const entry = { ...(await load(dir, name)), parents: undefined };
      await save(dir, name, entry);
    }

    await expect(record(dir, "a", "b")).resolves.toEqual([added("b")]);
    const written = (await files(dir)).at(-1)!;
    await expect(load(dir, written)).resolves.toMatchObject({
      parents: [names[1]],
    });
  });

  test("ignores a deleted parent", async () => {
    const dir = await branch();
    const [, middle] = await chain(dir, [], ["a"], ["a", "b"]);
    await rm(join(dir, middle));

    await expect(record(dir, "a", "b", "c")).resolves.toContain(added("c"));
  });

  test("ignores stray files and an unreadable old entry", async () => {
    const dir = await branch();
    const [first] = await chain(dir, [], ["a"], ["a", "b"]);
    await writeFile(join(dir, first), "{");
    await writeFile(join(dir, "notes.json"), "{");

    await expect(record(dir, "a", "b")).resolves.toEqual([]);
  });

  test("records only the new change after a damaged middle entry", async () => {
    const dir = await branch();
    const [, middle] = await chain(dir, [], ["a"], ["a", "b"], ["a", "b", "c"]);
    await writeFile(join(dir, middle), "<<<<<<< HEAD");

    await expect(record(dir, "a", "b", "c", "d")).resolves.toEqual([
      added("d"),
    ]);
    expect(log).toHaveBeenCalledExactlyOnceWith(
      `The snapshot entry "${middle}" could not be read, so it is taken to follow the entry before it. Restore it from version control.`,
      "warn",
    );
  });

  test("stops on a damaged last entry and writes nothing", async () => {
    const dir = await branch();
    const names = await chain(dir, [], ["a"]);
    await writeFile(join(dir, names[1]), "<<<<<<< HEAD");

    await expect(record(dir, "a", "b")).rejects.toThrow(
      `The snapshot entry "${names[1]}" could not be read (invalid JSON)`,
    );
    await expect(files(dir)).resolves.toEqual(names);
    expect(log).not.toHaveBeenCalled();
  });

  test("stops on an unreadable entry nothing follows", async () => {
    const dir = await merged();
    const head = (await files(dir))[1];
    await writeFile(join(dir, head), "{");

    await expect(record(dir, "a", "b")).rejects.toThrow(
      `The snapshot entry "${head}" could not be read (invalid JSON), so it cannot be used as the baseline of the update. Nothing was written.`,
    );
  });

  test("stops on an unreadable entry needed to compare branches", async () => {
    const base = await branch();
    const [first] = await chain(base, []);
    const left = await branch(base);
    const right = await branch(base);
    await record(left, "a");
    await record(right, "b");
    const dir = await branch(left, right);
    await writeFile(join(dir, first), "{");

    await expect(record(dir, "a", "b")).rejects.toThrow(
      `The snapshot entry "${first}" could not be read (invalid JSON)`,
    );
  });

  test.each([
    ["each other", 1],
    ["itself", 0],
  ])("stops on entries following %s", async (_, target) => {
    const dir = await branch();
    const names = await chain(dir, [], ["a"]);
    const parents = [names[target]];
    await save(dir, names[0], { ...(await load(dir, names[0])), parents });
    if (target === 0) {
      await rm(join(dir, names[1]));
    }

    await expect(record(dir, "a", "b")).rejects.toThrow(
      /^The snapshot entries ".+\.json".* follow each other in a circle, so there is no newest entry\. Nothing was written\./,
    );
  });

  test.each([
    ["2999-01-01T00:00:00.000Z", "2999-01-01T00:00:00.001Z"],
    ["9999-12-31T23:59:59.999Z", "9999-12-31T23:59:59.999Z"],
  ])("dates an entry after one of %s", async (date, next) => {
    const dir = await branch();
    const [first] = await chain(dir, []);
    await save(dir, first, { ...(await load(dir, first)), date });

    await expect(updateSnapshot(query("a"), dir)).resolves.toMatchObject({
      date: next,
    });
    expect(log).toHaveBeenCalledWith(
      "A snapshot entry is dated in the future: the new entry is dated after it. Check the clock of the machine which wrote it.",
      "warn",
    );
    await expect(record(dir, "a")).resolves.toEqual([]);
  });

  test("keeps an entry with unusable `parents`", async () => {
    const dir = await branch();
    const [first] = await chain(dir, []);
    await save(dir, first, {
      ...(await load(dir, first)),
      parents: [1, "../outside.json", "x".repeat(300)],
    });

    await expect(readSnapshotEntries(dir)).resolves.toHaveLength(1);
    await expect(record(dir, "a")).resolves.toEqual([added("a")]);
  });
});

/** The fields present according to the newest statement about each. */
const statedFields = async (dir: string, names: string[]) => {
  // The first entry states the whole type, not its fields.
  const [first, ...entries] = (await readSnapshotEntries(dir)).reverse();
  const start = JSON.parse(
    await readFile(join(dir, `${first.ref}.json`), "utf8"),
  ) as { sdl: string };
  const messages = entries.flatMap((entry) => {
    return entry.changes.map((change) => {
      return change.message;
    });
  });
  return names.filter((name) => {
    return messages.reduce(
      (stated, message) => {
        return message === added(name) || (stated && message !== removed(name));
      },
      start.sdl.includes(` ${name}: `),
    );
  });
};

describe("random histories", () => {
  const SEED = 7;
  const HISTORIES = 25;
  const BRANCHES = 3;
  const STEPS = 3;
  const FIELDS = ["a", "b", "c"];

  let state = SEED;
  /** Deterministic pseudo-random coin (linear congruential generator). */
  const coin = (): boolean => {
    state = (state * 48_271) % 2_147_483_647;
    return state % 2 === 0;
  };
  const pick = (): string[] => {
    return FIELDS.filter(coin);
  };

  test("the newest statement about each field matches the schema", async () => {
    for (let run = 0; run < HISTORIES; run++) {
      const base = await branch();
      await record(base, ...pick());
      const branches: string[] = [];
      for (let index = 0; index < BRANCHES; index++) {
        const dir = await branch(base);
        for (let step = 0; step < STEPS; step++) {
          if (coin()) {
            await record(dir, ...pick());
          }
        }
        branches.push(dir);
      }
      const dir = await branch(...branches);
      const fields = pick();
      await record(dir, ...fields);

      expect({ run, stated: await statedFields(dir, FIELDS) }).toEqual({
        run,
        stated: fields,
      });
    }
  });
});
