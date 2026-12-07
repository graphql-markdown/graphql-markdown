import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  readFileSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const hooks = vi.hoisted(() => {
  return {
    nuxt: {
      options: {
        rootDir: "",
        buildDir: "",
        watch: [] as string[],
        dev: false,
        _prepare: false,
      },
      hook: vi.fn(),
      callHook: vi.fn(),
    },
  };
});

vi.mock("@nuxt/kit", () => {
  return {
    defineNuxtModule: (definition: unknown) => {
      return definition;
    },
    useNuxt: () => {
      return hooks.nuxt;
    },
  };
});

const WATCH_STARTED_FLAG = Symbol.for(
  "@graphql-markdown/nuxt-theme/watch-started",
);

const mod = (await import("../../modules/generate")).default as unknown as {
  meta: { name: string; configKey: string };
  defaults: { entry: string };
  setup: (options: { entry?: string; watch?: boolean }) => Promise<void>;
};

describe("generate module", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "generate-module-"));
    hooks.nuxt.options.rootDir = root;
    hooks.nuxt.options.buildDir = join(root, ".nuxt");
    hooks.nuxt.options.watch = [];
    hooks.nuxt.options.dev = false;
    hooks.nuxt.options._prepare = false;
    hooks.nuxt.hook.mockClear();
    hooks.nuxt.callHook.mockClear();
    (globalThis as Record<string, unknown>).__watchCalls = [];
    (globalThis as Record<string, unknown>).__generateCalls = 0;
    delete (globalThis as Record<symbol, unknown>)[WATCH_STARTED_FLAG];
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("declares its metadata and default entry", () => {
    expect(mod.meta).toEqual({
      name: "gqlmd-generate",
      configKey: "gqlmdGenerate",
    });
    expect(mod.defaults.entry).toBe("./generate-docs.ts");
  });

  it("watches the entry and awaits its generate()", async () => {
    writeFileSync(
      join(root, "entry.mjs"),
      "export const generate = async () => { globalThis.__generateCalls++; };",
    );

    await mod.setup({ entry: "./entry.mjs" });

    expect(hooks.nuxt.options.watch).toEqual([resolve(root, "entry.mjs")]);
    expect((globalThis as Record<string, unknown>).__generateCalls).toBe(1);
  });

  it("re-reads the entry when it changes between runs", async () => {
    const entry = join(root, "reload.ts");
    writeFileSync(
      entry,
      "export const generate = async () => { globalThis.__generateCalls += 1; };",
    );
    await mod.setup({ entry: "./reload.ts" });

    writeFileSync(
      entry,
      "export const generate = async () => { globalThis.__generateCalls += 10; };",
    );
    await mod.setup({ entry: "./reload.ts" });

    expect((globalThis as Record<string, unknown>).__generateCalls).toBe(11);
  });

  it("propagates errors thrown by generate()", async () => {
    writeFileSync(
      join(root, "fail.mjs"),
      'export const generate = async () => { throw new Error("boom"); };',
    );

    await expect(mod.setup({ entry: "./fail.mjs" })).rejects.toThrow("boom");
  });

  it("fails when the entry does not exist", async () => {
    await expect(mod.setup({ entry: "./missing.mjs" })).rejects.toThrow();
  });

  describe("in dev", () => {
    const writeWatchEntry = (name: string) => {
      writeFileSync(
        join(root, name),
        `export const generate = Object.assign(
          async () => { globalThis.__generateCalls++; },
          { watch: async (hooks) => {
            globalThis.__watchCalls.push(hooks);
            return { close: async () => { globalThis.__closed = true; } };
          } },
        );`,
      );
    };
    const watchCalls = () => {
      return (globalThis as Record<string, unknown>).__watchCalls as {
        restarted: boolean;
        onRestartRequired: () => void;
      }[];
    };

    const processWithSend = process as unknown as { send?: unknown };
    let originalSend: unknown;

    beforeEach(() => {
      hooks.nuxt.options.dev = true;
      // Forked (Nuxt CLI child) by default: the marker-file path.
      originalSend = processWithSend.send;
      processWithSend.send = vi.fn();
    });

    afterEach(() => {
      processWithSend.send = originalSend;
    });

    describe("without fork (--no-fork)", () => {
      beforeEach(() => {
        processWithSend.send = undefined;
      });

      it("reports the first start as not restarted and the second as restarted", async () => {
        writeWatchEntry("nofork.mjs");

        await mod.setup({ entry: "./nofork.mjs", watch: true });
        await mod.setup({ entry: "./nofork.mjs", watch: true });

        expect(
          watchCalls().map((call) => {
            return call.restarted;
          }),
        ).toEqual([false, true]);
      });

      it("does not write the marker file", async () => {
        writeWatchEntry("nomarker.mjs");

        await mod.setup({ entry: "./nomarker.mjs", watch: true });

        expect(
          existsSync(join(hooks.nuxt.options.buildDir, "gqlmd-watch-session")),
        ).toBe(false);
      });
    });

    it("uses watch, registers the close hook and restarts Nuxt when required", async () => {
      writeWatchEntry("watch.mjs");

      await mod.setup({ entry: "./watch.mjs", watch: true });

      expect(watchCalls()).toHaveLength(1);
      expect((globalThis as Record<string, unknown>).__generateCalls).toBe(0);
      expect(hooks.nuxt.hook).toHaveBeenCalledWith(
        "close",
        expect.any(Function),
      );

      watchCalls()[0]!.onRestartRequired();
      expect(hooks.nuxt.callHook).toHaveBeenCalledWith("restart", {
        hard: true,
      });

      const closeHook = hooks.nuxt.hook.mock
        .calls[0]![1] as () => Promise<void>;
      await closeHook();
      expect((globalThis as Record<string, unknown>).__closed).toBe(true);
    });

    it.each([
      ["_prepare", { watch: true }],
      ["watch: false", { watch: false }],
    ])("only generates once with %s", async (label, opts) => {
      writeWatchEntry("once.mjs");
      if (label === "_prepare") hooks.nuxt.options._prepare = true;

      await mod.setup({ entry: "./once.mjs", ...opts });

      expect(watchCalls()).toHaveLength(0);
      expect((globalThis as Record<string, unknown>).__generateCalls).toBe(1);
    });

    it("only generates once outside dev", async () => {
      writeWatchEntry("nodev.mjs");
      hooks.nuxt.options.dev = false;

      await mod.setup({ entry: "./nodev.mjs", watch: true });

      expect(watchCalls()).toHaveLength(0);
      expect((globalThis as Record<string, unknown>).__generateCalls).toBe(1);
    });

    it("calls generate() when the export has no watch()", async () => {
      writeFileSync(
        join(root, "plain.mjs"),
        "export const generate = async () => { globalThis.__generateCalls++; };",
      );

      await mod.setup({ entry: "./plain.mjs", watch: true });

      expect((globalThis as Record<string, unknown>).__generateCalls).toBe(1);
    });

    it("passes restarted: true to a second setup under the same CLI parent", async () => {
      writeWatchEntry("twice.mjs");

      await mod.setup({ entry: "./twice.mjs", watch: true });
      await mod.setup({ entry: "./twice.mjs", watch: true });

      expect(
        watchCalls().map((call) => {
          return call.restarted;
        }),
      ).toEqual([false, true]);
    });

    it("treats a marker from another CLI parent as not restarted", async () => {
      writeWatchEntry("other.mjs");
      mkdirSync(hooks.nuxt.options.buildDir, { recursive: true });
      writeFileSync(
        join(hooks.nuxt.options.buildDir, "gqlmd-watch-session"),
        String(process.ppid + 1),
      );

      await mod.setup({ entry: "./other.mjs", watch: true });

      expect(watchCalls()[0]!.restarted).toBe(false);
      expect(
        readFileSync(
          join(hooks.nuxt.options.buildDir, "gqlmd-watch-session"),
          "utf8",
        ),
      ).toBe(String(process.ppid));
    });

    it("never throws when the marker cannot be written", async () => {
      writeWatchEntry("nowrite.mjs");
      // A file where the build dir should be: mkdir/write fail.
      hooks.nuxt.options.buildDir = join(root, "entry-file");
      writeFileSync(hooks.nuxt.options.buildDir, "");

      await mod.setup({ entry: "./nowrite.mjs", watch: true });

      expect(watchCalls()[0]!.restarted).toBe(false);
    });
  });
});
