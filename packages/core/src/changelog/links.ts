/**
 * Entity links for the schema changelog page.
 *
 * @packageDocumentation
 */
import {
  getNamedType,
  isDirective,
  isIntrospectionType,
  isObjectType,
  isSpecifiedScalarType,
  type GraphQLDirective,
  type GraphQLNamedType,
  type GraphQLObjectType,
  type GraphQLSchema,
} from "graphql";

import { getSchemaMap } from "@graphql-markdown/graphql";
import { toLink } from "@graphql-markdown/printer-legacy";
import type {
  EntityLinkResolver,
  Maybe,
  PrintLinkOptions,
} from "@graphql-markdown/types";

/**
 * Built-in types (`String`, `__Schema`, ...) are not linked. Built-in
 * directives are generated as pages like any other, so the link generation
 * alone decides for them.
 *
 * @param entity - The schema directive or type
 * @returns `true` when the entity is built in
 */
const isBuiltInType = (
  entity: GraphQLDirective | GraphQLNamedType,
): boolean => {
  return (
    !isDirective(entity) &&
    (isSpecifiedScalarType(entity) || isIntrospectionType(entity))
  );
};

/**
 * Finds the type declaring the last field of an operation path: `AdminQuery`
 * for `admin.users`.
 *
 * @param rootType - The root operation type the path starts from
 * @param path - The field names leading to the operation
 * @returns The declaring type, or `undefined` when the path cannot be followed
 */
const findDeclaringType = (
  rootType: GraphQLObjectType,
  path: readonly string[],
): GraphQLObjectType | undefined => {
  let type: GraphQLObjectType = rootType;
  for (const name of path.slice(0, -1)) {
    const fields = type.getFields();
    if (!Object.hasOwn(fields, name)) {
      return undefined;
    }
    const next = getNamedType(fields[name].type);
    if (!isObjectType(next)) {
      return undefined;
    }
    type = next;
  }
  return type;
};

/**
 * Builds the resolver the changelog page uses to link the types and
 * directives named in its messages. It reuses the printer's own link
 * generation (`toLink`) with the printer's options, so a changelog link points
 * at exactly the page the type's own documentation page lives at, whatever the
 * hierarchy, grouping, base URL or link root.
 *
 * Only the entities the documentation generates a page for resolve, as listed
 * by `getSchemaMap`: a removed type has none, nor has a type that only groups
 * namespaced operations (`AdminQuery`). The root operation types (`Query`,
 * `Mutation`, `Subscription`, whatever their names) have none either: they are
 * documented as one page per operation. An operation resolves from the field
 * declaring it (`Query.user`, or `AdminQuery.users` for `admin.users`), unless
 * that field is reached by several paths and so has several pages.
 *
 * @param schema - The current schema
 * @param options - The initialized printer options (`Printer.options`)
 * @returns The resolver, or `undefined` when the printer is not initialized
 */
export const createEntityLinkResolver = (
  schema: GraphQLSchema,
  options: Maybe<PrintLinkOptions>,
): EntityLinkResolver | undefined => {
  if (options === undefined || options === null) {
    return undefined;
  }
  const rootTypes = new Set<unknown>([
    schema.getQueryType(),
    schema.getMutationType(),
    schema.getSubscriptionType(),
  ]);
  const schemaMap = getSchemaMap(schema);
  const pagedEntities = new Set<unknown>(
    [
      schemaMap.directives,
      schemaMap.objects,
      schemaMap.unions,
      schemaMap.interfaces,
      schemaMap.enums,
      schemaMap.inputs,
      schemaMap.scalars,
    ].flatMap((entities) => {
      return Object.values(entities ?? {});
    }),
  );
  // Operation pages by the coordinate of the field declaring them, `undefined`
  // when several paths lead to that field.
  const operations = new Map<
    string,
    { name: string; operation: unknown; category: string } | undefined
  >();
  for (const [rootType, category] of [
    [schema.getQueryType(), "queries"],
    [schema.getMutationType(), "mutations"],
    [schema.getSubscriptionType(), "subscriptions"],
  ] as const) {
    if (!rootType) {
      continue;
    }
    for (const [name, operation] of Object.entries(schemaMap[category] ?? {})) {
      const path = name.split(".");
      const declaringType = findDeclaringType(rootType, path);
      if (declaringType === undefined) {
        continue;
      }
      const coordinate = `${declaringType.name}.${path.at(-1)}`;
      operations.set(
        coordinate,
        operations.has(coordinate)
          ? undefined
          : // Named after its whole path, as the printer groups it.
            { name, operation: { ...operation, name }, category },
      );
    }
  }
  const toPageUrl = (
    entity: unknown,
    name: string,
    category?: string,
  ): string | undefined => {
    const { url } = toLink(entity, name, category, options);
    // `#` is the fallback of an entity without a page of its own.
    return typeof url === "string" && url !== "" && url !== "#"
      ? url
      : undefined;
  };
  return (entityName) => {
    if (operations.has(entityName)) {
      const page = operations.get(entityName);
      return page && toPageUrl(page.operation, page.name, page.category);
    }
    const entity = entityName.startsWith("@")
      ? schema.getDirective(entityName.slice(1))
      : schema.getType(entityName);
    if (
      !entity ||
      !pagedEntities.has(entity) ||
      rootTypes.has(entity) ||
      isBuiltInType(entity)
    ) {
      return undefined;
    }
    return toPageUrl(entity, entityName);
  };
};
