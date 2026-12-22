/**
 * Mapping of GraphQL Inspector change types to the structured
 * {@link SchemaChangePath} and {@link SchemaChangeCategory} of a
 * {@link SchemaChange}.
 *
 * The table is driven by `change.meta` (the structured data of a change), not
 * by `change.path`, whose format is inconsistent across Inspector change types.
 *
 * @module \@graphql-markdown/diff/change-path
 */

import type {
  SchemaChangeCategory,
  SchemaChangePath,
} from "@graphql-markdown/types";

/** Structured data attached to a GraphQL Inspector change. */
type ChangeMeta = Readonly<Record<string, unknown>>;

/** Resolves the entity a change affects from the change meta, `undefined` when the meta lacks the needed names. */
type PathResolver = (meta: ChangeMeta) => SchemaChangePath | undefined;

/**
 * Mapping rule of one Inspector change type.
 */
interface ChangeRule {
  /** Category of the change. */
  category: SchemaChangeCategory;
  /** Resolves the targeted entity from the change meta. */
  resolve: PathResolver;
  /**
   * Meta key holding the name of an applied directive, for the
   * `DIRECTIVE_USAGE_*` changes. Usages of `@deprecated` are reported as
   * `deprecation` instead of `category`, as they duplicate the
   * `*_DEPRECATION_*` changes.
   */
  directiveKey?: string;
}

/** Name of the built-in directive marking an entity as deprecated. */
const DEPRECATED_DIRECTIVE = "deprecated";

/**
 * Reads a string value from the change meta.
 *
 * @param meta - The change meta
 * @param key - The meta key
 * @returns The value, or `undefined` when absent or not a non-empty string
 */
const str = (meta: ChangeMeta, key: string): string | undefined => {
  const value = meta[key];
  return typeof value === "string" && value !== "" ? value : undefined;
};

/**
 * Builds a resolver targeting a named type.
 *
 * @param typeKey - Meta key holding the type name
 * @returns The resolver
 */
const toType = (typeKey: string): PathResolver => {
  return (meta) => {
    const type = str(meta, typeKey);
    return type === undefined ? undefined : { kind: "type", type };
  };
};

/**
 * Builds a resolver targeting a member (field, input field or enum value) of a type.
 *
 * @param typeKey - Meta key holding the type name
 * @param memberKey - Meta key holding the member name
 * @returns The resolver
 */
const toMember = (typeKey: string, memberKey: string): PathResolver => {
  return (meta) => {
    const type = str(meta, typeKey);
    const member = str(meta, memberKey);
    return type === undefined || member === undefined
      ? undefined
      : { kind: "member", type, member };
  };
};

/**
 * Builds a resolver targeting an argument of a field.
 *
 * @param typeKey - Meta key holding the type name
 * @param memberKey - Meta key holding the field name
 * @param argumentKey - Meta key holding the argument name
 * @returns The resolver
 */
const toArgument = (
  typeKey: string,
  memberKey: string,
  argumentKey: string,
): PathResolver => {
  return (meta) => {
    const type = str(meta, typeKey);
    const member = str(meta, memberKey);
    const argument = str(meta, argumentKey);
    return type === undefined || member === undefined || argument === undefined
      ? undefined
      : { kind: "argument", type, member, argument };
  };
};

/**
 * Builds a resolver targeting a directive definition, optionally one of its arguments.
 *
 * @param directiveKey - Meta key holding the directive name
 * @param argumentKey - Optional meta key holding the directive argument name
 * @returns The resolver
 */
const toDirective = (
  directiveKey: string,
  argumentKey?: string,
): PathResolver => {
  return (meta) => {
    const directive = str(meta, directiveKey);
    if (directive === undefined) {
      return undefined;
    }
    const argument =
      argumentKey === undefined ? undefined : str(meta, argumentKey);
    return argument === undefined
      ? { kind: "directive", directive }
      : { kind: "directive", directive, argument };
  };
};

/** Resolver targeting the schema definition, which has no meta of its own. */
const toSchema: PathResolver = () => {
  return { kind: "schema" };
};

