// @ts-check

// Set by mutation.yml on a shard of a package: the files it mutates, as a JSON
// array. The score of a shard alone means nothing, so mutation-shards.mts
// applies the `break` threshold to the merged report instead.
const shardFiles = process.env.MUTATION_SHARD_FILES;

// Minimum mutation score (percent) of a full, unsharded run before Stryker fails.
const BREAK_THRESHOLD = 70;

/**
 * @type {import('@stryker-mutator/api/core').PartialStrykerOptions}
 */
const config = {
  // No `buildCommand`: `tsgo --build` ran on instrumented sources (mutant
  // switches) and failed with TS9010/TS9013 under `isolatedDeclarations`.
  // Vitest transpiles `src` on the fly and the shared Vitest config aliases
  // sibling `@graphql-markdown/*` imports to their `src`, so the sandbox build
  // is not needed; type errors in mutants are still caught by the typescript
  // checker below.
  checkers: ["typescript"],
  plugins: [
    "@stryker-mutator/vitest-runner",
    "@stryker-mutator/typescript-checker",
  ],
  commandRunner: { command: "npm run test:ci" },
  // The Vitest runner forces "perTest" and does not allow overriding it.
  coverageAnalysis: "perTest",
  dashboard: {},
  ignorePatterns: [
    "/assets",
    "/build",
    "/config",
    "/coverage",
    "/dist",
    "/docs",
  ],
  ignoreStatic: true,
  inPlace: false,
  mutate: shardFiles === undefined ? ["src/**/*.ts"] : JSON.parse(shardFiles),
  packageManager: "npm",
  reporters: ["html", "json"],
  symlinkNodeModules: true,
  testRunner: "vitest",
  testRunnerNodeArgs: [],
  thresholds: {
    high: 85,
    low: 75,
    break: shardFiles === undefined ? BREAK_THRESHOLD : null,
  },
  tsconfigFile: "tsconfig.json",
  typescriptChecker: {
    prioritizePerformanceOverAccuracy: true,
  },
  vitest: {
    configFile: "vitest.config.mjs",
    // Integration specs exercise the generator end to end rather than
    // importing the mutated module directly, so Vitest's related-test
    // filtering would skip the tests that actually cover those mutants.
    related: false,
    // Only `dir`, `related` and `configFile` are accepted here — the runner's
    // schema sets `additionalProperties: false`, so anything else is a hard
    // config error rather than an ignored key. In particular there is no
    // `reporters` option: the runner never forwards one to Vitest, and it
    // already silences test output with `onConsoleLog: () => false`. To make a
    // Stryker run quieter, use the top-level `logLevel` instead.
  },
  warnings: true,
};

export default config;
