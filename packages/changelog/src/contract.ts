/**
 * Compile-time check that the package index satisfies the shared
 * `ChangelogModule` contract consumed by core and the CLI, so any drift fails
 * `ts:check`.
 *
 * @module
 */

import type { ChangelogModule } from "@graphql-markdown/types";

import type * as changelog from "./index.ts";

/** Fails to compile when `T` does not satisfy the contract. */
type Satisfies<T extends ChangelogModule> = T;

/** The package index, checked against the contract. */
export type ContractCheck = Satisfies<typeof changelog>;
