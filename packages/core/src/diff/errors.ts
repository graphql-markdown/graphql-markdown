/**
 * Error thrown when the configured diff module cannot be imported, as opposed
 * to a module that loads but does not honor the {@link DiffModule} contract.
 * {@link checkSchemaChanges} tells the two apart to preserve the legacy string form's
 * warn-and-regenerate fallback for its implicit module only, and
 * `resolveSchemaHasher` classifies the load failure on the error type and the
 * cause's code rather than on the message (the message always starts with
 * "Cannot find module", so message matching cannot distinguish "not
 * installed" from other load failures).
 *
 * Exported for call sites that classify the failure (e.g. watch/schema-hash);
 * not part of the public API.
 * @internal
 */
export class DiffModuleLoadError extends Error {
  public constructor(
    module: string,
    detail: string,
    options?: ErrorOptions & {
      /** The setting naming the module, when the message should mention it. */
      setting?: string;
    },
  ) {
    const configured =
      options?.setting === undefined
        ? ""
        : ` configured in "${options.setting}"`;
    super(
      `Cannot find module '${module}'${configured} from @graphql-markdown/core: ${detail}`,
      options,
    );
    this.name = "DiffModuleLoadError";
  }
}
