/**
 * Schema hash used to decide whether a watch run has anything to regenerate.
 *
 * The hash comes from the configured diff module when it exports
 * `getSchemaHash` (SDL with applied directives, definition order kept: the
 * same hash as the diff reference). Without such a module, it falls back to a
 * hash of the printed SDL.
 *
 * @module watch/schema-hash
 */
import { createHash } from "node:crypto";

import type { GraphQLSchema } from "graphql";
import { printSchema } from "graphql";

import { log, LogLevel } from "@graphql-markdown/logger";
import type {
  DiffMethodConfig,
  DiffModule,
  DiffOptions,
  Maybe,
  TypeDiffMethod,
} from "@graphql-markdown/types";

import { DiffModuleLoadError, loadDiffModule } from "../diff/index.ts";

export type SchemaHasher = (schema: GraphQLSchema) => string;

/**
 * Optional export looked up on the configured diff module, beyond the
 * {@link DiffModule} contract: a module able to hash a schema itself.
 */
interface SchemaHashExport {
  getSchemaHash?: SchemaHasher;
}

// Applied directives are missing from `printSchema`, so a change that only
// touches them goes unseen. A diff module exporting `getSchemaHash` hashes
// them, hence it is preferred; this is the fallback when no such module is
// configured.
const printedHasher: SchemaHasher = (schema) => {
  return createHash("sha256").update(printSchema(schema)).digest("hex");
};

/**
 * L1: describes why a diff module could not provide a hasher, so the warning
 * points at the actual problem instead of a generic message.
 *
 * DiffModuleLoadError always prefixes its message with "Cannot find module",
 * so message matching cannot tell "not installed" apart from other load
 * failures: classify on the error type and the cause's code
 * (ERR_MODULE_NOT_FOUND) instead.
 *
 * @param error - The error thrown while loading the module.
 * @returns A human-readable reason.
 * @internal
 */
const describeLoadFailure = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error);
  const cause = error instanceof DiffModuleLoadError ? error.cause : undefined;
  const causeCode =
    cause !== null && typeof cause === "object"
      ? (cause as { code?: unknown }).code
      : undefined;
  return causeCode === "ERR_MODULE_NOT_FOUND"
    ? `the module is not installed (${message})`
    : `the module failed to load (${message})`;
};

/**
 * Resolves the schema hash function from the configured diff module.
 *
 * When `diffMethod` is a {@link DiffMethodConfig} whose module exports
 * `getSchemaHash`, that function is used. Otherwise — no diff module
 * configured, module not loadable, or no `getSchemaHash` export — falls back
 * to a hash of the printed SDL and warns that directive-only changes are not
 * detected.
 *
 * @param diffMethod - The resolved `diffMethod` option.
 * @param options - The core diff options (`isDefaultTmpDir`, `schemaLocation`), passed to
 *   `loadDiffModule` so the module validation cache key matches the one
 *   `checkSchemaChanges` later uses: `validateOptions` runs once, not twice (L7).
 * @returns A function hashing a schema into a hex digest.
 */
export const resolveSchemaHasher = async (
  diffMethod?: Maybe<DiffMethodConfig | TypeDiffMethod>,
  options?: DiffOptions,
): Promise<SchemaHasher> => {
  // L2: when diffing is disabled (NONE/FORCE), the printed-SDL fallback warning
  // is noise — there is no diff module to configure.
  if (
    typeof diffMethod === "string" &&
    (diffMethod.toUpperCase() === "NONE" ||
      diffMethod.toUpperCase() === "FORCE")
  ) {
    return printedHasher;
  }

  if (
    diffMethod !== undefined &&
    diffMethod !== null &&
    typeof diffMethod === "object"
  ) {
    let fallbackReason: string | undefined;
    try {
      const mod = (await loadDiffModule(diffMethod, options)) as DiffModule &
        SchemaHashExport;
      if (typeof mod.getSchemaHash === "function") {
        return mod.getSchemaHash;
      }
      fallbackReason = `the module does not export a 'getSchemaHash' function`;
    } catch (error: unknown) {
      fallbackReason = describeLoadFailure(error);
    }
    log(
      `Watch mode hashes the printed schema because ${fallbackReason}: changes that only touch applied directives are not detected. Configure a diff module exporting \`getSchemaHash\` (e.g. @graphql-markdown/diff) to detect them.`,
      LogLevel.warn,
    );
    return printedHasher;
  }

  log(
    "Watch mode hashes the printed schema: changes that only touch applied directives are not detected. Configure a diff module exporting `getSchemaHash` (e.g. @graphql-markdown/diff) to detect them.",
    LogLevel.warn,
  );
  return printedHasher;
};
