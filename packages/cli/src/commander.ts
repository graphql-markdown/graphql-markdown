/**
 * Single entry point to commander for this package.
 *
 * Commander v15 is ESM-only; this package requires Node.js 22.12.0 or later, which
 * supports synchronous require(esm) natively. TypeScript's node16 module mode
 * does not model this, so the import error is suppressed here, once.
 *
 * @module commander
 */

// @ts-expect-error TS1479
export { Command, InvalidArgumentError, Option } from "commander";