/**
 * Resolver of `DIRECTIVE_USAGE_ARGUMENT_*` changes, which describe their
 * target through the nearest ancestors of the directive argument.
 *
 * @param meta - The change meta
 * @returns The entity carrying the directive, `undefined` when it cannot be determined
 */
const toDirectiveUsageArgumentTarget: PathResolver = (meta) => {
  const type = str(meta, "parentTypeName");
  if (type === undefined) {
    return meta["parentTypeName"] === null ? toSchema(meta) : undefined;
  }
  const member =
    str(meta, "parentFieldName") ?? str(meta, "parentEnumValueName");
  if (member === undefined) {
    return { kind: "type", type };
  }
  const argument = str(meta, "parentArgumentName");
  return argument === undefined
    ? { kind: "member", type, member }
    : { kind: "argument", type, member, argument };
};

/**
 * Registers rules sharing the same resolver.
 *
 * @param resolve - The resolver of the change types
 * @param categories - Category of each change type
 * @param directiveKey - Meta key of the applied directive name, for `DIRECTIVE_USAGE_*` changes
 * @returns The rules, by Inspector change type
 */
const rules = (
  resolve: PathResolver,
  categories: Readonly<Record<string, SchemaChangeCategory>>,
  directiveKey?: string,
): [string, ChangeRule][] => {
  return Object.entries(categories).map(([type, category]) => {
    return [
      type,
      directiveKey === undefined
        ? { category, resolve }
        : { category, resolve, directiveKey },
    ];
  });
};

/**
 * Applied directive meta key by change direction: usages are added or removed.
 */
const USAGE_ADDED = "addedDirectiveName";
const USAGE_REMOVED = "removedDirectiveName";

/**
 * Rules for every GraphQL Inspector 9 change type. Changes on directive
 * definitions and on the schema definition target `directive` and `schema`
 * paths. Applied-directive (`DIRECTIVE_USAGE_*`) changes target the entity
 * they annotate.
 */
