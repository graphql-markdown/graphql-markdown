/**
 * Compile-time check that the package index satisfies the shared
 * `DiffGitModule` contract consumed by the changelog, so any drift fails
 * `ts:check`.
 *
 * @module
 */

import type { DiffGitModule } from "@graphql-markdown/types";

import type * as diffGit from "./index.ts";

/** Fails to compile when `T` does not satisfy the contract. */
type Satisfies<T extends DiffGitModule> = T;

/** The package index, checked against the contract. */
export type ContractCheck = Satisfies<typeof diffGit>;
