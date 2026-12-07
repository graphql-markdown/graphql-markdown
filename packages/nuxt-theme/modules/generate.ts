import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { defineNuxtModule, useNuxt } from "@nuxt/kit";
import { createJiti } from "jiti";

/** Marker file, in the build dir, recording which Nuxt CLI ran a watch session. */
const WATCH_SESSION_MARKER = "gqlmd-watch-session";

/** Global flag, set once a watch session starts in a non-forked process. */
const WATCH_STARTED_FLAG = Symbol.for(
  "@graphql-markdown/nuxt-theme/watch-started",
);

/**
 * Tells whether a watch session already started, then records it.
 *
 * Forked (`nuxt dev`, default): the dev server runs in a forked child and a hard
 * restart forks a new one, so globals are lost. The CLI parent (`ppid`) is
 * stable across forks and the build dir survives them, so a marker file keyed by
 * `ppid` is used. Any file error counts as "not restarted".
 *
 * Not forked (`nuxt dev --no-fork`): restarts happen in the same process, so
 * `ppid` is the shell and cannot tell a restart from a fresh launch. An
 * in-memory flag on globalThis is used instead, and the marker file is untouched.
 */
const markWatchSession = async (buildDir: string): Promise<boolean> => {
  if (typeof process.send !== "function") {
    const state = globalThis as Record<symbol, unknown>;
    const restarted = state[WATCH_STARTED_FLAG] === true;
    state[WATCH_STARTED_FLAG] = true;
    return restarted;
  }
  const marker = join(buildDir, WATCH_SESSION_MARKER);
  const session = String(process.ppid);
  let restarted: boolean;
  try {
    restarted = (await readFile(marker, "utf8")) === session;
  } catch {
    restarted = false;
  }
  try {
    await mkdir(buildDir, { recursive: true });
    await writeFile(marker, session);
  } catch {
    // Telemetry suppression is best-effort: never fail the dev server.
  }
  return restarted;
};

/**
 * Generates GraphQL API documentation before \@nuxt/content indexes the
 * content directory.
 *
 * The generation itself is an ordinary function call into the generator — the
 * programmatic entry point the layer advertises, and consuming projects' own
 * dogfooding of it. What has to be deliberate is *when* it runs.
 *
 * On a cold build (fresh clone, no generated files yet), a `build:before` hook
 * is too late: \@nuxt/content parses the content directory during its own module
 * setup, so the collection is indexed from a directory that does not exist yet
 * and the generated pages 404. It only appears to work once a previous run has
 * left the files behind.
 *
 * FIX: run generation directly in this module's own `setup()`, awaited, and
 * list this module before `@nuxt/content` in the layer's `nuxt.config.ts`
 * `modules` array. Nuxt's `installModules` (in \@nuxt/kit) installs modules
 * sequentially in a plain `for...of` loop with `await` on each one — verified
 * by reading `installModules`' source directly (node_modules/\@nuxt/kit/dist/
 * index.mjs) — so a module earlier in the resolved list is fully installed,
 * setup() included, before the next one starts. Layer modules are also
 * confirmed to resolve before the consuming app's own modules: `resolveModules`
 * (in the `nuxt` package) builds the modules Map from
 * `nuxt.options._layers.map(l => l.config).reverse()`, so an extended layer's
 * config (later in `_layers`) is processed first and its modules land earlier
 * in the Map's insertion order, which `installModules` then honors.
 *
 * An earlier version of this module tried registering a
 * `nuxt.hook("modules:before", ...)` listener instead, reasoning that hook
 * fires "before any module's setup". That is true, but backwards for a module
 * trying to listen for it FROM one of its own setup() calls: `modules:before` is called once,
 * before `resolveModules`/`installModules` even run — so by the time this
 * module's own `setup()` executes (which is inside `installModules`), the
 * `modules:before` hook has already fired and the listener registered here
 * would never run. This was caught by actually running the fixture's cold
 * build and finding `content/` was never created — the hook design looked
 * more "correct" on paper but was empirically wrong; the plain direct-call
 * design below is what `graphql-markdown-docs/modules/demo.ts` (the reference
 * implementation this was adapted from) actually does, and it works.
 *
 * A consuming project provides a `generate-docs.ts` export at its root (or a
 * custom path via `nuxt.config.ts`'s `gqlmdGenerate.entry` option) with a
 * `generate()` function. This module invokes it at the right time in the
 * lifecycle.
 *
 * In `nuxt dev`, when the export has a `watch()` method (as the generators of
 * `createGenerateDocs` and `combineGenerateDocs` do), the docs are generated
 * and then regenerated in-process whenever the schema changes, without
 * restarting Nuxt. Changes that cannot reload in-process (a JS/TS config,
 * formatter or loader module) restart Nuxt. Set `gqlmdGenerate.watch` to
 * `false` to generate once instead.
 */
export default defineNuxtModule<{ entry?: string; watch?: boolean }>({
  meta: { name: "gqlmd-generate", configKey: "gqlmdGenerate" },
  defaults: { entry: "./generate-docs.ts", watch: true },
  async setup(options) {
    const nuxt = useNuxt();
    const entryPath = resolve(nuxt.options.rootDir, options.entry!);

    // Editing generate-docs.ts itself restarts the dev server and
    // regenerates. In dev the schema is watched by the generator itself.
    nuxt.options.watch.push(entryPath);

    // Load the entry through a jiti instance with its module cache disabled.
    // `nuxi dev` restarts Nuxt inside the same process, so a plain dynamic
    // `import()` (even with a cache-busting query, which jiti ignores) would
    // hand back the first version of generate-docs.ts and silently ignore the
    // edit that triggered the restart. jiti also transpiles the .ts entry
    // itself, so this does not depend on the host process's loader hooks.
    const jiti = createJiti(import.meta.url, {
      moduleCache: false,
      fsCache: false,
      interopDefault: true,
    });
    const { generate } = await jiti.import<{
      generate: (() => Promise<void>) & {
        watch?: (hooks: {
          restarted: boolean;
          onRestartRequired: () => void;
        }) => Promise<{ close: () => Promise<void> }>;
      };
    }>(pathToFileURL(entryPath).href);

    if (
      nuxt.options.dev &&
      !nuxt.options._prepare &&
      options.watch !== false &&
      typeof generate.watch === "function"
    ) {
      const restarted = await markWatchSession(nuxt.options.buildDir);
      const handle = await generate.watch({
        restarted,
        onRestartRequired: () => {
          void nuxt.callHook("restart", { hard: true });
        },
      });
      nuxt.hook("close", async () => {
        return handle.close();
      });
      return;
    }
    await generate();
  },
});