const CHANGE_RULES: ReadonlyMap<string, ChangeRule> = new Map([
  // Types
  ...rules(toType("addedTypeName"), { TYPE_ADDED: "added" }),
  ...rules(toType("typeName"), {
    TYPE_KIND_CHANGED: "changed",
    TYPE_DESCRIPTION_CHANGED: "description",
    TYPE_DESCRIPTION_ADDED: "description",
    TYPE_DESCRIPTION_REMOVED: "description",
  }),
  ...rules(toType("removedTypeName"), { TYPE_REMOVED: "removed" }),
  ...rules(toType("objectTypeName"), {
    OBJECT_TYPE_INTERFACE_ADDED: "changed",
    OBJECT_TYPE_INTERFACE_REMOVED: "changed",
  }),
  ...rules(toType("unionName"), {
    UNION_MEMBER_ADDED: "changed",
    UNION_MEMBER_REMOVED: "changed",
  }),

  // Fields
  ...rules(toMember("typeName", "addedFieldName"), { FIELD_ADDED: "added" }),
  ...rules(toMember("typeName", "removedFieldName"), {
    FIELD_REMOVED: "removed",
  }),
  ...rules(toMember("typeName", "fieldName"), {
    FIELD_TYPE_CHANGED: "changed",
    FIELD_DESCRIPTION_CHANGED: "description",
    FIELD_DESCRIPTION_ADDED: "description",
    FIELD_DESCRIPTION_REMOVED: "description",
    FIELD_DEPRECATION_ADDED: "deprecation",
    FIELD_DEPRECATION_REMOVED: "deprecation",
    FIELD_DEPRECATION_REASON_CHANGED: "deprecation",
    FIELD_DEPRECATION_REASON_ADDED: "deprecation",
    FIELD_DEPRECATION_REASON_REMOVED: "deprecation",
  }),

  // Field arguments
  ...rules(toArgument("typeName", "fieldName", "addedArgumentName"), {
    FIELD_ARGUMENT_ADDED: "added",
  }),
  ...rules(toArgument("typeName", "fieldName", "removedFieldArgumentName"), {
    FIELD_ARGUMENT_REMOVED: "removed",
  }),
  ...rules(toArgument("typeName", "fieldName", "argumentName"), {
    FIELD_ARGUMENT_TYPE_CHANGED: "changed",
    FIELD_ARGUMENT_DEFAULT_CHANGED: "changed",
    FIELD_ARGUMENT_DESCRIPTION_CHANGED: "description",
  }),

  // Input fields
  ...rules(toMember("inputName", "addedInputFieldName"), {
    INPUT_FIELD_ADDED: "added",
  }),
  ...rules(toMember("inputName", "removedFieldName"), {
    INPUT_FIELD_REMOVED: "removed",
  }),
  ...rules(toMember("inputName", "inputFieldName"), {
    INPUT_FIELD_TYPE_CHANGED: "changed",
    INPUT_FIELD_DEFAULT_VALUE_CHANGED: "changed",
    INPUT_FIELD_DESCRIPTION_ADDED: "description",
    INPUT_FIELD_DESCRIPTION_REMOVED: "description",
    INPUT_FIELD_DESCRIPTION_CHANGED: "description",
  }),

  // Enum values
  ...rules(toMember("enumName", "addedEnumValueName"), {
    ENUM_VALUE_ADDED: "added",
  }),
  ...rules(toMember("enumName", "removedEnumValueName"), {
    ENUM_VALUE_REMOVED: "removed",
  }),
  ...rules(toMember("enumName", "enumValueName"), {
    ENUM_VALUE_DESCRIPTION_CHANGED: "description",
    ENUM_VALUE_DEPRECATION_REASON_CHANGED: "deprecation",
    ENUM_VALUE_DEPRECATION_REASON_ADDED: "deprecation",
    ENUM_VALUE_DEPRECATION_REASON_REMOVED: "deprecation",
  }),

  // Directive definitions
  ...rules(toDirective("addedDirectiveName"), { DIRECTIVE_ADDED: "added" }),
  ...rules(toDirective("removedDirectiveName"), {
    DIRECTIVE_REMOVED: "removed",
  }),
  ...rules(toDirective("directiveName"), {
    DIRECTIVE_DESCRIPTION_CHANGED: "description",
    DIRECTIVE_LOCATION_ADDED: "changed",
    DIRECTIVE_LOCATION_REMOVED: "changed",
    DIRECTIVE_REPEATABLE_ADDED: "changed",
    DIRECTIVE_REPEATABLE_REMOVED: "changed",
  }),
  ...rules(toDirective("directiveName", "addedDirectiveArgumentName"), {
    DIRECTIVE_ARGUMENT_ADDED: "added",
  }),
  ...rules(toDirective("directiveName", "removedDirectiveArgumentName"), {
    DIRECTIVE_ARGUMENT_REMOVED: "removed",
  }),
  ...rules(toDirective("directiveName", "directiveArgumentName"), {
    DIRECTIVE_ARGUMENT_DESCRIPTION_CHANGED: "description",
    DIRECTIVE_ARGUMENT_DEFAULT_VALUE_CHANGED: "changed",
    DIRECTIVE_ARGUMENT_TYPE_CHANGED: "changed",
  }),

  // Schema definition
  ...rules(toSchema, {
    SCHEMA_QUERY_TYPE_CHANGED: "changed",
    SCHEMA_MUTATION_TYPE_CHANGED: "changed",
    SCHEMA_SUBSCRIPTION_TYPE_CHANGED: "changed",
  }),

  // Applied directives (DIRECTIVE_USAGE_*), targeting the annotated entity
  ...rules(toSchema, { DIRECTIVE_USAGE_SCHEMA_ADDED: "changed" }, USAGE_ADDED),
  ...rules(
    toSchema,
    { DIRECTIVE_USAGE_SCHEMA_REMOVED: "changed" },
    USAGE_REMOVED,
  ),
  ...[
    ["objectName", "OBJECT"],
    ["interfaceName", "INTERFACE"],
    ["unionName", "UNION_MEMBER"],
    ["enumName", "ENUM"],
    ["scalarName", "SCALAR"],
    ["inputObjectName", "INPUT_OBJECT"],
  ].flatMap(([typeKey, kind]) => {
    return [
      ...rules(
        toType(typeKey),
        { [`DIRECTIVE_USAGE_${kind}_ADDED`]: "changed" },
        USAGE_ADDED,
      ),
      ...rules(
        toType(typeKey),
        { [`DIRECTIVE_USAGE_${kind}_REMOVED`]: "changed" },
        USAGE_REMOVED,
      ),
    ];
  }),
  ...["FIELD", "FIELD_DEFINITION"].flatMap((kind) => {
    return [
      ...rules(
        toMember("typeName", "fieldName"),
        { [`DIRECTIVE_USAGE_${kind}_ADDED`]: "changed" },
        USAGE_ADDED,
      ),
      ...rules(
        toMember("typeName", "fieldName"),
        { [`DIRECTIVE_USAGE_${kind}_REMOVED`]: "changed" },
        USAGE_REMOVED,
      ),
    ];
  }),
  ...rules(
    toMember("inputObjectName", "inputFieldName"),
    { DIRECTIVE_USAGE_INPUT_FIELD_DEFINITION_ADDED: "changed" },
    USAGE_ADDED,
  ),
  ...rules(
    toMember("inputObjectName", "inputFieldName"),
    { DIRECTIVE_USAGE_INPUT_FIELD_DEFINITION_REMOVED: "changed" },
    USAGE_REMOVED,
  ),
  ...rules(
    toMember("enumName", "enumValueName"),
    { DIRECTIVE_USAGE_ENUM_VALUE_ADDED: "changed" },
    USAGE_ADDED,
  ),
  ...rules(
    toMember("enumName", "enumValueName"),
    { DIRECTIVE_USAGE_ENUM_VALUE_REMOVED: "changed" },
    USAGE_REMOVED,
  ),
  ...rules(
    toArgument("typeName", "fieldName", "argumentName"),
    { DIRECTIVE_USAGE_ARGUMENT_DEFINITION_ADDED: "changed" },
    USAGE_ADDED,
  ),
  ...rules(
    toArgument("typeName", "fieldName", "argumentName"),
    { DIRECTIVE_USAGE_ARGUMENT_DEFINITION_REMOVED: "changed" },
    USAGE_REMOVED,
  ),
  ...rules(
    toDirectiveUsageArgumentTarget,
    {
      DIRECTIVE_USAGE_ARGUMENT_ADDED: "changed",
      DIRECTIVE_USAGE_ARGUMENT_REMOVED: "changed",
    },
    "directiveName",
  ),
]);

