/**
 * Library for displaying relations between GraphQL schema entities.
 *
 * @see [Settings `printTypeOptions`](https://graphql-markdown.dev/docs/reference/settings#printtypeoptions)
 *
 * @packageDocumentation
 */

import type { GraphQLUnionType } from "graphql";
import {
  getNamedType,
  isDirective as isDirectiveType,
  isInterfaceType,
  isNamedType,
  isObjectType,
  isUnionType,
} from "graphql";

import type {
  GraphQLOperationType,
  GraphQLType,
  IGetRelation,
  Maybe,
  RelationOfField,
  RelationOfImplementation,
  RelationOfInterface,
  SchemaEntity,
  SchemaMap,
} from "@graphql-markdown/types";

import { hasProperty, isTypeObject } from "@graphql-markdown/utils";

import { _getFields } from "./introspection.ts";
import { isGraphQLFieldType } from "./guard.ts";

/**
 * Describes how a schema entry relates to other named types.
 */
interface RelationTargets<T> {
  item: T;
  key: string;
  targets: string[];
}

type RelationExtractor<T> = (
  relationName: string,
  relationType: unknown,
) => RelationTargets<T>;

type RelationIndex<T> = Map<string, Record<string, T[]>>;

const relationCache = new WeakMap<
  object,
  Map<string, RelationIndex<unknown>>
>();

const namedTypeName = (type: unknown): string | undefined => {
  return getNamedType(type as Maybe<GraphQLType>)?.name;
};

const getKindCache = (
  schemaMap: SchemaMap,
): Map<string, RelationIndex<unknown>> => {
  let kinds = relationCache.get(schemaMap);
  if (!kinds) {
    kinds = new Map();
    relationCache.set(schemaMap, kinds);
  }
  return kinds;
};

const addToIndex = <T>(
  index: RelationIndex<T>,
  seen: Set<string>,
  target: string,
  relation: string,
  key: string,
  item: T,
): void => {
  const seenKey = `${target}\u0000${relation}\u0000${key}`;
  if (seen.has(seenKey)) {
    return;
  }
  seen.add(seenKey);
  let record = index.get(target);
  if (!record) {
    record = {};
    index.set(target, record);
  }
  const items = record[relation] ?? [];
  items.push(item);
  record[relation] = items;
};

const buildRelationIndex = <T>(
  schemaMap: SchemaMap,
  keys: string[],
  extract: RelationExtractor<T>,
): RelationIndex<T> => {
  const index: RelationIndex<T> = new Map();
  for (const relation of keys) {
    const entity = schemaMap[relation as SchemaEntity] as Maybe<
      Record<string, unknown>
    >;
    if (!entity) {
      continue;
    }
    const seen = new Set<string>();
    for (const [relationName, relationType] of Object.entries(entity)) {
      const { item, key, targets } = extract(relationName, relationType);
      for (const target of new Set(targets)) {
        addToIndex(index, seen, target, relation, key, item);
      }
    }
  }
  return index;
};

/**
 * Builds, once per (schemaMap, kind), a reverse index from target type name
 * to the relations of each key.
 *
 * @internal
 */
const getRelationIndex = <T>(
  kind: string,
  schemaMap: SchemaMap,
  keys: string[],
  extract: RelationExtractor<T>,
): RelationIndex<T> => {
  const kinds = getKindCache(schemaMap);
  const cached = kinds.get(kind);
  if (cached) {
    return cached as RelationIndex<T>;
  }
  const index = buildRelationIndex(schemaMap, keys, extract);
  kinds.set(kind, index as RelationIndex<unknown>);
  return index;
};

const lookupRelation = <T>(
  kind: string,
  type: unknown,
  schemaMap: Maybe<SchemaMap>,
  keys: string[],
  extract: RelationExtractor<T>,
): Record<string, T[]> => {
  if (!schemaMap) {
    return {};
  }
  const result: Record<string, T[]> = {};
  for (const key of keys) {
    result[key] = [];
  }
  if (!isNamedType(type)) {
    return result;
  }
  const record = getRelationIndex(kind, schemaMap, keys, extract).get(
    type.name,
  );
  if (record) {
    for (const key of keys) {
      const related = record[key] as T[] | undefined;
      if (related) {
        result[key] = [...related];
      }
    }
  }
  return result;
};

const returnKeys = ["queries", "mutations", "subscriptions"];

const extractReturn: RelationExtractor<GraphQLOperationType> = (
  relationName,
  relationType,
) => {
  const targets: string[] = [];
  if (isTypeObject(relationType) && hasProperty(relationType, "type")) {
    const name = namedTypeName(relationType.type);
    if (name !== undefined) {
      targets.push(name);
    }
  }
  return {
    item: {
      ...(relationType as Record<string, unknown>),
      name: relationName,
    } as unknown as GraphQLOperationType,
    key: relationName,
    targets,
  };
};

/**
 * Returns a map of operations (queries, mutations, subscriptions) where the GraphQL schema type is the return type.
 *
 * Results are computed once per `schemaMap` instance: a schema map mutated after the first call is not re-indexed.
 *
 * @param type - the GraphQL schema type being processed.
 * @param schemaMap - a GraphQL schema map (see {@link getSchemaMap}).
 *
 * @returns a record map of operations relations.
 *
 */
