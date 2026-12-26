import { globSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, test, vi } from "vitest";

const root = join(import.meta.dirname, "../..");
const configs = globSync("packages/*/stryker.conf.mjs", { cwd: root });

interface Config {
  mutate: string[];
  thresholds: { break: number | null };
}

const load = async (path: string, shardFiles?: string): Promise<Config> => {
  vi.stubEnv("MUTATION_SHARD_FILES", shardFiles);
  // The shared config reads the variable when it is evaluated.
  vi.resetModules();
  const { default: config } = await import(
    pathToFileURL(join(root, path)).href
  );
  return config as Config;
};

afterEach(() => {
  vi.unstubAllEnvs();
});

test("finds the Stryker configs", () => {
  expect(configs.length).toBeGreaterThan(0);
});

describe.each(configs)("%s", (path) => {
  test("has no break threshold on a shard, and mutates its files", async () => {
    const config = await load(path, JSON.stringify(["src/a.ts"]));

    expect(config.thresholds.break).toBeNull();
    expect(config.mutate).toStrictEqual(["src/a.ts"]);
  });

  test("has a break threshold outside of a shard", async () => {
    const config = await load(path);

    expect(config.thresholds.break).toBeTypeOf("number");
  });
});