/**
 * Structured path and category of a change.
 */
export interface ChangeClassification {
  /** The entity the change affects. */
  changePath?: SchemaChangePath;
  /** The normalized nature of the change. */
  category?: SchemaChangeCategory;
}

/**
 * Classifies a GraphQL Inspector change by its type and meta.
 *
 * Unknown change types, or changes whose meta lacks the expected names, are
 * left unclassified rather than failing, so a newer Inspector version never
 * breaks a run.
 *
 * @param type - The Inspector change type (e.g. `FIELD_ADDED`)
 * @param meta - The Inspector change meta
 * @returns The change path and category, both unset when the change cannot be classified
 */
export const classifyChange = (
  type: string,
  meta: unknown,
): ChangeClassification => {
  const rule = CHANGE_RULES.get(type);
  if (rule === undefined || typeof meta !== "object" || meta === null) {
    return {};
  }
  const changePath = rule.resolve(meta as ChangeMeta);
  if (changePath === undefined) {
    return {};
  }
  const isDeprecatedUsage =
    rule.directiveKey !== undefined &&
    str(meta as ChangeMeta, rule.directiveKey) === DEPRECATED_DIRECTIVE;
  return {
    changePath,
    category: isDeprecatedUsage ? "deprecation" : rule.category,
  };
};