export const getRelationOfReturn: IGetRelation<GraphQLOperationType> = (
  type: unknown,
  schemaMap: Maybe<SchemaMap>,
) => {
  return lookupRelation(
    "return",
    type,
    schemaMap,
    returnKeys,
    extractReturn,
  ) as ReturnType<IGetRelation<GraphQLOperationType>>;
};

const fieldKeys = [
  "queries",
  "mutations",
  "subscriptions",
  "objects",
  "interfaces",
  "inputs",
  "directives",
];

const fieldDefinitions = (relationType: unknown): unknown[] => {
  const paramFieldArgs = isGraphQLFieldType(relationType)
    ? relationType.args
    : {};
  return Object.values({
    ...paramFieldArgs,
    ..._getFields(relationType, undefined, {}),
  });
};

const fieldTargets = (defs: unknown[]): string[] => {
  const targets: string[] = [];
  for (const fieldDef of defs) {
    if (fieldDef && isTypeObject(fieldDef) && hasProperty(fieldDef, "type")) {
      const name = namedTypeName(fieldDef.type);
      if (name !== undefined) {
        targets.push(name);
      }
    }
  }
  return targets;
};

const extractField: RelationExtractor<RelationOfField> = (
  relationName,
  relationType,
) => {
  // directives are handled as flat array instead of map
  const key = isDirectiveType(relationType) ? relationType.name : relationName;
  const targets = fieldTargets(fieldDefinitions(relationType));

  const item =
    isTypeObject(relationType) &&
    hasProperty(relationType, "name") &&
    relationType.name !== key
      ? ({
          ...(relationType as Record<string, unknown>),
          name: key,
        } as unknown as RelationOfField)
      : (relationType as RelationOfField);

  return { item, key, targets };
};

/**
 * Returns a map of fields and arguments where the GraphQL schema type matches the type.
 *
 * Results are computed once per `schemaMap` instance: a schema map mutated after the first call is not re-indexed.
 *
 * @param type - the GraphQL schema type being processed.
 * @param schemaMap - a GraphQL schema map (see {@link getSchemaMap}).
 *
 * @returns a record map of fields and arguments relations.
 *
 */
export const getRelationOfField: IGetRelation<RelationOfField> = <T>(
  type: T,
  schemaMap: Maybe<SchemaMap>,
) => {
  return lookupRelation(
    "field",
    type,
    schemaMap,
    fieldKeys,
    extractField,
  ) as ReturnType<IGetRelation<RelationOfField>>;
};

const extractUnion: RelationExtractor<GraphQLUnionType> = (
  relationName,
  relationType,
) => {
  return {
    item: relationType as GraphQLUnionType,
    key: relationName,
    targets: isUnionType(relationType)
      ? relationType.getTypes().map((t) => {
          return t.name;
        })
      : [],
  };
};

/**
 * Returns a map of unions where the GraphQL schema type is part of it.
 *
 * Results are computed once per `schemaMap` instance: a schema map mutated after the first call is not re-indexed.
 *
 * @param type - the GraphQL schema type being processed.
 * @param schemaMap - a GraphQL schema map (see {@link getSchemaMap}).
 *
 * @returns a record map of unions relations.
 *
 */
export const getRelationOfUnion: IGetRelation<GraphQLUnionType> = <T>(
  type: T,
  schemaMap: Maybe<SchemaMap>,
) => {
  return lookupRelation(
    "union",
    type,
    schemaMap,
    ["unions"],
    extractUnion,
  ) as ReturnType<IGetRelation<GraphQLUnionType>>;
};

const extractInterface: RelationExtractor<RelationOfInterface> = (
  relationName,
  relationType,
) => {
  return {
    item: relationType as RelationOfInterface,
    key: relationName,
    targets:
      isObjectType(relationType) || isInterfaceType(relationType)
        ? relationType.getInterfaces().map((t) => {
            return t.name;
          })
        : [],
  };
};

/**
 * Returns a map of interfaces where the GraphQL schema type is extended.
 *
 * Results are computed once per `schemaMap` instance: a schema map mutated after the first call is not re-indexed.
 *
 * @param type - the GraphQL schema type being processed.
 * @param schemaMap - a GraphQL schema map (see {@link getSchemaMap}).
 *
 * @returns a record map of interfaces relations.
 *
 */
export const getRelationOfInterface: IGetRelation<RelationOfInterface> = <T>(
  type: T,
  schemaMap: Maybe<SchemaMap>,
): Record<string, RelationOfInterface[]> => {
  return lookupRelation(
    "interface",
    type,
    schemaMap,
    ["objects", "interfaces"],
    extractInterface,
  );
};

/**
 * Returns a map of types (unions or interfaces) where the GraphQL schema type is implemented.
 *
 * Results are computed once per `schemaMap` instance: a schema map mutated after the first call is not re-indexed.
 *
 * @param type - the GraphQL schema type being processed.
 * @param schemaMap - a GraphQL schema map (see {@link getSchemaMap}).
 *
 * @returns a record map of unions or interfaces relations.
 *
 */
export const getRelationOfImplementation: IGetRelation<
  RelationOfImplementation
> = <T>(type: T, schemaMap: Maybe<SchemaMap>) => {
  return {
    ...getRelationOfInterface(type, schemaMap),
    ...getRelationOfUnion(type, schemaMap),
  };
};
