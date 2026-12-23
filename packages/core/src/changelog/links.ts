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
 * root operation types (`Query`, `Mutation`, `Subscription`) have none either:
 * they are documented as one page per operation.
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
  return (entityName) => {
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
    const { url } = toLink(entity, entityName, undefined, options);
    // `#` is the fallback of an entity without a page of its own.
    return typeof url === "string" && url !== "" && url !== "#"
      ? url
      : undefined;
  };
};
