// @ts-check
/**
 * @type {import('@stryker-mutator/api/core').PartialStrykerOptions}
 */

import config from "@graphql-markdown/tooling-config/stryker";

export default {
  ...config,
  // The shared config keeps `assets` out of the sandbox, but the homepage
  // test reads `assets/generated.md` to assert the inlined template has not
  // drifted from it. Re-include that one file so the sandbox can serve it.
  // The @spectaql recipe test checks that docs/customize/hooks.md shows the
  // tested recipe verbatim; that file is outside the package, so the sandbox
  // copy can't read it. It still runs in the regular test jobs.
  ignorePatterns: [
    ...(config.ignorePatterns ?? []),
    "!assets/generated.md",
    "tests/integration/spectaql-recipe.spec.ts",
    "tests/__data__/spectaql",
  ],
};
