/**
 * Compile-time check that the package index satisfies the shared
 * `GitDiffModule` contract consumed by the changelog, so any drift fails
 * `ts:check`.
 *
 * @module
 */

import type { GitDiffModule } from "@graphql-markdown/types";

import type * as gitDiff from "./index.ts";

/** Fails to compile when `T` does not satisfy the contract. */
type Satisfies<T extends GitDiffModule> = T;

/** The package index, checked against the contract. */
export type ContractCheck = Satisfies<typeof gitDiff>;
