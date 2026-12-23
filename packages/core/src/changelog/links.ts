/**
 * Entity links for the schema changelog page.
 *
 * @packageDocumentation
 */
import {
  isDirective,
  isIntrospectionType,
  isSpecifiedScalarType,
  type GraphQLDirective,
  type GraphQLNamedType,
  type GraphQLSchema,
} from "graphql";

import { getOperation } from "@graphql-markdown/graphql";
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
 * Builds the resolver the changelog page uses to link the types and
 * directives named in its messages. It reuses the printer's own link
 * generation (`toLink`) with the printer's options, so a changelog link points
 * at exactly the page the type's own documentation page lives at, whatever the
 * hierarchy, grouping, base URL or link root.
 *
 * Only entities of the current schema resolve: a removed type has no page. The
 * root operation types (`Query`, `Mutation`, `Subscription`, whatever their
 * names) have none either: they are documented as one page per operation, which
 * their fields (`Query.user`) resolve to.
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
  // Operation pages by coordinate (`Query.user`), with their category. A root
  // field returning a namespace of operations has no page and is not listed.
  const operations = new Map<
    string,
    { name: string; operation: unknown; category: string }
  >();
  for (const [rootType, kind, category] of [
    [schema.getQueryType(), "query", "queries"],
    [schema.getMutationType(), "mutation", "mutations"],
    [schema.getSubscriptionType(), "subscription", "subscriptions"],
  ] as const) {
    if (!rootType) {
      continue;
    }
    for (const [name, operation] of Object.entries(
      getOperation(rootType, kind),
    )) {
      operations.set(`${rootType.name}.${name}`, {
        name,
        operation,
        category,
      });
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
    const operation = operations.get(entityName);
    if (operation !== undefined) {
      return toPageUrl(operation.operation, operation.name, operation.category);
    }
    const entity = entityName.startsWith("@")
      ? schema.getDirective(entityName.slice(1))
      : schema.getType(entityName);
    if (
      entity === undefined ||
      entity === null ||
      rootTypes.has(entity) ||
      isBuiltInType(entity)
    ) {
      return undefined;
    }
    return toPageUrl(entity, entityName);
  };
};
