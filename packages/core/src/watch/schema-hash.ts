/**
 * Schema hash used to decide whether a watch run has anything to regenerate.
 *
 * @module watch/schema-hash
 */
import { createHash } from "node:crypto";

import type { GraphQLSchema } from "graphql";
import { printSchema } from "graphql";

import { log, LogLevel } from "@graphql-markdown/logger";
import { runtimeModuleSpecifier } from "@graphql-markdown/utils";

import { OPTIONAL_DEPENDENCY_RANGES } from "../optional-dependencies.ts";

const DIFF_MODULE = "@graphql-markdown/diff";

export type SchemaHasher = (schema: GraphQLSchema) => string;

const loadDiffHasher = async (): Promise<SchemaHasher | undefined> => {
  try {
    const specifier = runtimeModuleSpecifier(
      DIFF_MODULE,
      OPTIONAL_DEPENDENCY_RANGES[DIFF_MODULE],
    );
    const mod = (await import(specifier)) as { getSchemaHash?: SchemaHasher };
    return typeof mod.getSchemaHash === "function"
      ? mod.getSchemaHash
      : undefined;
  } catch {
    return undefined;
  }
};

// Applied directives are missing from `printSchema`, so a change that only
// touches them goes unseen. `@graphql-markdown/diff` hashes them, hence it is
// preferred; this is the fallback when that optional package is absent.
const printedHasher: SchemaHasher = (schema) => {
  return createHash("sha256").update(printSchema(schema)).digest("hex");
};

/**
 * Resolves the schema hash function.
 *
 * Uses `getSchemaHash` from the optional `@graphql-markdown/diff` package (SDL
 * with applied directives, definition order kept: the same hash as the diff
 * reference). Without it, falls back to a hash of the printed SDL and warns
 * that directive-only changes are not detected.
 *
 * @returns A function hashing a schema into a hex digest.
 */
export const resolveSchemaHasher = async (): Promise<SchemaHasher> => {
  const hasher = await loadDiffHasher();
  if (hasher) return hasher;
  log(
    `Install ${DIFF_MODULE} to detect schema changes that only touch directives.`,
    LogLevel.warn,
  );
  return printedHasher;
};
