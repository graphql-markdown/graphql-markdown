// @ts-check

import { defineConfig } from "vitest/config";

/**
 * Checks on the built packages. Kept apart from `vitest.config.mjs`, whose tests
 * run without a build.
 */
export default defineConfig({
  test: {
    name: "Packaging",
    root: import.meta.dirname,
    environment: "node",
    include: ["**/*.packaging.mts"],
  },
});
